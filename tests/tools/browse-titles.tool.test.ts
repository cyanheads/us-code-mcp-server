/**
 * @fileoverview Tests for `uscode_browse_titles`: the list of titles, what stands under a unit, how a
 * unit is named, and every notice and refusal. Its pages have a file of their own.
 * @module tests/tools/browse-titles.tool.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data, fail } from '../helpers/tool-calls.js';
import { readFixture } from '../helpers/uslm.js';
import { FIXTURES, packFixtures, packTitles } from '../helpers/uslm-index.js';

/** What the cut titles do not hold: a chapter without anything in it. */
const TITLE_11 =
  '<chapter identifier="/us/usc/t11/ch2" status="reserved"><num value="2">CHAPTER 2\u{2014}</num><heading>RESERVED</heading></chapter>';

serveIndex(() => [...packFixtures(), ...packTitles([{ number: '11', content: TITLE_11 }])]);

type Input = z.input<(typeof browseTitlesTool)['input']>;
type Answer = Data<typeof browseTitlesTool>;
type Child = Answer['children'][number];

const RESERVED = 'Title 53 is reserved and is not listed.';

async function browse(unit?: string, rest: Omit<Input, 'unit'> = {}): Promise<Answer> {
  const { data } = await call(browseTitlesTool, { ...(unit !== undefined && { unit }), ...rest });
  return data;
}

const keysOf = ({ children }: Answer): string[] => children.map(({ key }) => key);

describe('the list of titles', () => {
  it('has every title and appendix in order, with its standing and size', async () => {
    const { children, notice, totalCount, ...rest } = await browse();
    expect(
      children.map(({ citation, noteCount, positiveLaw, sectionCount }) => [
        citation,
        positiveLaw,
        sectionCount,
        noteCount,
      ]),
    ).toEqual([
      ['Title 1', true, 2, 3],
      ['Title 2', false, 2, 0],
      ['Title 3', true, 1, 0],
      ['Title 5', true, 1, 0],
      ['5 U.S.C. App.', false, 4, 0],
      ['Title 7', false, 1, 0],
      ['Title 8', false, 2, 0],
      ['Title 10', true, 5, 0],
      ['Title 11', true, 0, 0],
      ['11 U.S.C. App.', false, 2, 0],
      ['Title 15', false, 3, 0],
      ['Title 16', false, 1, 0],
      ['Title 18', true, 2, 0],
      ['18 U.S.C. App.', false, 4, 0],
      ['Title 21', false, 1, 0],
      ['Title 25', false, 2, 0],
      ['Title 26', false, 6, 0],
      ['Title 28', true, 2, 0],
      ['28 U.S.C. App.', false, 5, 0],
      ['Title 29', false, 2, 0],
      ['Title 37', true, 1, 0],
      ['Title 42', false, 3, 0],
      ['Title 47', false, 1, 0],
      ['Title 48', false, 1, 0],
      ['Title 50', false, 3, 0],
      ['50 U.S.C. App.', false, 0, 1],
      ['Title 54', true, 2, 0],
    ]);
    expect(totalCount).toBe(27);
    expect(notice).toBe(RESERVED);
    expect(rest).toEqual({
      release: {
        publisher: 'Office of the Law Revision Counsel, U.S. House of Representatives',
        releasePoint: '119-162not155',
        currentThrough: 'Public Law 119-162, except for Public Law 119-155',
      },
      ancestors: [],
      index: {
        builtAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
        lastCheckedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      },
    });
  });

  it('describes a title and an appendix in full', async () => {
    const { data, text } = await call(browseTitlesTool, {});
    const childOf = (key: string) => data.children.find((child) => child.key === key);
    expect(childOf('/us/usc/t42')).toEqual({
      key: '/us/usc/t42',
      kind: 'title',
      citation: 'Title 42',
      label: 'Title 42',
      heading: 'THE PUBLIC HEALTH AND WELFARE',
      status: 'current',
      location: '',
      sourceUrl: 'https://uscode.house.gov/us/usc/t42/',
      noteCount: 0,
      positiveLaw: false,
      sectionCount: 3,
    });
    expect(childOf('/us/usc/t18a')).toMatchObject({
      kind: 'appendix',
      citation: '18 U.S.C. App.',
      label: 'Title 18\u{2014}APPENDIX',
      positiveLaw: false,
    });
    const lines = text.split('\n');
    const at = lines.indexOf('- Title 42 · Title 42: THE PUBLIC HEALTH AND WELFARE');
    expect(lines[at + 1]).toBe(
      '  Key `/us/usc/t42` · title · current · [Official page](<https://uscode.house.gov/us/usc/t42/>) · positive law: false · notes: 0 · sections: 3',
    );
    expect(text).toContain(`Index built `);
    expect(text).toContain('**27 total**');
  });

  it.each(['', '   ', '\n'])('is what a blank unit gives: %j', async (unit) => {
    expect(await browse(unit)).toEqual(await browse());
  });

  it('is paged like any other list', async () => {
    const all = keysOf(await browse());
    const first = await browse(undefined, { limit: 10 });
    expect(keysOf(first)).toEqual(all.slice(0, 10));
    expect(first).toMatchObject({ nextOffset: 10, totalCount: 27 });
    const last = await browse(undefined, { limit: 10, offset: 20 });
    expect(keysOf(last)).toEqual(all.slice(20));
    expect(last).not.toHaveProperty('nextOffset');
    expect(last.index).toEqual(first.index);
    const past = await browse(undefined, { offset: 27 });
    expect(past.children).toEqual([]);
    expect(past.notice).toBe(
      `offset 27 is past the end of the list, which has 27 rows. ${RESERVED}`,
    );
    expect((await browse(undefined, { limit: 1e20 })).notice).toBe(
      `limit 100000000000000000000 was reduced to 500, the most one call returns. ${RESERVED}`,
    );
  });
});

describe('a unit', () => {
  it('comes with what encloses it and what stands directly under it', async () => {
    const { data, text } = await call(browseTitlesTool, { unit: '26 U.S.C. ch. 1' });
    const title = 'Title 26\u{2014}INTERNAL REVENUE CODE';
    const subtitle = 'Subtitle A\u{2014}Income Taxes';
    expect(data).toEqual({
      release: expect.any(Object),
      unit: {
        key: '/us/usc/t26/stA/ch1',
        kind: 'chapter',
        citation: '26 U.S.C. ch. 1',
        label: 'CHAPTER 1',
        heading: 'NORMAL TAXES AND SURTAXES',
        status: 'current',
        location: `${title} › ${subtitle}`,
        noteCount: 0,
      },
      ancestors: [
        { key: '/us/usc/t26', label: 'Title 26', heading: 'INTERNAL REVENUE CODE' },
        { key: '/us/usc/t26/stA', label: 'Subtitle A', heading: 'Income Taxes' },
      ],
      children: [
        {
          key: '/us/usc/t26/stA/ch1/schP',
          kind: 'subchapter',
          label: 'Subchapter P',
          heading: 'Capital Gains and Losses',
          status: 'current',
          location: `${title} › ${subtitle} › CHAPTER 1\u{2014}NORMAL TAXES AND SURTAXES`,
          noteCount: 0,
          sectionCount: 2,
        },
      ],
      totalCount: 1,
    });
    expect(text.split('\n').slice(0, 11)).toEqual([
      '## CHAPTER 1 · 26 U.S.C. ch. 1: NORMAL TAXES AND SURTAXES',
      'Key `/us/usc/t26/stA/ch1` · chapter · current · notes: 0',
      `In ${title} › ${subtitle}`,
      '',
      'Enclosing units:',
      '- Title 26: INTERNAL REVENUE CODE (`/us/usc/t26`)',
      '- Subtitle A: Income Taxes (`/us/usc/t26/stA`)',
      '',
      '- Subchapter P · Capital Gains and Losses',
      `  Key \`/us/usc/t26/stA/ch1/schP\` · subchapter · current · notes: 0 · sections: 2 · in ${title} › ${subtitle} › CHAPTER 1\u{2014}NORMAL TAXES AND SURTAXES`,
      '',
    ]);
  });

  it.each([
    ['Title 26', '/us/usc/t26', ['/us/usc/t26/stA', '/us/usc/t26/stD']],
    ['26', '/us/usc/t26', ['/us/usc/t26/stA', '/us/usc/t26/stD']],
    [' 26 ', '/us/usc/t26', ['/us/usc/t26/stA', '/us/usc/t26/stD']],
    ['02', '/us/usc/t2', ['/us/usc/t2/ch1']],
    [
      '18a',
      '/us/usc/t18a',
      [
        '/us/usc/t18a/~1',
        '/us/usc/t18a/pl/91/538',
        '/us/usc/t18a/pl/96/456',
        '/us/usc/t18a/courtRules/Crim',
      ],
    ],
    ['42 U.S.C. ch. 21', '/us/usc/t42/ch21', ['/us/usc/t42/ch21/schI']],
    ['/us/usc/t42/ch21/schI', '/us/usc/t42/ch21/schI', ['/us/usc/t42/s1983']],
    [
      '/us/usc/t54/stIII/dB/sd1/ch3084',
      '/us/usc/t54/stIII/dB/sd1/ch3084',
      ['/us/usc/t54/s308401', '/us/usc/t54/s308402'],
    ],
    [
      '/us/usc/t5a/reorgPlans',
      '/us/usc/t5a/reorgPlans',
      ['/us/usc/t5a/reorgPlan/1949/1', '/us/usc/t5a/reorgPlan/1953/4'],
    ],
  ])('is read from %j', async (input, key, children) => {
    const answer = await browse(input);
    expect(answer.unit?.key).toBe(key);
    expect(keysOf(answer)).toEqual(children);
    expect(answer).not.toHaveProperty('notice');
    expect(answer).not.toHaveProperty('index');
  });

  it('that is an appendix is the same under every name', async () => {
    const answer = await browse('18a');
    for (const name of ['18A', 'Title 18 Appendix', '18 U.S.C. App.', '/us/usc/t18a']) {
      expect(await browse(name), name).toEqual(answer);
    }
  });

  it.each([
    ['Fed. R. Evid.', '/us/usc/t28a/courtRules/Evid'],
    ['FEDERAL RULES OF EVIDENCE', '/us/usc/t28a/courtRules/Evid'],
    ['FRCP', '/us/usc/t28a/courtRules/Civil'],
    ['Fed. R. App. Pro.', '/us/usc/t28a/courtRules/App'],
    ['Criminal Rules', '/us/usc/t18a/courtRules/Crim'],
    ['Fed. R. Bankr. P.', '/us/usc/t11a/~1'],
  ])(
    'that is a set of court rules is the same by its name as by its key: %s',
    async (name, key) => {
      const answer = await browse(key);
      expect(answer.unit?.key).toBe(key);
      expect(answer.children.length).toBeGreaterThan(0);
      expect(await browse(name)).toEqual(answer);
    },
  );

  it('that is a set of supplemental rules goes by its name and its heading', async () => {
    const set = async (name: string) => (await browse(name)).unit?.heading;
    const ADMIRALTY =
      'SUPPLEMENTAL RULES FOR ADMIRALTY OR MARITIME CLAIMS AND ASSET FORFEITURE ACTIONS';
    const SOCIAL_SECURITY =
      'SUPPLEMENTAL RULES FOR SOCIAL SECURITY ACTIONS UNDER 42 U.S.C. \u{a7} 405(g)';
    expect(await set('Supplemental Admiralty Rules')).toBe(ADMIRALTY);
    expect(await set(ADMIRALTY)).toBe(ADMIRALTY);
    expect(await set('Social Security Rules')).toBe(SOCIAL_SECURITY);
    expect(await set(SOCIAL_SECURITY)).toBe(SOCIAL_SECURITY);
    const both = await browse('Supplemental Rules');
    const other = await browse('Social Security Rules');
    expect(both.unit?.heading).toBe(ADMIRALTY);
    expect(both.notice).toBe(
      `"Supplemental Rules" names 2 units. This is ${both.unit?.key} (${ADMIRALTY}). Pass a key for another: ${other.unit?.key} (${SOCIAL_SECURITY}).`,
    );
  });

  it('that is repealed lists its placeholders, each with its status', async () => {
    const { children, unit } = await browse('/us/usc/t26/stD/ch38~1');
    expect(unit).toMatchObject({ heading: 'REPEALED', status: 'repealed' });
    expect(children.map(({ citation, sectionCount, status }) => [citation, status, sectionCount]))
      // A placeholder for several numbers is one unit.
      .toEqual([
        ['26 U.S.C. § 4521', 'repealed', 0],
        ['26 U.S.C. §§ 4531, 4532', 'repealed', 0],
        ['26 U.S.C. §§ 4551 to 4553', 'repealed', 0],
      ]);
  });

  it('that shares its number with another is the current one, and the other is named', async () => {
    const { children, notice, unit } = await browse('26 U.S.C. ch. 38');
    expect(unit).toMatchObject({ key: '/us/usc/t26/stD/ch38~2', status: 'current', noteCount: 1 });
    expect(children.map(({ key }) => key)).toEqual(['/us/usc/t26/stD/ch38/schC']);
    expect(notice).toBe(
      '"26 U.S.C. ch. 38" names 2 units. This is /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES). Pass a key for another: /us/usc/t26/stD/ch38~1 (REPEALED).',
    );
  });
});

describe('a unit that holds no others', () => {
  it.each([
    ['42 U.S.C. § 1983', '/us/usc/t42/s1983', '/us/usc/t42/s1983'],
    ['26 U.S.C. § 1252(a)(1)', '/us/usc/t26/s1252', '/us/usc/t26/s1252/a/1'],
    ['Fed. R. Evid. 702', '/us/usc/t28a/courtRules/Evid/rule702', undefined],
    ['Reorganization Plan No. 4 of 1953', '/us/usc/t5a/reorgPlan/1953/4', undefined],
    ['2 U.S.C. § 4', '/us/usc/t2/s3 /us/usc/t2/s4', undefined],
    // A form is no section, but it has words.
    ['/us/usc/t28a/courtRules/App/6', '/us/usc/t28a/courtRules/App/6', undefined],
  ])('is to be read: %s', async (input, key, address = key) => {
    const { children, notice, totalCount, unit } = await browse(input);
    expect(unit?.key).toBe(key);
    expect(children).toEqual([]);
    expect(totalCount).toBe(0);
    expect(notice).toBe(
      `This is a single provision. Call uscode_get_section with ${address} to read it.`,
    );
    const { data } = await call(getSectionTool, { citations: [address] });
    expect(data.results[0]?.outcome).toBe('found');
  });

  it('is the first of two with its number', async () => {
    const { notice, unit } = await browse('28 U.S.C. § 1932');
    expect(unit?.key).toBe('/us/usc/t28/s1932~1');
    expect(notice).toBe(
      '"28 U.S.C. § 1932" names 2 units. This is /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation). Pass a key for another: /us/usc/t28/s1932~2 (Revocation of earned release credit). This is a single provision. Call uscode_get_section with /us/usc/t28/s1932~1 to read it.',
    );
  });

  it('has only notes', async () => {
    const { notice, unit } = await browse('50a');
    expect(unit).toMatchObject({ key: '/us/usc/t50a', noteCount: 1, positiveLaw: false });
    expect(notice).toBe(
      'Nothing is printed under this unit but notes. Call uscode_get_section with /us/usc/t50a to list them.',
    );
  });

  it('has nothing at all', async () => {
    const { children, notice, unit } = await browse('11 U.S.C. ch. 2');
    expect(unit).toMatchObject({ key: '/us/usc/t11/ch2', status: 'reserved' });
    expect(children).toEqual([]);
    expect(notice).toBe('Nothing is printed under this unit.');
  });
});

describe('walking the Code by the keys it returns', () => {
  /** Addresses of the provisions in the published files. Those quoted inside another are left out. */
  const published = FIXTURES.toSorted().flatMap((name) => {
    const found: string[] = [];
    let depth = 0;
    const tags = /<(\/?)(section|courtRule|reorganizationPlan)\b([^>]*)>/g;
    for (const [, closing, , attributes = ''] of readFixture(name).matchAll(tags)) {
      if (closing) depth--;
      else if (depth++ === 0) found.push(/ identifier="([^"]*)"/.exec(attributes)?.[1] ?? 'none');
    }
    return found;
  });

  it('leads to every provision once, in order, and each key to its own unit', async () => {
    const reached: string[] = [];
    let units = 0;

    /** Provisions under a unit, itself included. */
    const walk = async (row: Child, above: readonly string[]): Promise<number> => {
      units++;
      const { ancestors, children, totalCount, unit } = await browse(row.key);
      const { sectionCount, ...self } = row;
      expect(unit).toEqual(self);
      expect(ancestors.map(({ key }) => key)).toEqual(above);
      expect(children).toHaveLength(totalCount);
      if (['courtRule', 'reorganizationPlan', 'section'].includes(row.kind)) {
        expect(sectionCount).toBe(0);
        reached.push(row.key.replace(/~\d+$/, ''));
        return 1;
      }
      let provisions = 0;
      for (const child of children) provisions += await walk(child, [...above, row.key]);
      expect(sectionCount, row.key).toBe(provisions);
      return provisions;
    };

    for (const title of (await browse()).children) await walk(title, []);
    expect(reached).toEqual(
      published.map((address, index) => (address === 'none' ? reached[index] : address)),
    );
    expect(reached).toHaveLength(59);
    expect(units).toBe(181);
  });
});

describe('a unit that is not in the Code', () => {
  it.each([
    ['nowhere', '"nowhere" names no single unit of the Code.'],
    ['Pub. L. 117-228', '"Pub. L. 117-228" names no single unit of the Code.'],
    [
      'Title 53',
      '"Title 53" names no single unit of the Code. Title 53 is reserved and has no sections.',
    ],
    ['53', '"53" names no single unit of the Code. Title 53 is reserved and has no sections.'],
    [
      '99',
      '"99" names no single unit of the Code. The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
    [
      '42 U.S.C. ch. 999',
      '"42 U.S.C. ch. 999" names no single unit of the Code. Nothing in the Code has this address. Call uscode_browse_titles with unit /us/usc/t42 to see what it holds.',
    ],
    [
      '42 U.S.C. § 99999',
      '"42 U.S.C. § 99999" names no single unit of the Code. No § 99999 in title 42. Nearest: §§ 1395w\u{2013}4, 1983.',
    ],
    ['1 U.S.C. §§ 1, 7', '"1 U.S.C. §§ 1, 7" names no single unit of the Code.'],
    ['1 U.S.C. §§ 1 to 7', '"1 U.S.C. §§ 1 to 7" names no single unit of the Code.'],
    // A range with one section in it is still a range.
    ['42 U.S.C. §§ 1981 to 1983', '"42 U.S.C. §§ 1981 to 1983" names no single unit of the Code.'],
  ])('is refused: %j', async (unit, message) => {
    const { code, data, message: said } = await fail(browseTitlesTool, { unit });
    expect(said).toBe(message);
    expect(code).toBe(JsonRpcErrorCode.NotFound);
    expect(data).toMatchObject({
      reason: 'unit_not_found',
      recovery: {
        hint: 'Name the title with a chapter ("42 U.S.C. ch. 21"), or call uscode_browse_titles with no unit to list titles and their keys. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy.',
      },
    });
    expect(data.retryable).toBeUndefined();
  });
});
