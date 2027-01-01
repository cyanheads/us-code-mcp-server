/**
 * @fileoverview Brings the index directory up to date with OLRC: asks for the current release
 * point, downloads it, builds its index, checks the result, and publishes it.
 * @module services/us-code/index-update
 */

import { open } from 'node:fs/promises';
import { logger, requestContextService } from '@cyanheads/mcp-ts-core/utils';
import type { RunBuild } from './build-in-worker.js';
import type {
  DamagedPointer,
  IndexDirectory,
  IndexPointer,
  IndexProgress,
} from './index-directory.js';
import { IndexProblem, toIndexProblem } from './index-problem.js';
import { fetchDownloadPage, type PublishedRelease, parseDownloadPage } from './release-point.js';
import type { BuildResult } from './types.js';
import { UsCodeIndex } from './us-code-index.js';
import { type DownloadProgress, downloadZip } from './zip-download.js';

/** An estimate from less than this is worth little. */
const ESTIMATE_AFTER_MS = 10_000;

/**
 * A build that fails its checks may have read a damaged download, so it gets a second one. After
 * that the release itself is at fault, and 109 MB on every attempt would not mend it.
 */
const REJECTIONS_BEFORE_REST = 2;
/**
 * After this many repairs in a row the disk is at fault, and a build more often than once a day
 * would not mend it.
 */
const REPAIRS_BEFORE_REST = 2;
const REST_MS = 24 * 60 * 60_000;

const LEAST_SECTIONS = 55_000;
const LEAST_LINKED_REFERENCES = 200_000;
/** Part of the served index's counts that a new one must reach. */
const LEAST_OF_CURRENT = 0.9;

interface IndexUpdate {
  /** The published index, when there is one that can be opened. */
  readonly current: IndexPointer | undefined;
  /** The index that the new one replaces because it is damaged. */
  readonly damaged?: DamagedPointer | undefined;
  readonly directory: IndexDirectory;
  readonly fetch: typeof globalThis.fetch;
  readonly onProgress: (progress: IndexProgress) => void;
  readonly runBuild: RunBuild;
  readonly userAgent: string;
}

/** Reports a download, with the time left once the rate so far says something. */
function trackDownload(
  onProgress: IndexUpdate['onProgress'],
): (progress: DownloadProgress) => void {
  let start: { readonly at: number; readonly bytes: number } | undefined;
  let before = 0;
  return ({ done, total }) => {
    const now = Date.now();
    // Fewer bytes than before: the file is being fetched from the beginning again.
    if (!start || done < before) start = { at: now, bytes: done };
    before = done;
    const elapsedMs = now - start.at;
    const received = done - start.bytes;
    const isKnown = elapsedMs >= ESTIMATE_AFTER_MS && received > 0;
    onProgress({
      phase: 'downloading',
      done,
      total,
      unit: 'bytes',
      ...(isKnown && {
        secondsLeft: Math.ceil(((total - done) * elapsedMs) / received / 1000),
      }),
    });
  };
}

/**
 * Refuses a build that is not the whole Code.
 *
 * @throws {IndexProblem} `checks_failed`
 */
function checkBuild(
  { files, linkedReferences, sections }: BuildResult,
  { releasePoint, titles }: PublishedRelease,
  current: IndexPointer | undefined,
): void {
  const refuse = (finding: string): never => {
    throw new IndexProblem(
      'checks_failed',
      `Release point ${releasePoint} failed its checks: ${finding}.`,
    );
  };
  const held = new Set(files.map((name) => /usc0*(\d+a?)\.xml$/i.exec(name)?.[1]?.toLowerCase()));
  const missing = titles.filter((title) => !held.has(title));
  if (missing.length > 0) refuse(`the download lacks title ${missing.join(', ')}`);
  const counts = [
    ['sections', sections, LEAST_SECTIONS, current?.sections],
    ['linked references', linkedReferences, LEAST_LINKED_REFERENCES, current?.linkedRefs],
  ] as const;
  for (const [what, count, least, before = 0] of counts) {
    if (count < least) refuse(`it has ${count} ${what}, and at least ${least} are expected`);
    if (count < before * LEAST_OF_CURRENT) {
      refuse(`it has ${count} ${what}, and the index in use has ${before}`);
    }
  }
}

/**
 * Refuses a finished build that is not an index.
 *
 * @throws {IndexProblem} `checks_failed`
 */
function checkOpens(path: string): void {
  try {
    UsCodeIndex.open(path).close();
  } catch (error) {
    throw new IndexProblem('checks_failed', 'The new index was built but cannot be opened.', {
      cause: error,
    });
  }
}

/** Whether a time is less than a day ago. One in the future is a clock set back. */
function isWithinRest(at: string): boolean {
  const age = Date.now() - Date.parse(at);
  return age >= 0 && age < REST_MS;
}

/** Why a damaged index is not built again now. Nothing when it may be. */
export function repairProblem({ builtAt, repairs = 0 }: IndexPointer): IndexProblem | undefined {
  return repairs >= REPAIRS_BEFORE_REST && isWithinRest(builtAt)
    ? new IndexProblem('damaged_again')
    : undefined;
}

/** The number of the repair that replaces a file. */
function countRepair({ builtAt, damagedAt, repairs = 0 }: DamagedPointer): number {
  return Date.parse(damagedAt) - Date.parse(builtAt) < REST_MS ? repairs + 1 : 1;
}

/**
 * Refuses a release point that failed its checks twice within the last day.
 *
 * @throws {IndexProblem} `checks_failed`
 */
function checkRejection(releasePoint: string, directory: IndexDirectory): void {
  const rejection = directory.readRejection();
  if (rejection?.releasePoint !== releasePoint || rejection.failures < REJECTIONS_BEFORE_REST) {
    return;
  }
  if (!isWithinRest(rejection.at)) return;
  throw new IndexProblem(
    'checks_failed',
    `Release point ${releasePoint} failed its checks ${rejection.failures} times. It is tried again a day after the last time.`,
  );
}

/**
 * Puts a file on the disk itself, so that a power cut cannot leave a published index with holes.
 */
async function flushToDisk(path: string): Promise<void> {
  await using file = await open(path, 'r+');
  await file.sync();
}

/**
 * Builds the index of a downloaded release point, checks it, and publishes it. A failed build
 * leaves no file: a full disk must not stay full.
 *
 * @returns The index file that was replaced.
 */
async function buildAndPublish(
  release: PublishedRelease,
  pageLastModified: string | undefined,
  zipPath: string,
  { current, damaged, directory, onProgress, runBuild }: IndexUpdate,
  signal: AbortSignal,
): Promise<string | undefined> {
  const { currentThrough, releasePoint, titles } = release;
  const report = (done: number, total: number) =>
    onProgress({ phase: 'indexing', done, total, unit: 'files' });
  report(0, titles.length);
  try {
    const result = await runBuild(
      {
        onProgress: ({ done, total }) => report(done, total),
        outPath: directory.buildPath,
        release: { currentThrough, releasePoint },
        zipPath,
      },
      signal,
    );
    checkBuild(result, release, current);
    checkOpens(directory.buildPath);
    await flushToDisk(directory.buildPath);
    signal.throwIfAborted();
    const now = new Date().toISOString();
    return directory.publish({
      releasePoint,
      currentThrough,
      builtAt: now,
      checkedAt: now,
      pageLastModified,
      sections: result.sections,
      linkedRefs: result.linkedReferences,
      ...(damaged && { repairs: countRepair(damaged) }),
    });
  } catch (error) {
    directory.removeBuild();
    signal.throwIfAborted();
    const problem = toIndexProblem(error);
    // The next attempt must not read the same damaged file again.
    if (problem.code === 'checks_failed') {
      directory.removeDownloads();
      directory.recordRejection(releasePoint);
    }
    throw problem;
  }
}

/**
 * Checks for a newer release point and publishes its index, or that of any release point when there
 * is no index or a damaged one. Only for the holder of the build lock.
 *
 * @returns The index file that was replaced, which other processes may still be reading.
 * @throws {Error} an `IndexProblem` or an error of the filesystem. The published index is as it
 *   was.
 * @throws the reason of `signal` once it aborts. A partial download stays for the next attempt.
 */
export async function updateIndex(
  update: IndexUpdate,
  signal: AbortSignal,
): Promise<string | undefined> {
  const { current, damaged, directory, fetch, onProgress, userAgent } = update;
  const context = requestContextService.createRequestContext({ operation: 'UpdateIndex' });

  const refusal = damaged && repairProblem(damaged);
  if (refusal) throw refusal;

  const page = await fetchDownloadPage({
    fetch,
    modifiedSince: current?.pageLastModified,
    signal,
    userAgent,
  });
  const release = page && parseDownloadPage(page.html);
  if (current && (!release || release.releasePoint === current.releasePoint)) {
    const { lastProblem: _, ...confirmed } = current;
    directory.writePointer({
      ...confirmed,
      currentThrough:
        release?.wording === 'published' ? release.currentThrough : current.currentThrough,
      checkedAt: new Date().toISOString(),
      pageLastModified: page ? page.lastModified : current.pageLastModified,
    });
    directory.removeDownloads();
    logger.info(`The US Code index is current (${current.releasePoint}).`, context);
    return;
  }
  // A page is only ever unchanged for a server that has an index.
  if (!release) return;

  const { currentThrough, releasePoint, wording, zipUrl } = release;
  if (wording === 'derived') {
    logger.warning(
      `The OLRC download page does not say what ${releasePoint} is current through. Using "${currentThrough}".`,
      context,
    );
  }
  checkRejection(releasePoint, directory);
  directory.removeDownloads(releasePoint);
  directory.requireFreeSpace();
  logger.info(`Downloading release point ${releasePoint} of the US Code.`, context);
  const { path, statePath } = directory.downloadPaths(releasePoint);
  await downloadZip({
    fetch,
    onProgress: trackDownload(onProgress),
    path,
    signal,
    statePath,
    url: zipUrl,
    userAgent,
  });

  logger.info(`Building the index of release point ${releasePoint}.`, context);
  const replaced = await buildAndPublish(release, page.lastModified, path, update, signal);
  directory.removeDownloads();
  directory.clearRejection();
  logger.info(`Published the index of release point ${releasePoint}.`, context);
  return replaced;
}
