/**
 * @fileoverview Owns the index: serves the published one, builds the first, and replaces it when
 * OLRC publishes a newer release point or a read shows that it is damaged. Any number of processes
 * may share the directory. One of them updates at a time, and the others follow the pointer it
 * writes.
 * @module services/us-code/index-manager
 */

import { type McpError, serviceUnavailable } from '@cyanheads/mcp-ts-core/errors';
import { logger, requestContextService, withExtra } from '@cyanheads/mcp-ts-core/utils';
import { buildInWorker, type RunBuild } from './build-in-worker.js';
import {
  type BuildLock,
  type DamagedPointer,
  IndexDirectory,
  type IndexPointer,
  type IndexProgress,
  isSameBuild,
  isValidPointer,
} from './index-directory.js';
import { faultOf, type IndexFault } from './index-fault.js';
import { IndexProblem, toIndexProblem } from './index-problem.js';
import { repairProblem, updateIndex } from './index-update.js';
import { type OlrcTables, refreshTables } from './olrc-tables.js';
import { fetchDownloadPage, parseDownloadPage } from './release-point.js';
import { UsCodeIndex } from './us-code-index.js';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** How long a call waits for a missing index. Fits inside the usual 60 s limit of a client. */
const CALL_WAIT_MS = 25 * SECOND_MS;
/** How often a call looks for an index that another process published. */
const LOOK_AGAIN_MS = SECOND_MS;
const LOCK_POLL_MS = SECOND_MS;
const PROGRESS_WRITE_MS = 2 * SECOND_MS;
/** How long other processes may go on reading an index after it is replaced. */
const REPLACED_INDEX_MS = MINUTE_MS;
/** A call starts another attempt once the last failure is this old. */
const CALL_RETRY_MS = MINUTE_MS;
/**
 * Waits after the first three failures in a row while there is no index. Later ones wait an hour.
 */
const RETRY_MS = [MINUTE_MS, 5 * MINUTE_MS, 15 * MINUTE_MS];
const STALE_MS = 14 * 24 * HOUR_MS;
/** A longer timer fires at once. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

const CHECKING: IndexProgress = { phase: 'checking' };

export interface IndexManagerOptions {
  readonly directory: string;
  /** The global one when absent. */
  readonly fetch?: typeof globalThis.fetch;
  /**
   * Hours between checks for a newer release point. 0 builds a missing or damaged index and never
   * checks it.
   */
  readonly refreshHours: number;
  /** A worker thread when absent. */
  readonly runBuild?: RunBuild;
  /** Version of this server, which the `User-Agent` names. */
  readonly version: string;
}

/** What is known about the served index besides its release. */
interface IndexStatus {
  /** ISO 8601 */
  readonly builtAt: string;
  /** Last time OLRC was seen to offer nothing newer. ISO 8601 */
  readonly lastCheckedAt: string;
  /** Why the last check failed, in a sentence. Absent when it succeeded. */
  readonly lastProblem?: string;
  /** `YYYY-MM-DD` of `lastCheckedAt`, only when that is over 14 days ago. */
  readonly staleSince?: string;
}

interface ServedIndex {
  readonly index: UsCodeIndex;
  readonly pointer: IndexPointer;
}

/** Waits without keeping the process alive. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    timer.unref();
    signal.addEventListener('abort', stop, { once: true });
  });
}

const inMegabytes = (bytes: number): string => (bytes / 1e6).toFixed(1);

function describeDuration(seconds: number): string {
  if (seconds <= 50) return `${Math.ceil(seconds / 10) * 10} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

function describeProgress(progress: IndexProgress): string {
  switch (progress.phase) {
    case 'checking':
      return 'looking up the current release point';
    case 'downloading': {
      const { done, secondsLeft, total } = progress;
      const left = secondsLeft === undefined ? '' : `, about ${describeDuration(secondsLeft)} left`;
      return `downloading ${inMegabytes(done)} of ${inMegabytes(total)} MB${left}`;
    }
    case 'indexing':
      return `indexing file ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`;
    default:
      return progress satisfies never;
  }
}

/** What became of the index that was there before. */
type EarlierIndex = 'damaged' | 'lost' | 'none';

const BUILDING: Readonly<Record<EarlierIndex, string>> = {
  damaged: 'was damaged and is being built again',
  lost: 'is being built again',
  none: 'is being built for the first time',
};

function indexBuilding(progress: IndexProgress, earlier: EarlierIndex): McpError {
  return serviceUnavailable(
    `The US Code index ${BUILDING[earlier]}: ${describeProgress(progress)}.`,
    { reason: 'index_building', ...progress },
  );
}

function indexUnavailable(
  { explanation, recovery }: IndexProblem,
  earlier?: EarlierIndex,
): McpError {
  const state =
    earlier === 'damaged' ? 'was damaged and could not be built again' : 'is not available';
  return serviceUnavailable(`The US Code index ${state}: ${explanation}.`, {
    reason: 'index_unavailable',
    ...(recovery !== undefined && { recovery: { hint: recovery } }),
  });
}

export class IndexManager {
  readonly #context = requestContextService.createRequestContext({ operation: 'IndexManager' });
  readonly #directory: IndexDirectory;
  readonly #fetch: typeof globalThis.fetch;
  readonly #refreshMs: number;
  readonly #runBuild: RunBuild;
  readonly #stopping = new AbortController();
  readonly #userAgent: string;

  /** The running attempt. Settles once it has ended either way, and never rejects. */
  #attempt: Promise<void> | undefined;
  /** The file that this process found damaged, which it never opens again. */
  #damaged: IndexPointer | undefined;
  /** `meta.built_at` of the damaged file, for rejecting it during pointerless recovery. */
  #damagedIndexBuiltAt: string | undefined;
  /** The last failure since an attempt succeeded. */
  #failure: { readonly at: number; readonly problem: IndexProblem } | undefined;
  #failuresInARow = 0;
  /** Has the running attempt begin again, since the index it started from is gone. */
  #interrupt = new AbortController();
  /** The pointer of the index that a call was last given. */
  #lastServed: IndexPointer | undefined;
  #lookedAt = 0;
  #pointerStamp: string | undefined;
  #progress: IndexProgress = CHECKING;
  #replacedTimer: NodeJS.Timeout | undefined;
  #served: ServedIndex | undefined;
  #tables: OlrcTables | undefined;

  /** Supplemental sources for the last acquired edition. Read before the next await. */
  get tables(): Pick<OlrcTables, 'classification' | 'popular'> {
    return this.#tables ?? {};
  }
  #timer: NodeJS.Timeout | undefined;
  /** The file that the disk last failed to give. A second time, it counts as damaged. */
  #unreadable: IndexPointer | undefined;
  /** Whether another process holds the lock, so that its progress is the one to report. */
  #waitsForOther = false;
  /** Calls to wake when there is an index or an attempt has ended. */
  readonly #waiting = new Set<() => void>();

  constructor(options: IndexManagerOptions) {
    this.#directory = new IndexDirectory(options.directory);
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#refreshMs = options.refreshHours * HOUR_MS;
    this.#runBuild = options.runBuild ?? buildInWorker;
    this.#userAgent = `us-code-mcp-server/${options.version} (+https://github.com/cyanheads/us-code-mcp-server)`;
  }

  /** Serves the index on disk and starts what is due. Returns at once and never throws. */
  start(): void {
    const found = this.#followPointer();
    if (
      found &&
      !found.recovered &&
      this.#isFresh(found.pointer) &&
      (this.#tables || !this.#refreshMs)
    )
      this.#schedule();
    else this.#begin();
  }

  /** Stops an update where it is and closes the index. What was downloaded so far is kept. */
  async stop(): Promise<void> {
    this.#stopping.abort();
    clearTimeout(this.#timer);
    clearTimeout(this.#replacedTimer);
    await this.#attempt;
    this.#served?.index.close();
    this.#served = undefined;
    this.#wake();
  }

  /**
   * The index to answer a call from, waiting up to 25 s when there is none. Read everything the
   * answer needs before the next `await`: the index is closed soon after a newer one takes its
   * place. A read that shows it to be damaged throws the same errors as this method.
   *
   * @throws {McpError} `ServiceUnavailable` with the reason `index_building` or
   *   `index_unavailable`.
   * @throws the reason of `signal` once it aborts. Only this wait ends, not the update.
   */
  async acquire(signal: AbortSignal): Promise<UsCodeIndex> {
    const giveUpAt = Date.now() + CALL_WAIT_MS;
    for (;;) {
      if (this.#stopping.signal.aborted) throw serviceUnavailable('The server is stopping.');
      const index = this.#currentIndex();
      if (index) return index;
      if (!this.#attempt) {
        const failure = this.#failure;
        if (failure && Date.now() - failure.at < CALL_RETRY_MS) {
          throw indexUnavailable(failure.problem, this.#earlierIndex());
        }
        this.#begin();
      }
      const left = giveUpAt - Date.now();
      if (left <= 0) throw indexBuilding(this.#currentProgress(), this.#earlierIndex());
      await this.#nextChange(left, signal);
    }
  }

  /** About the index that `acquire()` last returned. Throws when it has returned none. */
  status(): IndexStatus {
    if (!this.#lastServed) throw new Error('No index is open. Call acquire() first.');
    const { builtAt, checkedAt, lastProblem } = this.#lastServed;
    const checked = Date.parse(checkedAt);
    // A failure is kept here as well as in the pointer, which may be impossible to write.
    const failure = this.#failure && this.#failure.at >= checked ? this.#failure : undefined;
    const problem = failure?.problem.message ?? lastProblem;
    return {
      builtAt,
      lastCheckedAt: checkedAt,
      ...(problem && { lastProblem: problem }),
      ...(Date.now() - checked > STALE_MS && { staleSince: checkedAt.slice(0, 10) }),
    };
  }

  /* ------------------------------------ Serving ------------------------------------ */

  #currentIndex(): UsCodeIndex | undefined {
    const now = Date.now();
    if (!this.#served) this.#followPointer();
    else if (now - this.#lookedAt > LOOK_AGAIN_MS) {
      this.#lookedAt = now;
      if (this.#directory.pointerStamp() !== this.#pointerStamp) this.#followPointer();
    }
    return this.#served?.index;
  }

  /**
   * Serves the index that the pointer names, or recovers the newest sound file of the current
   * schema version when the pointer is missing or unreadable. Never writes or takes a lock.
   *
   * @returns The pointer and whether it was recovered without a pointer file on disk, or nothing
   *   when no index can be opened. An index that is already open stays in use then, unless it is
   *   the one that is damaged.
   */
  #followPointer(): { readonly pointer: IndexPointer; readonly recovered: boolean } | undefined {
    const directory = this.#directory;
    this.#lookedAt = Date.now();
    this.#pointerStamp = directory.pointerStamp();
    const pointer = directory.readPointer();
    if (!pointer) return this.#recoverIndex();
    const before = this.#served;
    const isOpen = before !== undefined && isSameBuild(before.pointer, pointer);
    if (this.#isDamaged(pointer)) {
      if (isOpen) {
        this.#served = undefined;
        this.#closeSoon(before.index);
      }
      return undefined;
    }
    if (isOpen) {
      if (!directory.hasIndex(pointer)) return undefined;
      this.#serve({ index: before.index, pointer });
      return { pointer, recovered: false };
    }
    try {
      const index: UsCodeIndex = UsCodeIndex.open(directory.indexPath(pointer), (fault, error) =>
        this.#meetFault(index, fault, error),
      );
      this.#serve({ index, pointer });
    } catch (error) {
      this.#noteFault(pointer, faultOf(error));
      logger.warning(
        'The published US Code index cannot be opened.',
        withExtra(this.#context, { error, file: pointer.file }),
      );
      return undefined;
    }
    if (before) this.#closeSoon(before.index);
    this.#wake();
    return { pointer, recovered: false };
  }

  /**
   * Scans the directory for openable current-schema `.db` files when the pointer cannot be read,
   * serves the newest one by `built_at` in memory, and leaves pointer rewriting to the lock holder.
   */
  #recoverIndex(): { readonly pointer: IndexPointer; readonly recovered: boolean } | undefined {
    const directory = this.#directory;
    const files = directory.indexFiles();
    if (files.length === 0) return undefined;
    const candidates: { readonly file: string; readonly index: UsCodeIndex }[] = [];
    for (const file of files) {
      try {
        const opened: UsCodeIndex = UsCodeIndex.open(
          directory.indexPath({ file }),
          (fault, error) => this.#meetFault(opened, fault, error),
        );
        if (this.#isDamagedBuild(file, opened.builtAt)) {
          opened.close();
          continue;
        }
        candidates.push({ file, index: opened });
      } catch (error) {
        logger.warning(
          'An unpointed US Code index file cannot be opened.',
          withExtra(this.#context, { error, file }),
        );
      }
    }
    candidates.sort(
      (a, b) =>
        Date.parse(b.index.builtAt) - Date.parse(a.index.builtAt) || b.file.localeCompare(a.file),
    );
    let chosen: ServedIndex | undefined;
    for (const { file, index } of candidates) {
      if (chosen) {
        index.close();
        continue;
      }
      try {
        const { linkedRefs, sections } = index.counts();
        const candidate: IndexPointer = {
          file,
          releasePoint: index.release.releasePoint,
          currentThrough: index.release.currentThrough,
          builtAt: index.builtAt,
          checkedAt: index.builtAt,
          sections,
          linkedRefs,
        };
        if (!isValidPointer(candidate)) {
          index.close();
          continue;
        }
        chosen = { index, pointer: candidate };
      } catch (error) {
        index.close();
        logger.warning(
          'An unpointed US Code index file cannot be read.',
          withExtra(this.#context, { error, file }),
        );
      }
    }
    if (!chosen) return undefined;
    const before = this.#served;
    if (
      before !== undefined &&
      before.pointer.file === chosen.pointer.file &&
      before.index.builtAt === chosen.index.builtAt
    ) {
      chosen.index.close();
      this.#serve({ index: before.index, pointer: before.pointer });
      return { pointer: before.pointer, recovered: true };
    }
    this.#serve(chosen);
    if (before) this.#closeSoon(before.index);
    this.#wake();
    return { pointer: chosen.pointer, recovered: true };
  }

  #serve(served: ServedIndex, tables = this.#directory.readTables(served.pointer)): void {
    served.index.useWording(served.pointer);
    this.#tables = tables;
    this.#served = served;
    this.#lastServed = served.pointer;
  }

  /**
   * Closes an index that is no longer served. Calls that were handed it just now read it before the
   * next turn of the event loop.
   */
  #closeSoon(index: UsCodeIndex): void {
    setImmediate(() => index.close());
  }

  /* ------------------------------------ Damage ------------------------------------ */

  /** Whether a pointer names a file that this process or another one found damaged. */
  #isDamaged(pointer: IndexPointer): boolean {
    const { damagedAt } = pointer;
    return damagedAt !== undefined || (!!this.#damaged && isSameBuild(this.#damaged, pointer));
  }

  /** Whether an unpointed `.db` file is the exact build this process found damaged. */
  #isDamagedBuild(file: string, builtAt: string): boolean {
    return (
      this.#damaged?.file === file &&
      (this.#damaged.builtAt === builtAt || this.#damagedIndexBuiltAt === builtAt)
    );
  }

  /** Remembers what a fault says about a file. Returns whether it is damaged. */
  #noteFault(pointer: IndexPointer, fault: IndexFault | undefined, indexBuiltAt?: string): boolean {
    const isDamaged =
      fault === 'damaged' ||
      (fault === 'unreadable' && !!this.#unreadable && isSameBuild(this.#unreadable, pointer));
    if (isDamaged) {
      this.#damaged = pointer;
      this.#damagedIndexBuiltAt = indexBuiltAt;
    } else if (fault === 'unreadable') this.#unreadable = pointer;
    return isDamaged;
  }

  /**
   * Stops serving an index whose file has failed a read. A damaged one is built again at once. The
   * next call opens any other anew.
   *
   * @returns The error for the call that was reading.
   */
  #meetFault(index: UsCodeIndex, fault: IndexFault, error: unknown): McpError {
    const unreadable = indexUnavailable(new IndexProblem('file_unreadable'));
    const served = this.#served;
    if (served?.index !== index) {
      // The call was handed this index just before another one, or none, took its place.
      return this.#earlierIndex() === 'damaged'
        ? indexBuilding(this.#currentProgress(), 'damaged')
        : unreadable;
    }
    const { pointer } = served;
    this.#served = undefined;
    if (this.#attempt) {
      this.#interrupt.abort();
      this.#progress = CHECKING;
    }
    const details = withExtra(this.#context, { error, fault, file: pointer.file });
    // A file that is gone may be one that another process found damaged and deleted.
    const isDamaged =
      this.#noteFault(pointer, fault, index.builtAt) || this.#earlierIndex() === 'damaged';
    if (!isDamaged) {
      logger.warning('Could not read the US Code index. The next call opens it anew.', details);
      return unreadable;
    }
    logger.error('The US Code index is damaged and is not used any more.', details);
    // What failed before was a check of an index that was in use.
    this.#failure = undefined;
    this.#failuresInARow = 0;
    this.#begin();
    const refusal = repairProblem(pointer);
    return refusal
      ? indexUnavailable(refusal, 'damaged')
      : indexBuilding(this.#currentProgress(), 'damaged');
  }

  /** What became of the last index while there is none to serve. */
  #earlierIndex(): EarlierIndex {
    const pointer = this.#directory.readPointer();
    if (pointer ? this.#isDamaged(pointer) : this.#damaged) return 'damaged';
    return pointer || this.#lastServed ? 'lost' : 'none';
  }

  /** Marks the published index for every process when it is damaged. */
  #markDamaged(): DamagedPointer | undefined {
    const pointer = this.#directory.readPointer();
    if (pointer) return this.#isDamaged(pointer) ? this.#directory.markDamaged(pointer) : undefined;
    if (this.#damaged && this.#directory.hasIndex(this.#damaged)) {
      return this.#directory.markDamaged(this.#damaged);
    }
    return undefined;
  }

  /* ------------------------------------ Waiting ------------------------------------ */

  #currentProgress(): IndexProgress {
    return (this.#waitsForOther && this.#directory.readProgress()) || this.#progress;
  }

  #wake(): void {
    for (const wake of [...this.#waiting]) wake();
  }

  /** Settles at the next change or after `ms`. Rejects when the signal aborts. */
  #nextChange(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const finish = () => {
        clearTimeout(timer);
        this.#waiting.delete(finish);
        signal.removeEventListener('abort', finish);
        if (signal.aborted) reject(signal.reason);
        else resolve();
      };
      const timer = setTimeout(finish, ms);
      this.#waiting.add(finish);
      signal.addEventListener('abort', finish, { once: true });
    });
  }

  /* ------------------------------------ Attempts ------------------------------------ */

  /** Whether another check would come too soon. A time in the future is a clock set back. */
  #isFresh({ checkedAt }: IndexPointer): boolean {
    const age = Date.now() - Date.parse(checkedAt);
    return this.#refreshMs === 0 || (age >= 0 && age < this.#refreshMs);
  }

  #begin(): void {
    if (this.#attempt || this.#stopping.signal.aborted) return;
    clearTimeout(this.#timer);
    this.#attempt = this.#run();
  }

  async #run(): Promise<void> {
    const { signal: stop } = this.#stopping;
    do {
      this.#interrupt = new AbortController();
      this.#progress = CHECKING;
      this.#waitsForOther = false;
      const signal = AbortSignal.any([stop, this.#interrupt.signal]);
      try {
        await this.#update(signal);
        this.#failure = undefined;
        this.#failuresInARow = 0;
      } catch (error) {
        if (signal.aborted) logger.info('Stopped updating the US Code index.', this.#context);
        else this.#recordFailure(toIndexProblem(error));
      }
    } while (this.#interrupt.signal.aborted && !stop.aborted);
    this.#attempt = undefined;
    this.#schedule();
    this.#wake();
  }

  #recordFailure(problem: IndexProblem): void {
    this.#failure = { at: Date.now(), problem };
    this.#failuresInARow++;
    const outcome = this.#served ? 'The index in use stays.' : 'There is no index.';
    const message = `Could not update the US Code index. ${problem.message} ${outcome}`;
    // An outage passes. The rest needs someone to act.
    if (problem.code === 'unreachable' || problem.code === 'download_unfinished') {
      logger.warning(message, withExtra(this.#context, { error: problem }));
    } else logger.error(message, problem, this.#context);
  }

  /** When the next attempt is due, or nothing when none is. */
  #nextAttemptAt(): number | undefined {
    const now = Date.now();
    if (!this.#served) return now + (RETRY_MS[this.#failuresInARow - 1] ?? HOUR_MS);
    if (this.#refreshMs === 0) return undefined;
    const { pointer } = this.#served;
    return (this.#isFresh(pointer) ? Date.parse(pointer.checkedAt) : now) + this.#refreshMs;
  }

  #schedule(): void {
    const dueAt = this.#nextAttemptAt();
    if (dueAt === undefined || this.#stopping.signal.aborted) return;
    const wait = () => {
      const left = dueAt - Date.now();
      if (left <= 0) this.#begin();
      else this.#timer = setTimeout(wait, Math.min(left, LONGEST_TIMER_MS)).unref();
    };
    wait();
  }

  /**
   * The lock, or nothing when another process holds it and there is an index to serve meanwhile.
   */
  async #takeLock(signal: AbortSignal): Promise<BuildLock | undefined> {
    for (;;) {
      const lock = this.#directory.tryLock();
      if (lock) {
        this.#waitsForOther = false;
        return lock;
      }
      if (this.#served || this.#followPointer()) return undefined;
      if (!this.#waitsForOther) {
        this.#waitsForOther = true;
        logger.info('Another process is building the US Code index.', this.#context);
      }
      await pause(LOCK_POLL_MS, signal);
    }
  }

  /** Brings the index up to date, unless another process does or just did. */
  async #update(signal: AbortSignal): Promise<void> {
    const directory = this.#directory;
    directory.create();
    using lock = await this.#takeLock(signal);
    if (!lock) return;
    const found = this.#followPointer();
    let current = found?.pointer;
    if (found?.recovered) {
      directory.writePointer(found.pointer);
      directory.removeLeftovers();
      current = this.#followPointer()?.pointer ?? found.pointer;
      logger.info(`Recovered the US Code index pointer (${current.releasePoint}).`, this.#context);
    }
    if (current && this.#isFresh(current)) {
      // An installation upgraded from an edition without tables can use them immediately.
      if (this.#refreshMs && !this.#tables)
        await this.#updateTables(current, undefined, signal, true);
      return;
    }
    const previous = this.#tables;

    // Shows at once whether the directory can be written, before anything is fetched.
    directory.writeProgress(this.#progress);
    const reporter = setInterval(() => this.#reportProgress(), PROGRESS_WRITE_MS).unref();
    try {
      const damaged = this.#markDamaged();
      directory.removeLeftovers();
      const replaced = await updateIndex(
        {
          current,
          damaged,
          directory,
          fetch: this.#fetch,
          onProgress: (progress) => {
            this.#progress = progress;
          },
          runBuild: this.#runBuild,
          userAgent: this.#userAgent,
        },
        signal,
      );
      if (replaced) this.#removeLater(replaced);
      const published = this.#followPointer();
      if (!published) {
        throw new IndexProblem('checks_failed', 'The published index cannot be opened.');
      }
      this.#wake();
      const samePage =
        current?.pageLastModified &&
        current.pageLastModified === published.pointer.pageLastModified &&
        current.releasePoint === published.pointer.releasePoint;
      await this.#updateTables(
        published.pointer,
        samePage ? previous : undefined,
        signal,
        !!samePage && !previous,
      );
    } catch (error) {
      if (current && !signal.aborted) this.#saveProblem(current, toIndexProblem(error));
      throw error;
    } finally {
      clearInterval(reporter);
      directory.clearProgress();
    }
  }

  async #updateTables(
    pointer: IndexPointer,
    previous: OlrcTables | undefined,
    signal: AbortSignal,
    checkWording: boolean,
  ): Promise<void> {
    const request = { fetch: this.#fetch, userAgent: this.#userAgent, signal };
    const tables = await refreshTables(pointer, request, previous?.popular);
    this.#tables = tables;
    const available = tables.classification || tables.popular;
    /**
     * An older server could save the new Last-Modified but keep the old wording. A 304 cannot
     * repair that pair. Recheck on upgrade even if neither table responds when the page
     * validator postdates the build, evidence of a page revision since indexing.
     */
    const revised =
      pointer.pageLastModified &&
      Date.parse(pointer.pageLastModified) > Date.parse(pointer.builtAt);
    if (checkWording && (available || revised)) {
      try {
        const page = await fetchDownloadPage(request);
        const release = page && parseDownloadPage(page.html);
        if (
          release?.wording === 'published' &&
          release.releasePoint === pointer.releasePoint &&
          release.currentThrough !== pointer.currentThrough
        ) {
          const corrected = { ...pointer, currentThrough: release.currentThrough };
          this.#directory.writePointer(corrected);
          if (this.#served && isSameBuild(this.#served.pointer, pointer)) {
            this.#serve({ index: this.#served.index, pointer: corrected }, tables);
          }
        }
      } catch (error) {
        signal.throwIfAborted();
        logger.warning(
          'Could not recheck OLRC wording while adding tables.',
          withExtra(this.#context, { error }),
        );
        // A 304 would perpetuate the old wording even after the page is reachable again.
        if (available && pointer.pageLastModified) {
          this.#directory.writePointer({ ...pointer, pageLastModified: undefined });
        }
      }
    }
    if (!available) return;
    try {
      this.#directory.writeTables(tables);
      this.#pointerStamp = this.#directory.pointerStamp();
    } catch (error) {
      // A read-only directory still permits this process to answer from memory.
      logger.warning('Could not save the OLRC tables.', withExtra(this.#context, { error }));
    }
  }

  /** Tells other processes how far this one is. An update goes on without them knowing. */
  #reportProgress(): void {
    try {
      this.#directory.writeProgress(this.#progress);
    } catch (error) {
      logger.debug('Could not write the progress file.', withExtra(this.#context, { error }));
    }
  }

  /** Deletes a replaced index once no other process can be reading it. */
  #removeLater(file: string): void {
    clearTimeout(this.#replacedTimer);
    this.#replacedTimer = setTimeout(() => {
      try {
        this.#directory.removeReplaced(file);
      } catch (error) {
        // The next update deletes it. An error here would end the process.
        logger.warning(
          'Could not delete the replaced US Code index.',
          withExtra(this.#context, { error, file }),
        );
      }
    }, REPLACED_INDEX_MS).unref();
  }

  #saveProblem(current: IndexPointer, problem: IndexProblem): void {
    try {
      this.#directory.writePointer({ ...current, lastProblem: problem.message });
      this.#followPointer();
    } catch (error) {
      logger.debug('Could not save the failed check.', withExtra(this.#context, { error }));
    }
  }
}

let manager: IndexManager | undefined;

export function initIndexManager(options: IndexManagerOptions): IndexManager {
  manager = new IndexManager(options);
  return manager;
}

/** @throws {Error} before `initIndexManager()` has run in `setup()`. */
export function getIndexManager(): IndexManager {
  if (!manager) {
    throw new Error('IndexManager not initialized. Call initIndexManager() in setup().');
  }
  return manager;
}
