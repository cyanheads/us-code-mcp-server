/**
 * @fileoverview Paging of the list tools: the `limit` input, which is reduced to a tool's cap with a
 * notice, the `offset` input, and where a list continues.
 * @module mcp-server/tools/shared/limits
 */

import { type Context, z } from '@cyanheads/mcp-ts-core';
import { validationError } from '@cyanheads/mcp-ts-core/errors';
import { createCounter } from '@cyanheads/mcp-ts-core/utils';
import { getServerConfig } from '../../../config/server-config.js';

const clampedRequests = createCounter(
  'uscode.limit.clamped',
  'Requests whose limit was reduced to the cap',
  '{requests}',
);

/** The `limit` input. Not `.int()`: Zod's integer check rejects 1e20, which must be reduced. */
export const limitField = (defaultRows: number, cap: number) => {
  const most = cap.toLocaleString('en-US');
  return z
    .number()
    .min(1)
    .default(defaultRows)
    .describe(
      `Rows to return. Default ${defaultRows}; a larger value than ${most} returns ${most} and says so.`,
    );
};

export const offsetField = () =>
  z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('Rows to skip. Pass nextOffset from an answer to continue its list.');

export const nextOffsetField = () =>
  z
    .number()
    .int()
    .optional()
    .describe(
      'Pass as offset, with the same arguments, for the next rows. Absent on the last page.',
    );

/** `nextOffset` as `format()` writes it: a line and a blank one, or nothing on the last page. */
export function formatNextOffset(nextOffset: number | undefined): string[] {
  return nextOffset === undefined ? [] : [`Next page: offset ${nextOffset}`, ''];
}

/** A page as a caller asks for it, and the most rows its tool returns. */
export interface PageInput {
  readonly cap: number;
  readonly limit: number;
  readonly offset: number;
}

/**
 * Rows to read for a requested limit.
 *
 * @throws {McpError} `limit_too_large` above the cap when `USCODE_CLAMP_LIMITS` is off.
 */
export function clampLimit(
  { cap, limit }: PageInput,
  tool: string,
  { log }: Pick<Context, 'log'>,
): number {
  const rows = Math.floor(limit);
  if (rows <= cap) return rows;
  if (!getServerConfig().clampLimits) {
    throw validationError(`limit ${limit} is above ${cap}, the most one call returns.`, {
      reason: 'limit_too_large',
    });
  }
  log.notice('Limit clamped', { tool, requested: limit, applied: cap });
  clampedRequests.add(1, { tool });
  return cap;
}

/** Where a list continues, and what its page has to say about itself. */
export interface PageEnd {
  /** Absent on the last page. */
  readonly nextOffset?: number;
  readonly notices: readonly string[];
}

/** @param shown Rows on this page. */
export function endPage({ cap, limit, offset }: PageInput, shown: number, total: number): PageEnd {
  const end = offset + shown;
  const nextOffset = shown > 0 && end < total ? end : undefined;
  const notices: string[] = [];
  if (Math.floor(limit) > cap) {
    const more = nextOffset === undefined ? '' : ` Continue with offset ${nextOffset}.`;
    notices.push(`limit ${limit} was reduced to ${cap}, the most one call returns.${more}`);
  }
  if (shown === 0 && total > 0) {
    notices.push(`offset ${offset} is past the end of the list, which has ${total} rows.`);
  }
  return { notices, ...(nextOffset !== undefined && { nextOffset }) };
}
