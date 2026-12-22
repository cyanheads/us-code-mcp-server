/**
 * @fileoverview Calls tools through their public contract. Every answer is held to the rule that a
 * client that reads `content[]` and one that reads `structuredContent` get the same data.
 * @module tests/helpers/tool-calls
 */

import type { z } from '@cyanheads/mcp-ts-core';
import type { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { expect } from 'vitest';
import type { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import type { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import type { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import type { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { type ReadMarkdown, readMarkdown } from './markdown.js';

export type Tool =
  | typeof browseTitlesTool
  | typeof findReferencesTool
  | typeof getSectionTool
  | typeof searchSectionsTool;

/** `structuredContent` of an answer: the output with the enrichment beside it. */
export type Data<T extends Tool> = z.output<T['output']> &
  z.output<z.ZodObject<NonNullable<T['enrichment']>>>;

export interface Answer<T extends Tool> {
  readonly data: Data<T>;
  readonly markdown: ReadMarkdown;
  /** All of `content[]`. */
  readonly text: string;
}

/** Fields that hold words of the Code or calls to copy. They are shown in blocks of their own. */
const BLOCK_FIELDS: ReadonlySet<string> = new Set([
  'guidance',
  'notice',
  'snippet',
  'sourceCredit',
  'text',
]);
/** Fields that are copied into another call, and break when a character is escaped. */
const COPIED_FIELDS: ReadonlySet<string> = new Set(['deferred', 'key']);
const LINK_FIELDS: ReadonlySet<string> = new Set(['sourceUrl', 'statutesAtLargeUrl', 'url']);

interface Leaf {
  readonly field: string;
  readonly value: boolean | number | string;
}

/** Every value of a result, under the nearest name above it. */
function leavesOf(value: unknown, field = ''): Leaf[] {
  if (Array.isArray(value)) return value.flatMap((item) => leavesOf(item, field));
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([name, inner]) => leavesOf(inner, name));
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return [{ field, value }];
  }
  throw new Error(`${field} holds ${String(value)}, which JSON cannot carry.`);
}

function occurrences(text: string, value: Leaf['value']): number {
  if (typeof value === 'string') return text.split(value).length - 1;
  const literal = String(value).replace(/[.+]/g, '\\$&');
  return text.match(new RegExp(`(?<![\\w.,])${literal}(?![\\w]|[.,]\\d)`, 'g'))?.length ?? 0;
}

function tally<Item>(items: Iterable<Item>): Map<Item, number> {
  const counts = new Map<Item, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
}

/** What `content[]` lacks of `structuredContent`: values absent, too few, or not byte for byte. */
export function missingFrom(
  { blocks, links, prose, spans }: ReadMarkdown,
  data: unknown,
): string[] {
  const leaves = leavesOf(data).filter(({ value }) => value !== '');
  const strings = leaves.flatMap(({ field, value }) =>
    typeof value === 'string' ? { field, value } : [],
  );
  const missing: string[] = [];
  const compare = (fields: ReadonlySet<string>, shown: readonly string[], place: string): void => {
    const available = tally(shown);
    const wanted = tally(
      strings.flatMap(({ field, value }) =>
        // A code span cannot hold a line break. Such a value is looked for in the prose below.
        fields.has(field) && !(place === 'code span' && value.includes('\n')) ? value : [],
      ),
    );
    for (const [value, count] of wanted) {
      const found = available.get(value) ?? 0;
      if (found < count) missing.push(`${found} of ${count} times in a ${place}: ${value}`);
    }
  };
  compare(BLOCK_FIELDS, blocks, 'block');
  compare(COPIED_FIELDS, spans, 'code span');
  compare(LINK_FIELDS, links, 'link');
  const others = leaves.filter(
    ({ field, value }) => typeof value !== 'string' || !BLOCK_FIELDS.has(field),
  );
  for (const [value, count] of tally(others.map(({ value }) => value))) {
    const found = occurrences(prose, value);
    if (found < count) missing.push(`${found} of ${count} times in the prose: ${value}`);
  }
  return missing;
}

function textOf(content: readonly { readonly type: string }[]): string {
  return content
    .map((block) => {
      if (block.type !== 'text' || !('text' in block)) throw new Error(`A ${block.type} block`);
      return String(block.text);
    })
    .join('\n\n');
}

/** Calls a tool that answers, and compares both surfaces of the answer. */
export async function call<T extends Tool>(
  tool: T,
  input: z.input<T['input']>,
): Promise<Answer<T>> {
  const { content, isError, structuredContent } = await runToolContract(tool, input);
  const text = textOf(content);
  expect(isError, text).toBeFalsy();
  const markdown = readMarkdown(text);
  expect(missingFrom(markdown, structuredContent)).toEqual([]);
  return { data: structuredContent as Data<T>, markdown, text };
}

export interface Failure {
  readonly code: JsonRpcErrorCode;
  readonly data: Readonly<Record<string, unknown>> & {
    readonly reason?: string;
    readonly recovery?: { readonly hint: string };
    readonly retryable?: boolean;
  };
  readonly message: string;
  /** All of `content[]`, as it is shown. */
  readonly shown: string;
}

/** Calls a tool that refuses. The message and the recovery have to be in `content[]` as well. */
export async function fail<T extends Tool>(
  tool: T,
  input: z.input<T['input']>,
  signal?: AbortSignal,
): Promise<Failure> {
  const { content, isError, structuredContent } = await runToolContract(tool, input, {
    context: { ...(signal && { signal }) },
  });
  const text = textOf(content);
  expect(isError, text).toBe(true);
  const { error } = structuredContent as { readonly error: Omit<Failure, 'shown'> };
  const { prose } = readMarkdown(text);
  expect(prose).toContain(error.message);
  if (error.data?.recovery) expect(prose).toContain(error.data.recovery.hint);
  if (error.data?.reason) expect(prose).toContain(error.data.reason);
  return { ...error, shown: prose };
}
