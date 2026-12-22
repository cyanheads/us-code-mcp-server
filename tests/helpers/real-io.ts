/**
 * @fileoverview Runs real files and streams against a clock that a test moves.
 * @module tests/helpers/real-io
 */

import { onTestFinished, vi } from 'vitest';

/** One turn of the event loop, in which reads and writes that are done get their answer. */
export function turn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * Lets the event loop turn until something holds. Fake timers do not advance meanwhile. A condition
 * that never holds ends with the time limit of the test.
 */
export async function until(holds: () => boolean): Promise<void> {
  let isOver = false;
  onTestFinished(() => {
    isOver = true;
  });
  while (!holds()) {
    if (isOver) throw new Error('The test ended before the condition held.');
    await turn();
  }
}

/** The clock of a test. Files, streams, and `setImmediate` keep running on their own. */
export interface TestClock {
  /** Moves the time, running what falls due. */
  advance(ms: number): Promise<void>;
  /** Waits between two attempts of a request that have begun so far. */
  readonly retryWaits: number;
  /** Like {@link until}, and lets each wait between two attempts of a request pass as it begins. */
  runUntil(holds: () => boolean): Promise<void>;
  /** Gives the time back to the system. */
  stop(): void;
}

/**
 * Stops the time at an instant. The waits between attempts of a request, which are random by a
 * quarter, are 1, 2, 4, and 8 s from then on. The only random number they draw tells when one begins.
 */
export function startClock(now: string): TestClock {
  vi.useFakeTimers({
    now: new Date(now),
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  /** Waits that need no more time. */
  let passed = 0;
  return {
    get retryWaits() {
      return random.mock.calls.length;
    },
    async advance(ms) {
      passed = random.mock.calls.length;
      await vi.advanceTimersByTimeAsync(ms);
    },
    async runUntil(holds) {
      let row = 0;
      await until(() => {
        if (random.mock.calls.length > passed) {
          passed++;
          vi.advanceTimersByTime(1000 * 2 ** row++);
        }
        return holds();
      });
    },
    stop() {
      vi.restoreAllMocks();
      vi.useRealTimers();
    },
  };
}
