/**
 * @fileoverview The edition every answer names, and the notice an index gets when it has gone long
 * without a check for a newer one.
 * @module mcp-server/tools/shared/release
 */

import { z } from '@cyanheads/mcp-ts-core';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import type { ReleaseInfo } from '../../../services/us-code/types.js';

const PUBLISHER = 'Office of the Law Revision Counsel, U.S. House of Representatives';

export const ReleaseSchema = z
  .object({
    publisher: z
      .string()
      .describe(
        'Publisher of the text: the Office of the Law Revision Counsel (OLRC), U.S. House of Representatives.',
      ),
    releasePoint: z
      .string()
      .describe(
        'OLRC release point the index was built from, for example 119-162not155. "not" introduces a law left out of the point.',
      ),
    currentThrough: z
      .string()
      .describe('What the text is current through, in OLRC’s words, exclusions included.'),
  })
  .describe('Edition of the Code this answer comes from.');

export type Release = z.infer<typeof ReleaseSchema>;

export function releaseOf({ currentThrough, releasePoint }: ReleaseInfo): Release {
  return { publisher: PUBLISHER, releasePoint, currentThrough };
}

/** The line that closes every answer. */
export function formatRelease({ currentThrough, publisher, releasePoint }: Release): string {
  return `Source: ${escapeMarkdownInline(publisher)}, release point ${escapeMarkdownInline(releasePoint)}, current through ${escapeMarkdownInline(currentThrough)}.`;
}

/** Notices about the index that `acquire()` last returned: one when its last check is long ago. */
export function staleNotices(): string[] {
  const { staleSince } = getIndexManager().status();
  return staleSince === undefined
    ? []
    : [`This index was last confirmed current on ${staleSince}; a newer release point may exist.`];
}
