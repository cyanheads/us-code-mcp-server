/**
 * @fileoverview Tests for `USCODE_CLAMP_LIMITS=false`, under which the list tools refuse a `limit`
 * above their cap. The setting is read once per process, so it has a file of its own.
 * @module tests/tools/limits-strict.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it, vi } from 'vitest';
import { LIMITED_TOOLS, logOf } from '../helpers/limited-tools.js';
import { recordCounters } from '../helpers/recorded-counters.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

vi.stubEnv('USCODE_CLAMP_LIMITS', 'false');
serveIndex(() => packFixtures(['usc42-range-placeholder.xml']));
const counts = recordCounters();

describe.each(LIMITED_TOOLS)('$name', (limited) => {
  const { cap, input, tool } = limited;

  it.each([cap + 1, 1e20])('refuses a limit of %d and says what to ask for', async (limit) => {
    const { code, data, message } = await fail(tool, { ...input, limit });
    expect({ code, data, message }).toEqual({
      code: JsonRpcErrorCode.ValidationError,
      message: `limit ${limit} is above ${cap}, the most one call returns.`,
      data: {
        reason: 'limit_too_large',
        recovery: { hint: `Ask for ${cap} rows or fewer and continue with offset.` },
      },
    });
    expect(counts).toEqual([]);
  });

  it('answers at the cap, and has nothing to log', async () => {
    await call(tool, { ...input, limit: cap });
    const { log, notice } = await logOf(limited, cap);
    expect(log).toEqual([]);
    expect(String(notice)).not.toContain('limit');
  });
});
