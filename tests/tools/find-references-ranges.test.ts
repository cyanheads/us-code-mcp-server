/**
 * @fileoverview Tests that `uscode_find_references` lists a section inside a cited range, and a
 * subdivision that stands later in a printed list. 50 U.S.C. § 4559 is cut from the published title
 * and cites sections 551 through 559 of title 5.
 * @module tests/tools/find-references-ranges.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packFixtures, packTitles, placeholder, section } from '../helpers/uslm-index.js';

serveIndex(() => [
  ...packFixtures(['cited-ranges/usc50-rulemaking.xml']),
  ...packTitles([
    {
      number: '5',
      content: [
        ...['551', '552'].map((number) => section('5', number, 'Words.')),
        section('5', '553', 'As sections 551 to 559 of this title say.'),
        section('5', '559', 'Words.'),
      ].join(''),
    },
    {
      number: '11',
      content:
        section('11', '1', 'See section 552(b)(6), (7)(C) of title 5.') +
        section('11', '2', 'See section 552(b)(1) to (9) of title 5.') +
        section(
          '11',
          '3',
          'See <ref href="/us/usc/t46/s781\u{2013}790">46 U.S.C. 781\u{2013}790</ref>, <ref href="/us/usc/t18/s611\u{2013}626">18 U.S.C. 611\u{2013}626</ref>, <ref href="/us/usc/t15/s251\u{2013}256">15 U.S.C. 251\u{2013}256</ref>, <ref href="/us/usc/t44/s3306\u{2013}3308">44 U.S.C. 3306\u{2013}3308</ref>, and <ref href="/us/usc/t16/s1a\u{2013}2">16 U.S.C. 1a\u{2013}2</ref>.',
        ),
    },
    {
      number: '15',
      content: placeholder('/us/usc/t15/s251...256'),
    },
    {
      number: '16',
      content: section('16', '1a\u{2013}2', 'A single hyphenated section.'),
    },
    {
      number: '18',
      content: section('18', '611', 'Exists.') + section('18', '612', 'Between.'),
    },
    {
      number: '44',
      content: placeholder('/us/usc/t44/s3306...3307') + section('44', '3308', 'Live upper end.'),
    },
  ]),
]);

type Input = z.input<(typeof findReferencesTool)['input']>;

const CODE_ONLY = 'Covers references inside the Code only.';

async function find(target: string, rest: Omit<Input, 'target'> = {}) {
  const { data, text } = await call(findReferencesTool, { target, ...rest });
  const rows = data.references.map(({ basis, citation, cites, foundIn, subdivision = '' }) =>
    [citation + subdivision, foundIn, cites, basis].join(' | '),
  );
  return { ...data, rows, text };
}

const RANGE = '50 U.S.C. § 4559(a) | text | 5 U.S.C. §§ 551 to 559 | wording';

describe('a section inside a cited range', () => {
  it('is listed with the range, beside the citations of itself', async () => {
    const answer = await find('5 U.S.C. § 553');
    expect(answer.rows).toEqual([
      RANGE,
      '50 U.S.C. § 4559(b)(1) | text | 5 U.S.C. § 553(b) | link',
    ]);
    expect(answer).toMatchObject({ citingUnitCount: 1, selfReferenceCount: 1, totalCount: 2 });
    expect(answer.notice).toBe(`${CODE_ONLY} 1 of them cites a range that includes § 553.`);
    expect(answer.references[0]?.snippet).toContain('sections 551 through 559 of title 5');
    expect(answer.text).toContain(
      'Found in text · at (a) · cites 5 U.S.C. §§ 551 to 559 · basis wording',
    );
  });

  it('has the range once when it is an end of it', async () => {
    for (const end of ['551', '559']) {
      const { notice, rows } = await find(`5 U.S.C. § ${end}`, { in: 'text' });
      expect(rows).toEqual([
        `5 U.S.C. § 553 | text | 5 U.S.C. § ${end} | wording`,
        `50 U.S.C. § 4559(a) | text | 5 U.S.C. § ${end} | wording`,
      ]);
      expect(notice).toBe(CODE_ONLY);
    }
  });

  it('has it as a citation of the whole when a subdivision is asked for', async () => {
    const { notice, rows } = await find('5 U.S.C. § 553(b)');
    expect(rows).toEqual(['50 U.S.C. § 4559(b)(1) | text | 5 U.S.C. § 553(b) | link']);
    expect(notice).toBe(
      `${CODE_ONLY} 5 U.S.C. § 553 has no (b) marked today. 1 more cites § 553 as a whole; drop the subdivision to see it.`,
    );
  });

  it('is told of when only a filter leaves the range out', async () => {
    const { notice, rows } = await find('5 U.S.C. § 552', { in: 'notes' });
    expect(rows).toEqual([]);
    expect(notice).toBe(`${CODE_ONLY} 6 references without in. Omit it to see them.`);
  });

  it('has no range when the number was never used', async () => {
    const { rows, target, totalCount } = await find('5 U.S.C. § 555a');
    expect(rows).toEqual([]);
    expect(target.exists).toBe(false);
    expect(totalCount).toBe(0);
  });
});

describe('a subdivision in a printed list', () => {
  it('is listed also when it is not the first', async () => {
    expect((await find('5 U.S.C. § 552(b)(7)(C)')).rows).toEqual([
      '11 U.S.C. § 1 | text | 5 U.S.C. § 552(b)(7)(C) | wording',
    ]);
  });

  it('is listed with the range that it stands inside', async () => {
    const { notice, rows } = await find('5 U.S.C. § 552(b)(6)');
    expect(rows).toEqual([
      '11 U.S.C. § 1 | text | 5 U.S.C. § 552(b)(6) | wording',
      '11 U.S.C. § 2 | text | 5 U.S.C. § 552(b)(1) to (b)(9) | wording',
    ]);
    expect(notice).toBe(
      `${CODE_ONLY} 1 of them cites a range that includes § 552(b)(6). 5 U.S.C. § 552 has no (b)(6) marked today. 2 more cite § 552 as a whole; drop the subdivision to see them.`,
    );
  });

  it('counts by the subdivisions that are named, for the section', async () => {
    const { rows, totalCount } = await find('5 U.S.C. § 552', { within: '11' });
    expect(rows.map((row) => row.split(' | ')[2])).toEqual([
      '5 U.S.C. § 552(b)(6)',
      '5 U.S.C. § 552(b)(7)(C)',
      '5 U.S.C. § 552(b)(1)',
      '5 U.S.C. § 552(b)(9)',
    ]);
    expect(totalCount).toBe(4);
  });
});

describe('a dashed range of repealed or missing sections', () => {
  it('lists both ends of a linked range whose ends do not exist, and neither the middle nor the range itself', async () => {
    for (const end of ['781', '790']) {
      const answer = await find(`46 U.S.C. § ${end}`);
      expect(answer.rows).toEqual([`11 U.S.C. § 3 | text | 46 U.S.C. § ${end} | link`]);
      expect(answer.text).toContain(`cites 46 U.S.C. § ${end} · basis link`);
    }
    expect((await find('46 U.S.C. § 785')).rows).toEqual([]);
    const asRange = await find('46 U.S.C. §§ 781-790');
    expect(asRange.rows).toEqual([]);
    expect(asRange.notice).toContain('46 U.S.C. § 781');
  });

  it('lists both ends of a linked one-end-missing range without inventing a range row for interior sections', async () => {
    expect((await find('18 U.S.C. § 611')).rows).toEqual([
      '11 U.S.C. § 3 | text | 18 U.S.C. § 611 | link',
    ]);
    expect((await find('18 U.S.C. § 626')).rows).toEqual([
      '11 U.S.C. § 3 | text | 18 U.S.C. § 626 | link',
    ]);
    expect((await find('18 U.S.C. § 612')).rows).toEqual([]);
  });

  it('lists an interior section inside a tier-2 placeholder and a live upper end spanned from one', async () => {
    const interior = await find('15 U.S.C. § 253');
    expect(interior.rows).toEqual(['11 U.S.C. § 3 | text | 15 U.S.C. §§ 251 to 256 | wording']);
    expect(interior.text).toContain('cites 15 U.S.C. §§ 251 to 256 · basis wording');
    const liveEnd = await find('44 U.S.C. § 3308');
    expect(liveEnd.rows).toEqual(['11 U.S.C. § 3 | text | 44 U.S.C. § 3308 | link']);
  });

  it('keeps a real rising hyphenated single section intact', async () => {
    expect((await find('16 U.S.C. § 1a-2')).rows).toEqual([
      '11 U.S.C. § 3 | text | 16 U.S.C. § 1a\u{2013}2 | link',
    ]);
    expect((await find('16 U.S.C. § 1a')).rows).toEqual([]);
    expect((await find('16 U.S.C. § 2')).rows).toEqual([]);
  });
});
