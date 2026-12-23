/**
 * @fileoverview Tests for the pages of `uscode_find_references`, on a section and a law that more
 * places name than one call returns.
 * @module tests/tools/find-references-pages.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data, fail } from '../helpers/tool-calls.js';
import { packTitles, section } from '../helpers/uslm-index.js';

/**
 * Sections that each cite one section, and name one law, in three places. One of the three cites a
 * range around the section.
 */
const CITING = 504;
const TOTAL = CITING * 3;

const LAW = '<ref href="/us/pl/105/1/s1">Pub. L. 105\u{2013}1, \u{a7} 1</ref>';
const CITED = '<ref href="/us/usc/t13/s9000">section 9000 of this title</ref>';

const citing = (number: number): string => {
  const identifier = `/us/usc/t13/s${number}`;
  return `<section identifier="${identifier}"><num value="${number}">\u{a7} ${number}.</num><heading> Citing</heading>
<subsection identifier="${identifier}/a"><num value="a">(a)</num><content> See sections 8999 to 9001 of this title.</content></subsection>
<subsection identifier="${identifier}/b"><num value="b">(b)</num><content> See section 9000(a) of this title.</content></subsection>
<sourceCredit>(${LAW}, <date date="1997-01-01">Jan. 1, 1997</date>, <ref href="/us/stat/111/1">111 Stat. 1</ref>.)</sourceCredit>
<notes><note topic="codification"><heading>Codification</heading><p>As in ${CITED}, by ${LAW}.</p></note><note topic="amendments"><heading>Amendments</heading><p>By ${LAW}.</p></note></notes></section>`;
};

serveIndex(() =>
  packTitles([
    {
      number: '13',
      content: `${Array.from({ length: CITING }, (_, index) => citing(index + 1)).join('')}${['8999', '9000', '9001'].map((number) => section('13', number, 'Words.')).join('')}`,
    },
  ]),
);

type Input = z.input<(typeof findReferencesTool)['input']>;
type Answer = Data<typeof findReferencesTool>;

const CODE_ONLY = 'Covers references inside the Code only.';
const AROUND = ` ${CITING} of them cite a range that includes § 9000.`;

const short = ({ foundIn, key, note, subdivision }: Answer['references'][number]): string =>
  [key, foundIn, subdivision, note?.number].filter((part) => part !== undefined).join(' ');

const TARGETS = [
  {
    target: '13 U.S.C. § 9000',
    places: ['text (a)', 'text (b)', 'note 1'],
  },
  {
    target: 'Pub. L. 105-1',
    places: ['source_credit', 'note 1', 'note 2'],
  },
] as const;

/** Every row there is, in the order of the Code. */
const allOf = (places: readonly string[]): string[] =>
  Array.from({ length: CITING }, (_, index) =>
    places.map((place) => `/us/usc/t13/s${index + 1} ${place}`),
  ).flat();

/** An answer whose surfaces are not compared: a full page holds too much to search in a test. */
async function findMany(input: Input): Promise<{ readonly data: Answer; readonly text: string }> {
  const { content, isError, structuredContent } = await runToolContract(findReferencesTool, input);
  expect(isError).toBeFalsy();
  const text = content.map((block) => (block.type === 'text' ? block.text : '')).join('\n\n');
  return { data: structuredContent as Answer, text };
}

describe.each(TARGETS)('the references to $target', ({ places, target }) => {
  const ALWAYS = target.startsWith('Pub. L.') ? CODE_ONLY : `${CODE_ONLY}${AROUND}`;

  const all = allOf(places);

  it('come 25 at a time', async () => {
    const { data, text } = await call(findReferencesTool, { target });
    expect(data.references.map(short)).toEqual(all.slice(0, 25));
    expect(data).toMatchObject({ nextOffset: 25, totalCount: TOTAL, citingUnitCount: CITING });
    expect(data.notice).toBe(ALWAYS);
    expect(text).toContain('Next page: offset 25');
  });

  it('are the same from page to page as in one, without a gap or a repeat', async () => {
    const walked: Answer['references'] = [];
    let offset: number | undefined = 0;
    let pages = 0;
    while (offset !== undefined && pages < 20) {
      const { data }: { data: Answer } = await findMany({ target, limit: 97, offset });
      expect(data.totalCount).toBe(TOTAL);
      walked.push(...data.references);
      offset = data.nextOffset;
      pages++;
    }
    expect(pages).toBe(Math.ceil(TOTAL / 97));
    expect(walked.map(short)).toEqual(all);
    const { data } = await findMany({ target, limit: 1500 });
    expect(walked.slice(0, 1500)).toEqual(data.references);
  });

  it('stop at 1,500 in one call, and the notice says where to go on', async () => {
    const { data, text } = await findMany({ target, limit: 1501 });
    expect(data.references.map(short)).toEqual(all.slice(0, 1500));
    expect(data.nextOffset).toBe(1500);
    expect(data.notice).toBe(
      `${ALWAYS} limit 1501 was reduced to 1500, the most one call returns. Continue with offset 1500.`,
    );
    expect(text.match(/^### /gm)).toHaveLength(1500);
    expect(text).toContain('Next page: offset 1500');
    expect(text).toContain(data.notice);

    const rest = await call(findReferencesTool, { target, limit: 1500, offset: 1500 });
    expect(rest.data.references.map(short)).toEqual(all.slice(1500));
    expect(rest.data).not.toHaveProperty('nextOffset');
    expect(rest.data.notice).toBe(ALWAYS);
    expect(rest.text).not.toContain('Next page');
  });

  it('are 1,500 for exactly 1,500, without a word about it', async () => {
    const { data } = await findMany({ target, limit: 1500 });
    expect(data.references).toHaveLength(1500);
    expect(data.notice).toBe(ALWAYS);
  });

  it('take 1e20 as the most there is', async () => {
    const { data } = await call(findReferencesTool, { target, limit: 1e20, offset: 1490 });
    expect(data.references.map(short)).toEqual(all.slice(1490));
    expect(data).not.toHaveProperty('nextOffset');
    expect(data.notice).toBe(
      `${ALWAYS} limit 100000000000000000000 was reduced to 1500, the most one call returns.`,
    );
  });

  it('round a fraction down', async () => {
    const { data } = await call(findReferencesTool, { target, limit: 2.9 });
    expect(data.references.map(short)).toEqual(all.slice(0, 2));
    expect(data.nextOffset).toBe(2);
    const { data: most } = await findMany({ target, limit: 1500.5 });
    expect(most.references).toHaveLength(1500);
    expect(most.notice).toBe(ALWAYS);
  });

  it.each([TOTAL, TOTAL + 1, Number.MAX_SAFE_INTEGER])('end before offset %d', async (offset) => {
    const { data } = await call(findReferencesTool, { target, offset });
    expect(data.references).toEqual([]);
    expect(data.totalCount).toBe(TOTAL);
    expect(data).not.toHaveProperty('nextOffset');
    expect(data.notice).toBe(
      `${ALWAYS} offset ${offset} is past the end of the list, which has 1512 rows.`,
    );
  });

  it('are paged within the filters', async () => {
    const input = { target, in: 'notes', within: '/us/usc/t13/s504' } as const;
    const notes = all.slice(-3).filter((row) => row.includes(' note '));
    const { data } = await call(findReferencesTool, { ...input, limit: 1 });
    expect(data.references.map(short)).toEqual(notes.slice(0, 1));
    expect(data.totalCount).toBe(notes.length);
    expect(data.nextOffset).toBe(notes.length > 1 ? 1 : undefined);
  });
});

it.each<Partial<Input>>([
  { limit: 0 },
  { limit: -1 },
  { limit: 0.5 },
  { limit: Number.NaN },
  { offset: -1 },
  { offset: 0.5 },
  { offset: 1e20 },
])('a page of %j is refused', async (page) => {
  const { code, data } = await fail(findReferencesTool, { target: '13 U.S.C. § 9000', ...page });
  expect(code).toBe(JsonRpcErrorCode.InvalidParams);
  expect(data.reason).toBe('invalid_arguments');
});
