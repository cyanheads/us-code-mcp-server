/**
 * @fileoverview A process that keeps an index with the compiled manager and worker, and tells its
 * parent what happens, one JSON object a line. It reads a section at its start, and another one for
 * each identifier it gets as a line. It stops when its standard input ends.
 *
 * Its builds are real ones of a small zip, which holds far fewer sections than may be published. So
 * the counts of a finished build are raised on their way to the manager, and nothing else is
 * changed. With `hold`, a finished build is kept from being published.
 *
 * Usage: `<runtime> index-process.ts <compiled sources> <index directory> [hold]`
 * @module tests/helpers/index-process
 */

import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import type { RunBuild } from '@/services/us-code/build-in-worker.js';
import type { BuildResult } from '@/services/us-code/types.js';

export type IndexProcessEvent =
  /** `start()` has returned, so the lock was asked for once. */
  | { readonly event: 'started' }
  | { readonly event: 'building' }
  | { readonly event: 'built'; readonly result: BuildResult }
  | { readonly event: 'served'; readonly heading?: string; readonly releasePoint: string }
  | { readonly event: 'failed'; readonly message: string }
  | { readonly event: 'stopped' };

const [compiled = '', directory = '', mode] = process.argv.slice(2);
const load = (name: string) =>
  import(pathToFileURL(join(compiled, 'services/us-code', name)).href) as Promise<unknown>;
const { IndexManager } = (await load(
  'index-manager.js',
)) as typeof import('@/services/us-code/index-manager.js');
const { buildInWorker } = (await load(
  'build-in-worker.js',
)) as typeof import('@/services/us-code/build-in-worker.js');

const say = (event: IndexProcessEvent): void => console.log(JSON.stringify(event));

const runBuild: RunBuild = async ({ onProgress, ...options }, signal) => {
  let isAnnounced = false;
  const result = await buildInWorker(
    {
      ...options,
      onProgress(step) {
        onProgress?.(step);
        if (!isAnnounced) say({ event: 'building' });
        isAnnounced = true;
      },
    },
    signal,
  );
  say({ event: 'built', result });
  if (mode === 'hold') {
    await new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }
  return { ...result, linkedReferences: 300_000, sections: 60_000 };
};

const manager = new IndexManager({ directory, refreshHours: 24, runBuild, version: '0.0.0' });

/** Reads a section as a tool call does. */
async function read(identifier: string): Promise<void> {
  try {
    const index = await manager.acquire(new AbortController().signal);
    const heading = index.unitsByIdentifier(identifier)[0]?.heading;
    const { releasePoint } = index.release;
    say({ event: 'served', releasePoint, ...(heading !== undefined && { heading }) });
  } catch (error) {
    say({ event: 'failed', message: (error as Error).message });
  }
}

process.stdin.on('end', async () => {
  await manager.stop();
  say({ event: 'stopped' });
});
manager.start();
say({ event: 'started' });
await read('/us/usc/t10/s1');
for await (const identifier of createInterface({ input: process.stdin })) await read(identifier);
