/**
 * @fileoverview Owns the index: serves the published one, builds the first, and replaces it when
 * OLRC publishes a newer release point. Any number of processes may share the directory. One of
 * them updates at a time, and the others follow the pointer it writes.
 * @module services/us-code/index-manager
 */

import { type McpError, serviceUnavailable } from '@cyanheads/mcp-ts-core/errors';
import { logger, requestContextService, withExtra } from '@cyanheads/mcp-ts-core/utils';
import { buildInWorker, type RunBuild } from './build-in-worker.js';
import {
  type BuildLock,
  IndexDirectory,
  type IndexPointer,
  type IndexProgress,
} from './index-directory.js';
import { IndexProblem, toIndexProblem } from './index-problem.js';
import { updateIndex } from './index-update.js';
import { UsCodeIndex } from './us-code-index.js';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/** How long a call waits for the first index. Fits inside the usual 60 s limit of a client. */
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
   * Hours between checks for a newer release point. 0 builds a missing index and never checks it.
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

function indexBuilding(progress: IndexProgress): McpError {
  return serviceUnavailable(
    `The US Code index is being built for the first time: ${describeProgress(progress)}.`,
    { reason: 'index_building', ...progress },
  );
}

function indexUnavailable({ explanation }: IndexProblem): McpError {
  return serviceUnavailable(`The US Code index is not available: ${explanation}.`, {
    reason: 'index_unavailable',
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
  /** The last failure since an attempt succeeded. */
  #failure: { readonly at: number; readonly problem: IndexProblem } | undefined;
  #failuresInARow = 0;
  #lookedAt = 0;
  #pointerStamp: string | undefined;
  #progress: IndexProgress = CHECKING;
  #replacedTimer: NodeJS.Timeout | undefined;
  #served: ServedIndex | undefined;
  #timer: NodeJS.Timeout | undefined;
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
    const pointer = this.#followPointer();
    if (pointer && this.#isFresh(pointer)) this.#schedule();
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
   * The index to answer a call from, waiting up to 25 s for the first one. Read everything the
   * answer needs before the next `await`: the index is closed soon after a newer one takes its
   * place.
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
          throw indexUnavailable(failure.problem);
        }
        this.#begin();
      }
      const left = giveUpAt - Date.now();
      if (left <= 0) throw indexBuilding(this.#currentProgress());
      await this.#nextChange(left, signal);
    }
  }

  /** About the index that `acquire()` last returned. Throws when it has returned none. */
  status(): IndexStatus {
    if (!this.#served) throw new Error('No index is open. Call acquire() first.');
    const { builtAt, checkedAt, lastProblem } = this.#served.pointer;
    const checked = Date.parse(checkedAt);
    // A failure is kept here as well as in the pointer, which may be impossible to write.
    const failure = this.#failure && this.#failure.at > checked ? this.#failure : undefined;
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
   * Serves the index that the pointer names.
   *
   * @returns The pointer, or nothing when it names no index that can be opened. An index that is
   *   already open stays in use then.
   */
  #followPointer(): IndexPointer | undefined {
    const directory = this.#directory;
    this.#lookedAt = Date.now();
    this.#pointerStamp = directory.pointerStamp();
    const pointer = directory.readPointer();
    if (!pointer) return undefined;
    const before = this.#served;
    // A file that was lost and built again keeps its name.
    if (before?.pointer.file === pointer.file && before.pointer.builtAt === pointer.builtAt) {
      if (!directory.hasIndex(pointer)) return undefined;
      this.#served = { index: before.index, pointer };
      return pointer;
    }
    try {
      this.#served = { index: UsCodeIndex.open(directory.indexPath(pointer)), pointer };
    } catch (error) {
      logger.warning(
        'The published US Code index cannot be opened.',
        withExtra(this.#context, { error, file: pointer.file }),
      );
      return undefined;
    }
    // Calls that were handed the old index just now read it before the next turn of the event loop.
    if (before) setImmediate(() => before.index.close());
    this.#wake();
    return pointer;
  }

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
    const { signal } = this.#stopping;
    try {
      await this.#update(signal);
      this.#failure = undefined;
      this.#failuresInARow = 0;
    } catch (error) {
      if (signal.aborted) logger.info('Stopped updating the US Code index.', this.#context);
      else this.#recordFailure(toIndexProblem(error));
    }
    this.#attempt = undefined;
    this.#progress = CHECKING;
    this.#waitsForOther = false;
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
    const current = this.#followPointer();
    if (current && this.#isFresh(current)) return;

    // Shows at once whether the directory can be written, before anything is fetched.
    directory.writeProgress(this.#progress);
    const reporter = setInterval(() => this.#reportProgress(), PROGRESS_WRITE_MS).unref();
    try {
      directory.removeLeftovers();
      const replaced = await updateIndex(
        {
          current,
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
      if (!this.#followPointer()) {
        throw new IndexProblem('checks_failed', 'The published index cannot be opened.');
      }
    } catch (error) {
      if (current && !signal.aborted) this.#saveProblem(current, toIndexProblem(error));
      throw error;
    } finally {
      clearInterval(reporter);
      directory.clearProgress();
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
