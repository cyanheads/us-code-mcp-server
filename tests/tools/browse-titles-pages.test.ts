/**
 * @fileoverview Tests for the pages of `uscode_browse_titles`, on a chapter that holds more sections
 * than one call returns.
 * @module tests/tools/browse-titles-pages.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { expect, it } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data, fail } from '../helpers/tool-calls.js';
import { packTitles, section } from '../helpers/uslm-index.js';

const TOTAL = 507;
const ALL = Array.from({ length: TOTAL }, (_, index) => `/us/usc/t13/s${index + 1}`);

serveIndex(() => {
  const sections = ALL.map((_, index) => section('13', String(index + 1), 'Words.'));
  const chapter = (number: number, content: string) =>
    `<chapter identifier="/us/usc/t13/ch${number}"><num value="${number}">CHAPTER ${number}\u{2014}</num><heading>CHAPTER</heading>${content}</chapter>`;
  return packTitles([
    {
      number: '13',
      content: chapter(1, sections.join('')) + chapter(2, section('13', '900', '.')),
    },
  ]);
});

type Input = z.input<(typeof browseTitlesTool)['input']>;
type Answer = Data<typeof browseTitlesTool>;

const UNIT = '13 U.S.C. ch. 1';

const page = async (rest: Omit<Input, 'unit'> = {}) => {
  const { data, text } = await call(browseTitlesTool, { unit: UNIT, ...rest });
  return { data, keys: data.children.map(({ key }) => key), text };
};

it('has 100 rows unless told otherwise', async () => {
  const { data, keys, text } = await page();
  expect(keys).toEqual(ALL.slice(0, 100));
  expect(data).toMatchObject({ nextOffset: 100, totalCount: TOTAL });
  expect(data).not.toHaveProperty('notice');
  expect(text).toContain('Next page: offset 100');
});

it('follows the last one without a gap or a repeat, and the pages make up one large one', async () => {
  const walked: Answer['children'] = [];
  let offset: number | undefined = 0;
  let pages = 0;
  while (offset !== undefined && pages < 20) {
    const { data }: { data: Answer } = await page({ limit: 41, offset });
    expect(data.totalCount).toBe(TOTAL);
    expect(data.unit?.key).toBe('/us/usc/t13/ch1');
    walked.push(...data.children);
    offset = data.nextOffset;
    pages++;
  }
  expect(pages).toBe(13);
  expect(walked.map(({ key }) => key)).toEqual(ALL);
  const { data } = await page({ limit: 500 });
  expect(walked.slice(0, 500)).toEqual(data.children);
});

it('stops at 500 rows, and says where to go on', async () => {
  const { data, keys, text } = await page({ limit: 501 });
  expect(keys).toEqual(ALL.slice(0, 500));
  expect(data.nextOffset).toBe(500);
  expect(data.notice).toBe(
    'limit 501 was reduced to 500, the most one call returns. Continue with offset 500.',
  );
  expect(text).toContain('Next page: offset 500');

  const rest = await page({ limit: 500, offset: 500 });
  expect(rest.keys).toEqual(ALL.slice(500));
  expect(rest.data).not.toHaveProperty('nextOffset');
  expect(rest.data).not.toHaveProperty('notice');
  expect(rest.text).not.toContain('Next page');
});

it('takes 1e20 as the most there is', async () => {
  const { data, keys } = await page({ limit: 1e20, offset: 7 });
  expect(keys).toEqual(ALL.slice(7));
  expect(data).not.toHaveProperty('nextOffset');
  expect(data.notice).toBe(
    'limit 100000000000000000000 was reduced to 500, the most one call returns.',
  );
});

it('rounds a fraction down', async () => {
  const { data, keys } = await page({ limit: 2.9 });
  expect(keys).toEqual(ALL.slice(0, 2));
  expect(data.nextOffset).toBe(2);
  const most = await page({ limit: 500.5 });
  expect(most.keys).toHaveLength(500);
  expect(most.data).not.toHaveProperty('notice');
});

it.each([TOTAL, TOTAL + 1, Number.MAX_SAFE_INTEGER])('is empty from offset %d', async (offset) => {
  const { data, keys } = await page({ offset });
  expect(keys).toEqual([]);
  expect(data.totalCount).toBe(TOTAL);
  expect(data).not.toHaveProperty('nextOffset');
  // The chapter holds sections, so it is not said to be one.
  expect(data.notice).toBe(`offset ${offset} is past the end of the list, which has 507 rows.`);
});

it.each<Partial<Input>>([
  { limit: 0 },
  { limit: -1 },
  { limit: 0.5 },
  { limit: Number.NaN },
  { offset: -1 },
  { offset: 0.5 },
  { offset: 1e20 },
])('of %j is refused', async (rest) => {
  const { code, data } = await fail(browseTitlesTool, { unit: UNIT, ...rest });
  expect(code).toBe(JsonRpcErrorCode.InvalidParams);
  expect(data.reason).toBe('invalid_arguments');
});
