/**
 * @fileoverview Tests for what the operator sees when a list tool reduces a `limit` to its cap: one
 * line in the log and one count. What the caller sees is tested with each tool.
 * @module tests/tools/limits.tool.test
 */

import { describe, expect, it, vi } from 'vitest';
import { LIMITED_TOOLS, logOf } from '../helpers/limited-tools.js';
import { recordCounters } from '../helpers/recorded-counters.js';
import { serveIndex } from '../helpers/served-index.js';
import { packFixtures } from '../helpers/uslm-index.js';

// Blank is unset, and keeps a value in a local `.env` out.
vi.stubEnv('USCODE_CLAMP_LIMITS', '');
serveIndex(() => packFixtures(['usc42-range-placeholder.xml']));
const counts = recordCounters();

describe.each(LIMITED_TOOLS)('$name', (limited) => {
  const { cap, name } = limited;

  it.each([cap + 1, cap * 2, 1e20])('reports a limit of %d once', async (requested) => {
    const { log, notice } = await logOf(limited, requested);
    expect(log).toEqual([
      { level: 'notice', msg: 'Limit clamped', data: { tool: name, requested, applied: cap } },
    ]);
    expect(counts).toEqual([
      {
        name: 'uscode.limit.clamped',
        options: {
          description: 'Requests whose limit was reduced to the cap',
          unit: '{requests}',
        },
        value: 1,
        attributes: { tool: name },
      },
    ]);
    expect(notice).toContain(`limit ${requested} was reduced to ${cap}`);
  });

  it.each([1, cap, cap + 0.5])('reports nothing for a limit of %d', async (requested) => {
    const { log, notice } = await logOf(limited, requested);
    expect(log).toEqual([]);
    expect(counts).toEqual([]);
    expect(String(notice)).not.toContain('was reduced');
  });
});
