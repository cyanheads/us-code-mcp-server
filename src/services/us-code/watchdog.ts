/**
 * @fileoverview Time limit for a request that can be extended while data arrives.
 * @module services/us-code/watchdog
 */

import { timeout } from '@cyanheads/mcp-ts-core/errors';

/** Aborts its signal once the limit has passed since it was made or last fed. */
export class Watchdog implements Disposable {
  readonly #controller = new AbortController();
  readonly #timer: NodeJS.Timeout;

  constructor(limitMs: number, message: string) {
    this.#timer = setTimeout(() => this.#controller.abort(timeout(message)), limitMs);
    this.#timer.unref();
  }

  get signal(): AbortSignal {
    return this.#controller.signal;
  }

  /** Starts the limit over. */
  feed(): void {
    this.#timer.refresh();
  }

  [Symbol.dispose](): void {
    clearTimeout(this.#timer);
  }
}
