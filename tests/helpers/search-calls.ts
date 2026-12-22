/**
 * @fileoverview Calls to `uscode_search_sections`, and short names for the places it finds.
 * @module tests/helpers/search-calls
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { call, type Data } from './tool-calls.js';

export type SearchInput = z.input<(typeof searchSectionsTool)['input']>;
export type SearchData = Data<typeof searchSectionsTool>;
export type Hit = SearchData['hits'][number];

export const CORPORA = ['text', 'notes', 'names'] as const;

/** A search that answers, held to the same data on both surfaces. */
export async function search(input: SearchInput): Promise<SearchData> {
  return (await call(searchSectionsTool, input)).data;
}

/** Address of a hit: the key of its unit, and the number of the note when it is one or is in one. */
export const placeOf = ({ key, note }: Pick<Hit, 'key' | 'note'>): string =>
  note === undefined ? key : `${key}#${note.number}`;
