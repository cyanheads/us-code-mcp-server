/**
 * @fileoverview A single place can cite the same law more than once and under several titles.
 * @module tests/tools/find-references-scope.test
 */

import { expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packTitles } from '../helpers/uslm-index.js';
import { writeSection } from '../helpers/written-sections.js';

const link = (words: string) => `<ref href="/us/pl/116/260">${words}</ref>`;
const cite = (part: string) => link(`Pub. L. 116–260, ${part}`);
const texts = [
  cite('div. N, title II, § 283(a), div. FF, title I, § 102(a)'),
  [cite('div. N, title I, § 102'), cite('div. FF, title I, § 102(b)'), cite('§ 102')].join('; '),
  link('section 102 of title I of div. FF of Pub. L. 116–260'),
  cite('§ 102(b)'),
  cite('div. FF, § 102(a)'),
  cite('div. F, title II, §§ 101–103'),
  cite('div. FF, title IX, formerly title IV, § 903(a)'),
  cite('title XXII, § 2209, formerly title II, § 227, formerly § 226'),
  cite('title II, § 101(c) [title X, § 903(a) [title III, § 4], § 904], § 105'),
  cite('div. A, title I, § 101(f) [title VI, § 659 [title II, § 206(b)(3)]'),
  cite('section 529 [titles I–III, §§ 1–3]'),
  cite('title III, formerly subch. III, § 301'),
  cite('title III, §§ 302(e)(5), formerly (e)(4), 307'),
  cite('title IV, § 417, formerly § 414, § 418(d), formerly § 415(d), §§ 424(a), 431(e)'),
  cite('§ 1 [[div. A], title XI, § 1101(a)]'),
  cite('[div. B], title IX, § 931(a)(1)'),
  cite('[title II], § 2105(b)'),
];

serveIndex(() =>
  packTitles([
    {
      number: '26',
      content: texts
        .map((words, i) => writeSection({ title: '26', number: String(i + 1), words }))
        .join(''),
    },
  ]),
);

const find = async (part: string, offset = 0, limit = 25) =>
  (await call(findReferencesTool, { target: `Pub. L. 116-260, ${part}`, offset, limit })).data;

it('keeps unqualified lookups across divisions, ranges and former numbers', async () => {
  expect((await find('§ 102')).totalCount).toBe(6);
  expect((await find('§ 102', 0, 1)).notice).toContain('Divisions named: F, FF, N.');
  expect((await find('§ 102', 6, 1)).notice).toContain('Divisions named: F, FF, N.');
  expect((await find('§ 227')).totalCount).toBe(1);
  expect((await find('§ 226')).totalCount).toBe(1);
});

it('groups and pages only the matching mentions', async () => {
  const part = 'div. FF, tit. I, § 102';
  const first = await find(part, 0, 1);
  expect(first).toMatchObject({
    target: { citation: 'Pub. L. 116–260, div. FF, title I, § 102' },
    totalCount: 3,
    citingUnitCount: 3,
    nextOffset: 1,
  });
  expect(first.notice).toContain('2 places');
  expect((await find(part, 1, 1)).references).toMatchObject([
    { cites: 'div. FF, title I, § 102(b)' },
  ]);
  expect((await find(part, 2, 1)).references).toMatchObject([{ key: '/us/usc/t26/s3' }]);
  expect((await find(part, 3, 1)).references).toEqual([]);
  expect((await find(part, 0, 1501)).notice).toContain('1500');
  expect((await find('title I, § 102')).notice).toContain('FF, N');
});

it.each([
  ['div. N, § 102', [2]],
  ['div. F, title II, § 102', [6]],
  ['div. FF, title IX, § 903', [7]],
  ['title IV, § 903', []],
  ['title XXII, § 2209', [8]],
  ['title XXII, § 227', []],
  ['title II, § 227', []],
  ['title XXII, § 226', []],
  ['title II, § 101', [6, 9]],
  ['title VI, § 659', [10]],
  ['title II, § 206', [10]],
  ['title II, § 2', [11]],
  ['title II, § 529', []],
  ['title III, § 301', [12]],
  ['title III, § 307', [13]],
  ['title IV, § 414', []],
  ['title IV, § 418', [14]],
  ['title IV, § 415', []],
  ['title IV, § 431', [14]],
  ['title X, § 903', [9]],
  ['title III, § 4', [9]],
  ['title X, § 904', [9]],
  ['title II, § 105', [9]],
  ['title II, § 903', []],
  ['title X, § 101', []],
  ['div. A, title XI, § 1101', [15]],
  ['div. A, § 1', []],
  ['div. B, title IX, § 931', [16]],
  ['title II, § 2105', [17]],
] as const)('limits %s to the designation printed for the section', async (part, rows) => {
  const answer = await find(part);
  expect(answer.references.map(({ key }) => key)).toEqual(rows.map((n) => `/us/usc/t26/s${n}`));
  expect(answer.notice).not.toContain('Nothing in the Code names this law');
});

it('refuses competing titles', async () => {
  const { data } = await fail(findReferencesTool, { target: 'Pub. L. 116-260, title I, title II' });
  expect(data.reason).toBe('target_unparsed');
});
