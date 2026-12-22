/**
 * @fileoverview Stands in for an OpenTelemetry exporter: keeps what the counters of the server add.
 * @module tests/helpers/recorded-counters
 */

import { afterAll, beforeAll, beforeEach } from 'vitest';
import { requireFromFramework } from './framework-require.js';

/** One `add()` of a counter. */
export interface Count {
  readonly attributes: unknown;
  readonly name: string;
  readonly options: unknown;
  readonly value: number;
}

interface Metrics {
  disable(): void;
  setGlobalMeterProvider(provider: object): boolean;
}

/** The API that the framework records through. */
const { metrics } = requireFromFramework('@opentelemetry/api') as { readonly metrics: Metrics };

/** Keeps the counts of each test of the file or block, in order. */
export function recordCounters(): readonly Count[] {
  const counts: Count[] = [];
  beforeAll(() => {
    metrics.setGlobalMeterProvider({
      getMeter: () => ({
        createCounter: (name: string, options: unknown) => ({
          add: (value: number, attributes: unknown) =>
            counts.push({ name, options, value, attributes }),
        }),
      }),
    });
  });
  beforeEach(() => {
    counts.length = 0;
  });
  afterAll(() => metrics.disable());
  return counts;
}
