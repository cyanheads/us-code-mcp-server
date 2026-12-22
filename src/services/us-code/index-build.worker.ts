/**
 * @fileoverview Worker thread that builds an index, so that parsing does not hold up the server.
 * Imports relative paths only: a worker is loaded on its own, outside any alias of the main program.
 * @module services/us-code/index-build.worker
 */

import { parentPort, workerData } from 'node:worker_threads';
import { type BuildOptions, buildIndex } from './index-builder.js';
import type { BuildProgress, BuildResult } from './types.js';

/** What the worker is started with. */
export type BuildWorkerData = Omit<BuildOptions, 'onProgress'>;

/** An error in a form that crosses threads. A cloned error loses its name and its codes. */
export interface BuildFailure {
  /** `EACCES`, `Z_DATA_ERROR` */
  readonly code?: string;
  /** SQLite's result code. */
  readonly errcode?: number;
  readonly message: string;
  readonly name: string;
  readonly stack?: string;
}

/** What the worker posts: any number of `progress`, then one of the others. */
export type BuildWorkerMessage =
  | { readonly progress: BuildProgress; readonly type: 'progress' }
  | { readonly result: BuildResult; readonly type: 'done' }
  | { readonly failure: BuildFailure; readonly type: 'failed' };

function describeFailure(error: unknown): BuildFailure {
  if (!(error instanceof Error)) return { message: String(error), name: 'Error' };
  const { code, errcode } = error as { code?: string; errcode?: number };
  return {
    message: error.message,
    name: error.name,
    ...(code !== undefined && { code }),
    ...(errcode !== undefined && { errcode }),
    ...(error.stack && { stack: error.stack }),
  };
}

const port = parentPort;
if (!port) throw new Error('index-build.worker runs in a worker thread only.');
const post = (message: BuildWorkerMessage): void => port.postMessage(message);

try {
  const result = await buildIndex({
    ...(workerData as BuildWorkerData),
    onProgress: (progress) => post({ progress, type: 'progress' }),
  });
  post({ result, type: 'done' });
} catch (error) {
  post({ failure: describeFailure(error), type: 'failed' });
}
