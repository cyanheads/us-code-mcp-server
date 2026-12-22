/**
 * @fileoverview The tools that take a `limit`, each with its cap and a call that needs no more.
 * @module tests/helpers/limited-tools
 */

import {
  createMockContext,
  getEnrichment,
  type MockContextLogger,
} from '@cyanheads/mcp-ts-core/testing';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';

export const LIMITED_TOOLS = [
  {
    name: 'uscode_search_sections',
    tool: searchSectionsTool,
    cap: 1500,
    input: { query: 'rights' },
  },
  {
    name: 'uscode_find_references',
    tool: findReferencesTool,
    cap: 1500,
    input: { target: '42 U.S.C. § 1983' },
  },
  { name: 'uscode_browse_titles', tool: browseTitlesTool, cap: 500, input: {} },
] as const;

type LimitedTool = (typeof LIMITED_TOOLS)[number];

/** What a call leaves in the log, which a client of the contract does not see. */
export async function logOf(
  { input, tool }: LimitedTool,
  limit: number,
): Promise<{ readonly log: MockContextLogger['calls']; readonly notice: unknown }> {
  const ctx = createMockContext({ errors: tool.errors });
  // Each handler takes the input of its own tool, which a union of tools cannot say.
  const handler = tool.handler as (input: unknown, context: typeof ctx) => Promise<unknown>;
  await handler(tool.input.parse({ ...input, limit }), ctx);
  return { log: (ctx.log as MockContextLogger).calls, notice: getEnrichment(ctx).notice };
}
