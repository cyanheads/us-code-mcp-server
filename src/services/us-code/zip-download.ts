/**
 * @fileoverview Downloads the all-titles zip to disk. What has arrived stays there when a download
 * is cut or stopped, and the next one continues from it.
 * @module services/us-code/zip-download
 */

import { type FileHandle, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { z } from '@cyanheads/mcp-ts-core';
import { serviceUnavailable } from '@cyanheads/mcp-ts-core/errors';
import { defaultIsTransient, httpErrorFromResponse, withRetry } from '@cyanheads/mcp-ts-core/utils';
import { IndexProblem, storageProblem } from './index-problem.js';
import { Watchdog } from './watchdog.js';

const ATTEMPTS = 5;
const QUIET_LIMIT_MS = 30_000;
const TOTAL_LIMIT_MS = 60 * 60_000;

export interface DownloadProgress {
  /** Bytes on disk, those of earlier attempts included. */
  readonly done: number;
  readonly total: number;
}

interface DownloadRequest {
  readonly fetch: typeof globalThis.fetch;
  /** Called when an answer arrives and after each piece. */
  readonly onProgress: (progress: DownloadProgress) => void;
  /** Where the zip goes. It is complete once this function returns. */
  readonly path: string;
  readonly signal: AbortSignal;
  /** Where the length and the validator of a partial file are kept. */
  readonly statePath: string;
  readonly url: string;
  readonly userAgent: string;
}

const DownloadStateSchema = z.object({
  /**
   * Absent when the server gave none that `If-Range` accepts. The file then cannot be continued.
   */
  etag: z.string().optional(),
  totalBytes: z.number().int().positive(),
});

interface PartialFile extends z.infer<typeof DownloadStateSchema> {
  readonly bytes: number;
}

/** What an earlier download left, or nothing when it is absent or cannot be trusted. */
async function readPartialFile({
  path,
  statePath,
}: DownloadRequest): Promise<PartialFile | undefined> {
  try {
    const state = DownloadStateSchema.parse(JSON.parse(await readFile(statePath, 'utf8')));
    const { size } = await stat(path);
    return size <= state.totalBytes ? { ...state, bytes: size } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Waits for a step on disk. Its failure becomes a problem here, where no network error can be
 * meant.
 */
async function onDisk<Result>(step: Promise<Result>): Promise<Result> {
  try {
    return await step;
  } catch (error) {
    throw storageProblem(error) ?? error;
  }
}

/** Length of the whole file when the answer continues it at `from`. */
function continuedTotal(response: Response, from: number): number | undefined {
  const range = /^bytes (\d+)-\d+\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
  return range && Number(range[1]) === from ? Number(range[2]) : undefined;
}

/**
 * Writes at a position rather than appending. Servers of two schema versions may fetch the same
 * file at once, and then write the same bytes to the same places.
 */
async function writeAt(file: FileHandle, chunk: Uint8Array, position: number): Promise<void> {
  for (let at = 0; at < chunk.length; ) {
    const { bytesWritten } = await file.write(chunk, at, chunk.length - at, position + at);
    at += bytesWritten;
  }
}

async function downloadRest(request: DownloadRequest, signal: AbortSignal): Promise<void> {
  const { onProgress, path, statePath, url, userAgent } = request;
  const saved = await readPartialFile(request);
  if (saved && saved.bytes === saved.totalBytes) return;
  const from = saved?.etag ? saved.bytes : 0;

  using quiet = new Watchdog(QUIET_LIMIT_MS, 'The download stopped sending data.');
  const response = await request.fetch(url, {
    headers: {
      // A compressed answer would not match its own length on disk.
      'Accept-Encoding': 'identity',
      'User-Agent': userAgent,
      ...(saved?.etag && from > 0 && { 'If-Range': saved.etag, Range: `bytes=${from}-` }),
    },
    signal: AbortSignal.any([signal, quiet.signal]),
  });
  const continues = response.status === 206;
  if (!response.ok || !response.body) {
    throw await httpErrorFromResponse(response, { service: 'OLRC' });
  }
  const total = continues
    ? continuedTotal(response, from)
    : Number(response.headers.get('content-length'));
  if (!total || (continues && total !== saved?.totalBytes)) {
    await response.body.cancel();
    await onDisk(rm(statePath, { force: true }));
    throw serviceUnavailable('The answer does not say how long the file is, or is another file.');
  }

  await using file = await onDisk(open(path, continues ? 'r+' : 'w'));
  if (!continues) {
    const etag = response.headers.get('etag');
    const state = { totalBytes: total, ...(etag && !etag.startsWith('W/') && { etag }) };
    await onDisk(writeFile(statePath, JSON.stringify(state)));
  }
  let done = continues ? from : 0;
  onProgress({ done, total });
  for await (const chunk of response.body) {
    quiet.feed();
    if (done + chunk.length > total) {
      // What came is another file than the answer announced, so nothing of it can be continued.
      await onDisk(rm(statePath, { force: true }));
      throw serviceUnavailable(`The download went on after ${total} bytes.`);
    }
    await onDisk(writeAt(file, chunk, done));
    done += chunk.length;
    onProgress({ done, total });
  }
  // A closed connection can end the body without an error.
  if (done !== total) {
    throw serviceUnavailable(`The download ended after ${done} of ${total} bytes.`);
  }
}

/**
 * Downloads a file, continuing what an earlier call left.
 *
 * @throws {IndexProblem} `download_unfinished` when the attempts or the time run out, and the
 *   problem of the disk when the file cannot be written.
 * @throws the reason of `signal` once it aborts.
 */
export async function downloadZip(request: DownloadRequest): Promise<void> {
  const { signal } = request;
  try {
    await withRetry((attempt) => downloadRest(request, attempt.signal), {
      deadlineMs: TOTAL_LIMIT_MS,
      isTransient: (error) => !(error instanceof IndexProblem) && defaultIsTransient(error),
      maxRetries: ATTEMPTS - 1,
      operation: 'DownloadUsCode',
      signal,
    });
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof IndexProblem) throw error;
    throw new IndexProblem('download_unfinished', undefined, { cause: error });
  }
}
