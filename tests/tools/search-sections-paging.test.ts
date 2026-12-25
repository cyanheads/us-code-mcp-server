/**
 * @fileoverview Tests for `limit` and `offset` of `uscode_search_sections`: full and short pages of
 * each corpus, the cap of 500 rows, and a walk from page to page.
 * @module tests/tools/search-sections-paging.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { describe, expect, it } from 'vitest';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import {
  CORPORA,
  type Hit,
  placeOf,
  type SearchData,
  type SearchInput,
  search,
} from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { fail } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { writeSection } from '../helpers/written-sections.js';

const CAP = 500;
/** Two more rows than one page can hold. */
const ROWS = CAP + 2;

/** Sections with one word in common. Seven lengths take turns, so rank and document order differ. */
const WRITTEN = Array.from({ length: ROWS }, (_, at) =>
  writeSection({
    title: '11',
    number: String(at + 1),
    words: `Rowan ${'and more '.repeat((at * 5) % 7)}end.`,
  }),
).join('');

/** Words between the matches of each of these, which decide its rank among those with its heading. */
const HEADED = [9, 3, 6, 9, 3, 6, 0];
/** Provisions that say `pelican` often and have other headings, and so rank above most of those. */
const MENTIONS = 8;
/** Title 13: sections 1 to 7 are headed `Pelicans`, and 8 to 15 are not. */
const PELICANS = [
  ...HEADED.map((filler, at) =>
    writeSection({
      title: '13',
      number: String(at + 1),
      heading: 'Pelicans',
      words: `A pelican. ${'Other matters are listed here. '.repeat(20 * (filler + 1))}`,
    }),
  ),
  ...Array.from({ length: MENTIONS }, (_, at) =>
    writeSection({
      title: '13',
      number: String(HEADED.length + at + 1),
      heading: at === 0 ? 'Pelicans and other birds' : 'Birds',
      words: `${'Pelicans. '.repeat(9)}${'And more. '.repeat((at * 3) % 5)}`,
    }),
  ),
].join('');

serveIndex(() => [
  ...packFixtures(),
  ...packTitles([
    { number: '11', content: WRITTEN },
    { number: '13', content: PELICANS },
  ]),
]);

const rowOf = (hit: Hit): string => `${placeOf(hit)} ${hit.name ?? ''}`;

/** A search for the word of the written sections, without the comparison of its long surfaces. */
async function rowans(page: Pick<SearchInput, 'limit' | 'offset'>): Promise<{
  readonly data: SearchData;
  readonly keys: readonly string[];
  readonly text: string;
}> {
  const { content, structuredContent } = await runToolContract(searchSectionsTool, {
    query: 'rowan',
    ...page,
  });
  const data = structuredContent as SearchData;
  const text = content.map((block) => ('text' in block ? block.text : '')).join('\n\n');
  return { data, text, keys: data.hits.map(({ key }) => key) };
}

/** Every row of a list, page by page, as a caller reads it who follows `nextOffset`. */
async function walk(input: SearchInput): Promise<{ pages: number[]; rows: Hit[] }> {
  const rows: Hit[] = [];
  const pages: number[] = [];
  let offset: number | undefined = 0;
  while (offset !== undefined) {
    const { hits, nextOffset, totalCount }: SearchData = await search({ ...input, offset });
    rows.push(...hits);
    pages.push(hits.length);
    expect(nextOffset).toBe(rows.length < totalCount ? rows.length : undefined);
    offset = nextOffset;
  }
  return { pages, rows };
}

describe('a page', () => {
  it.each([
    ['text', 'section', 23],
    ['notes', 'section', 44],
    ['names', 'act', 9],
  ] as const)('of %s is full while rows remain, and then short', async (corpus, query, total) => {
    const input = { query, in: corpus, limit: total - 1 };
    const full = await search(input);
    expect(full.hits).toHaveLength(total - 1);
    expect(full.nextOffset).toBe(total - 1);
    const last = await search({ ...input, offset: total - 1 });
    expect(last.hits).toHaveLength(1);
    expect(last.nextOffset).toBeUndefined();
    const exact = await search({ ...input, limit: total });
    expect(exact.hits).toHaveLength(total);
    expect(exact.nextOffset).toBeUndefined();
    for (const { totalCount } of [full, last, exact]) expect(totalCount).toBe(total);
  });

  it.each(CORPORA)('of %s without a match is empty', async (corpus) => {
    const { hits, nextOffset, totalCount } = await search({ query: 'zyzzyva', in: corpus });
    expect({ hits, nextOffset, totalCount }).toEqual({ hits: [], totalCount: 0 });
  });

  it('has 10 rows by default', async () => {
    const { hits, nextOffset } = await search({ query: 'section' });
    expect(hits).toHaveLength(10);
    expect(nextOffset).toBe(10);
    expect((await search({ query: 'section', limit: 10 })).hits).toEqual(hits);
  });

  it('has the whole number of rows in a fraction', async () => {
    const { hits, nextOffset, notice } = await search({ query: 'president', limit: 2.9 });
    expect(hits).toHaveLength(2);
    expect(nextOffset).toBe(2);
    expect(notice).toBeUndefined();
  });

  it('past the end has no rows, the count, and no next page', async () => {
    for (const offset of [3, 4, 1_000_000]) {
      const { hits, nextOffset, notice, totalCount } = await search({ query: 'president', offset });
      expect({ hits, nextOffset, totalCount }).toEqual({ hits: [], totalCount: 3 });
      expect(notice).toBe(`offset ${offset} is past the end of the list, which has 3 rows.`);
    }
    const last = await search({ query: 'president', offset: 2 });
    expect(last.hits).toHaveLength(1);
    expect(last.notice).toBeUndefined();
  });

  it.each([
    ['limit', 0, 'limit: Too small'],
    ['limit', -5, 'limit: Too small'],
    ['limit', 0.5, 'limit: Too small'],
    ['offset', -1, 'offset: Too small'],
    ['offset', 1.5, 'offset: Invalid input: expected int'],
  ])('is refused with %s %d', async (field, value, message) => {
    const refusal = await fail(searchSectionsTool, { query: 'president', [field]: value });
    expect(refusal.code).toBe(JsonRpcErrorCode.InvalidParams);
    expect(refusal.message).toContain(message);
  });
});

describe('the cap of 500 rows', () => {
  it('is a page like any other when it is asked for', async () => {
    const { data, text } = await rowans({ limit: CAP });
    expect(data.hits).toHaveLength(CAP);
    expect(data.totalCount).toBe(ROWS);
    expect(data.nextOffset).toBe(CAP);
    expect(data.notice).toBeUndefined();
    expect(text.match(/^### /gm)).toHaveLength(CAP);
    expect(text).toContain('\nNext page: offset 500\n');
  });

  it('is what a larger limit gives, with a notice', async () => {
    const { data } = await rowans({ limit: CAP + 1 });
    expect(data.hits).toHaveLength(CAP);
    expect(data.nextOffset).toBe(CAP);
    expect(data.notice).toBe(
      'limit 501 was reduced to 500, the most one call returns. Continue with offset 500.',
    );
  });

  it('is not passed by a fraction above it', async () => {
    const { data } = await rowans({ limit: CAP + 0.9 });
    expect(data.hits).toHaveLength(CAP);
    expect(data.notice).toBeUndefined();
  });

  it('leaves the rest to a next page, without a gap or a repeat', async () => {
    const reduced = 'limit 100000000000000000000 was reduced to 500, the most one call returns.';
    const first = await rowans({ limit: 1e20 });
    expect(first.data.notice).toBe(`${reduced} Continue with offset 500.`);
    const second = await rowans({ limit: 1e20, offset: first.data.nextOffset ?? 0 });
    expect(second.data.notice).toBe(reduced);
    expect(second.data.nextOffset).toBeUndefined();
    const keys = [...first.keys, ...second.keys];
    expect(keys).toHaveLength(ROWS);
    const written = Array.from({ length: ROWS }, (_, at) => `/us/usc/t11/s${at + 1}`);
    expect(keys.toSorted()).toEqual(written.toSorted());
    // Ordered by rank: a list in document order would hide a page that was sorted by itself.
    expect(keys).not.toEqual(written);
  });
});

describe('a walk to the end', () => {
  it.each<[name: string, input: SearchInput, pages: number[]]>([
    ['the text', { query: 'section', limit: 5 }, [5, 5, 5, 5, 3]],
    ['the notes', { query: 'section', in: 'notes', limit: 10 }, [10, 10, 10, 10, 4]],
    ['the names', { query: 'act', in: 'names', limit: 3 }, [3, 3, 3]],
    [
      'the notes of some topics',
      { query: 'section', in: 'notes', note_topics: ['codification', 'amendments'], limit: 2 },
      [2, 2, 2, 2, 2, 1],
    ],
    [
      'the notes inside within',
      { query: 'section', in: 'notes', within: 'Title 1', limit: 4 },
      [4, 4],
    ],
    ['the names without a year', { query: 'the act of 1799', in: 'names', limit: 4 }, [4, 4, 1]],
    ['rows one by one', { query: 'act', in: 'names', limit: 1 }, [1, 1, 1, 1, 1, 1, 1, 1, 1]],
  ])('through %s gives the rows of one large page', async (_, input, expected) => {
    const { pages, rows } = await walk(input);
    expect(pages).toEqual(expected);
    expect(new Set(rows.map(rowOf)).size).toBe(rows.length);
    expect(rows).toEqual((await search({ ...input, limit: CAP })).hits);
  });

  it('keeps rows of equal rank in one order', async () => {
    const pages = [];
    for (let offset = 0; offset < 300; offset += 60) pages.push(rowans({ limit: 60, offset }));
    const walked = (await Promise.all(pages)).flatMap(({ keys }) => keys);
    expect(walked).toEqual((await rowans({ limit: 300 })).keys);
    expect(new Set(walked).size).toBe(300);
  });
});

describe('a list that begins with the provisions whose heading is the query', () => {
  const numbersOf = (hits: readonly Hit[]): string[] =>
    hits.map(({ key }) => key.replace('/us/usc/t13/s', ''));

  it('has those by rank among themselves, and then the rest by rank', async () => {
    const { hits, totalCount } = await search({ query: 'pelicans', limit: CAP });
    // Shorter texts rank higher, and equal ones stand in the order of the Code.
    expect(numbersOf(hits).slice(0, 7)).toEqual(['7', '2', '5', '3', '6', '1', '4']);
    expect(totalCount).toBe(15);
    // The same words in another form find the same provisions, by rank alone.
    const ranked = numbersOf((await search({ query: 'pelican', limit: CAP })).hits);
    expect(ranked.toSorted()).toEqual(numbersOf(hits).toSorted());
    expect(ranked.slice(0, 7)).not.toEqual(['7', '2', '5', '3', '6', '1', '4']);
    expect(numbersOf(hits).slice(7)).toEqual(ranked.filter((number) => Number(number) > 7));
  });

  it.each([1, 2, 6, 7, 8, 14, 15])('is the same in pages of %d', async (limit) => {
    const input = { query: 'pelicans', limit };
    const { rows } = await walk(input);
    expect(rows).toEqual((await search({ ...input, limit: CAP })).hits);
    expect(new Set(rows.map(rowOf)).size).toBe(15);
  });

  it('is the same in pages inside within', async () => {
    const input = { query: 'pelicans', within: 'Title 13', limit: 4 };
    const { pages, rows } = await walk(input);
    expect(pages).toEqual([4, 4, 4, 3]);
    expect(numbersOf(rows)).toEqual(
      numbersOf((await search({ query: 'pelicans', limit: CAP })).hits),
    );
  });

  it('ends where any list ends', async () => {
    const { hits, nextOffset, notice, totalCount } = await search({
      query: 'pelicans',
      offset: 15,
    });
    expect({ hits, nextOffset, totalCount }).toEqual({ hits: [], totalCount: 15 });
    expect(notice).toBe('offset 15 is past the end of the list, which has 15 rows.');
  });
});
