/**
 * @fileoverview Runs an index build in a worker thread.
 * @module services/us-code/build-in-worker
 */

import { Worker } from 'node:worker_threads';
import type { BuildWorkerMessage } from './index-build.worker.js';
import type { BuildOptions } from './index-builder.js';
import { IndexProblem } from './index-problem.js';
import type { BuildResult } from './types.js';

/** Builds an index file and settles once nothing writes to it any more. */
export type RunBuild = (options: BuildOptions, signal: AbortSignal) => Promise<BuildResult>;

/**
 * Builds in a worker thread rather than a process: inside a desktop host, the program that runs
 * this server is not a plain Node binary that could be started again.
 *
 * @throws {IndexProblem} `build_stopped` when the thread ends before the build does.
 * @throws the error of the build itself, with its name and codes.
 * @throws the reason of `signal` once it aborts and the thread has ended.
 */
export const buildInWorker: RunBuild = async ({ onProgress, ...workerData }, signal) => {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./index-build.worker.js', import.meta.url), { workerData });
  const { promise, reject, resolve } = Promise.withResolvers<BuildResult>();
  worker.on('message', (message: BuildWorkerMessage) => {
    switch (message.type) {
      case 'progress':
        onProgress?.(message.progress);
        break;
      case 'done':
        resolve(message.result);
        break;
      case 'failed': {
        const { message: text, ...details } = message.failure;
        reject(Object.assign(new Error(text), details));
        break;
      }
    }
  });
  // The worker posts what goes wrong in a build, so anything else ended the thread itself: too little
  // memory, most of all. It says nothing about the downloaded files.
  const stopEarly = (cause: unknown) =>
    reject(new IndexProblem('build_stopped', undefined, { cause }));
  worker.on('error', stopEarly);
  worker.on('exit', (code) => {
    if (signal.aborted) reject(signal.reason);
    else stopEarly(new Error(`The build thread ended with code ${code}.`));
  });
  const terminate = () => worker.terminate();
  signal.addEventListener('abort', terminate, { once: true });
  try {
    return await promise;
  } finally {
    signal.removeEventListener('abort', terminate);
  }
};
