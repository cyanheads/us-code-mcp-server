/**
 * @fileoverview Tests for `uscode_find_references`: how a target is read, what each row says, what
 * the filters leave out, and every notice and refusal. The completeness of the list and its pages
 * have files of their own.
 * @module tests/tools/find-references.tool.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data, fail } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { note, writeSection } from '../helpers/written-sections.js';

const link = (path: string, words: string): string =>
  `<ref href="/us/usc/t11/s105${path}">${words}</ref>`;

/** What the cut titles do not hold: one section cited in every way, and parts three levels deep. */
const TITLE_11 = [
  `<section identifier="/us/usc/t11/s101"><num value="101">\u{a7} 101.</num><heading> Deep</heading>
<subsection identifier="/us/usc/t11/s101/a"><num value="a">(a)</num><chapeau> If\u{2014}</chapeau>
<paragraph identifier="/us/usc/t11/s101/a/1"><num value="1">(1)</num><chapeau> either\u{2014}</chapeau>
<subparagraph identifier="/us/usc/t11/s101/a/1/A"><num value="A">(A)</num><content> ${link('/b/2/A', 'section 105(b)(2)(A) of this title')} applies;</content></subparagraph></paragraph></subsection>
<subsection identifier="/us/usc/t11/s101/b"><num value="b">(b)</num><content> See section 105(b)(20) of this title.</content></subsection></section>`,
  writeSection({
    title: '11',
    number: '102',
    words:
      'Sections 105 to 107 of this title apply, and so does section 1932 of title 28, United States Code.',
    notes: [note('amendments', 'Section 105(b) of this title was amended.', 'Amendments')],
  }),
  writeSection({
    title: '11',
    number: '103',
    status: 'repealed',
    heading: 'Repealed',
    notes: [note('codification', `See ${link('/b/2', 'section 105(b)(2) of this title')}.`)],
  }),
  `<section identifier="/us/usc/t11/s105"><num value="105">\u{a7} 105.</num><heading> Cited</heading>
<subsection identifier="/us/usc/t11/s105/a"><num value="a">(a)</num><content> As ${link('/b', 'section 105(b) of this title')} and ${link('', 'section 105 of this title')} say.</content></subsection>
<subsection identifier="/us/usc/t11/s105/b"><num value="b">(b)</num><chapeau> If\u{2014}</chapeau>
<paragraph identifier="/us/usc/t11/s105/b/2"><num value="2">(2)</num><content> two; or</content></paragraph>
<paragraph identifier="/us/usc/t11/s105/b/20"><num value="20">(20)</num><content> twenty.</content></paragraph></subsection></section>`,
  writeSection({ title: '11', number: '106', words: 'Inside the range.' }),
  writeSection({ title: '11', number: '107', words: 'The end of the range.' }),
  writeSection({
    title: '11',
    number: '108',
    words: `${'before '.repeat(60)}<ref href="/us/usc/t11/s109">section 109 of this title</ref>${' after'.repeat(60)}.`,
  }),
  writeSection({ title: '11', number: '109', words: 'Quoted from far away.' }),
].join('');

const act = (law: string, words: string): string => `<ref href="/us/pl/${law}">${words}</ref>`;

/** Sections of older laws, in the words OLRC has for them. */
const TITLE_43 = [
  writeSection({
    title: '43',
    number: '932',
    status: 'repealed',
    heading: 'Repealed',
    notes: [
      note(
        'codification',
        'Section, R.S. § 2477, authorized rights-of-way for construction of highways.',
      ),
      note(
        'miscellaneous',
        'pursuant to Revised Statute 2477 ([former] 43 U.S.C. 932) shall take effect',
      ),
    ],
  }),
  writeSection({
    title: '43',
    number: '933',
    words:
      'Relief under section 1977, 1979, or 1980 of the Revised Statutes (42 U.S.C. 1981, 1983) or title 62 of the Revised Statutes.',
    notes: [
      note(
        'referencesInText',
        'The Act consisted of R.S. §§ 1977 to 1980, which are classified to chapter 21.',
      ),
      note('amendments', `${act('101/509', 'Pub. L. 101–509')}, §§ 401–405, added subsec. (b).`),
      note(
        'priorProvisions',
        `A prior section, ${act('85/536', 'Pub. L. 85–536')}, § 2[8], July 18, 1958, was repealed.`,
      ),
    ],
  }),
  writeSection({
    title: '43',
    number: '934',
    words: 'It does not apply to the Hawaii Prepaid Health Care Act (Haw. Rev. Stat. § 1979).',
  }),
].join('');

serveIndex(() => [
  ...packFixtures(),
  ...packTitles([
    { number: '11', content: TITLE_11 },
    { number: '43', content: TITLE_43 },
    {
      number: '12',
      content: writeSection({ title: '12', number: '1', words: 'See section 105 of title 11.' }),
    },
  ]),
]);

type Input = z.input<(typeof findReferencesTool)['input']>;
type Answer = Data<typeof findReferencesTool>;
type Reference = Answer['references'][number];

const CODE_ONLY = 'Covers references inside the Code only.';
/** For a section without a range around it. */
const ALWAYS = CODE_ONLY;
/** For a section of a law, a printed range counts another way. */
const IN_A_LAW = `${CODE_ONLY} A range such as §§ 101–105 of a law is listed under every whole number in it, and a number with a letter, such as § 103A, only where it is printed.`;
const NO_SECTION = 'No section has this number today.';
const GONE = `${NO_SECTION} Provisions that still cite it are listed.`;

async function find(target: string, rest: Omit<Input, 'target'> = {}): Promise<Answer> {
  const { data } = await call(findReferencesTool, { target, ...rest });
  return data;
}

/** A row in short: `48/s2199 (b)(2)(C) text -> 15 U.S.C. § 657a, link`. */
function short({ basis, cites, foundIn, key, note, subdivision }: Reference): string {
  const place = [key.replace('/us/usc/t', ''), subdivision, foundIn, note?.number];
  return `${place.filter((part) => part !== undefined).join(' ')} -> ${cites}, ${basis}`;
}

const rowsOf = async (target: string, rest: Omit<Input, 'target'> = {}): Promise<string[]> =>
  (await find(target, rest)).references.map(short);

describe('a section', () => {
  it('comes with each place that cites it, and who cites it', async () => {
    const { data, text } = await call(findReferencesTool, { target: '15 U.S.C. § 657a' });
    const citing = {
      key: '/us/usc/t48/s2199',
      kind: 'section',
      citation: '48 U.S.C. § 2199',
      heading: 'Expansion of HUBZones in Puerto Rico',
      status: 'current',
      location:
        'Title 48\u{2014}TERRITORIES AND INSULAR POSSESSIONS › CHAPTER 20\u{2014}PUERTO RICO OVERSIGHT, MANAGEMENT, AND ECONOMIC STABILITY › SUBCHAPTER IV\u{2014}MISCELLANEOUS PROVISIONS',
      sourceUrl: 'https://uscode.house.gov/us/usc/t48/s2199/',
    };
    expect(data).toEqual({
      release: {
        publisher: 'Office of the Law Revision Counsel, U.S. House of Representatives',
        releasePoint: '119-162not155',
        currentThrough: 'Public Law 119-162, except for Public Law 119-155',
      },
      target: { kind: 'section', citation: '15 U.S.C. § 657a', exists: false },
      references: [
        {
          ...citing,
          foundIn: 'text',
          subdivision: '(b)(2)(C)',
          cites: '15 U.S.C. § 657a',
          basis: 'link',
          snippet: expect.stringContaining('HUBZone program under section 657a of title 15;'),
        },
        {
          ...citing,
          foundIn: 'note',
          note: { number: 1, topic: 'referencesInText', heading: 'References in Text' },
          cites: '15 U.S.C. § 657a(b)(5)',
          basis: 'link',
          snippet:
            'Section 632(p)(5) of title 15, referred to in subsec. (b)(1), was redesignated as section 657a(b)(5) of Title 15, Commerce and Trade, by Pub. L. 115\u{2013}91, div. A, title XVII, § 1701(a)(2), Dec. 12, 2017, 131 Stat. 1795.',
        },
      ],
      totalCount: 2,
      citingUnitCount: 1,
      selfReferenceCount: 0,
      notice: `${ALWAYS} ${GONE}`,
    });

    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      '## References to 15 U.S.C. § 657a',
      'section · exists today: false',
    ]);
    expect(lines).toContain('Found in text · at (b)(2)(C) · cites 15 U.S.C. § 657a · basis link');
    expect(lines).toContain('**2 total**');
    expect(lines).toContain('**Citing units:** 1');
    expect(lines).toContain('**References to itself, left out:** 0');
  });

  it('that exists is described as the Code has it', async () => {
    const { target } = await find('1 U.S.C. § 7');
    expect(target).toEqual({
      kind: 'section',
      citation: '1 U.S.C. § 7',
      exists: true,
      key: '/us/usc/t1/s7',
      heading: 'Marriage',
      url: 'https://uscode.house.gov/us/usc/t1/s7/',
    });
  });

  it('is cited by links and by plain words, each marked as what it is', async () => {
    expect(await rowsOf('11 U.S.C. § 105')).toEqual([
      '11/s101 (a)(1)(A) text -> 11 U.S.C. § 105(b)(2)(A), link',
      '11/s101 (b) text -> 11 U.S.C. § 105(b)(20), wording',
      '11/s102 text -> 11 U.S.C. § 105, wording',
      '11/s102 note 1 -> 11 U.S.C. § 105(b), wording',
      '11/s103 note 1 -> 11 U.S.C. § 105(b)(2), link',
      '12/s1 text -> 11 U.S.C. § 105, wording',
    ]);
    // Neither is a link in the published files.
    expect(await rowsOf('26 U.S.C. § 1245')).toEqual([
      '26/s1252 (b) text -> 26 U.S.C. § 1245, wording',
    ]);
    expect(await rowsOf('54 U.S.C. § 308402')).toEqual([
      '54/s308401 text -> 54 U.S.C. § 308402(a), wording',
    ]);
  });

  it('is not listed for what it says of itself, only counted', async () => {
    const { citingUnitCount, selfReferenceCount, totalCount } = await find('11 U.S.C. § 105');
    expect({ citingUnitCount, selfReferenceCount, totalCount }).toEqual({
      citingUnitCount: 4,
      selfReferenceCount: 2,
      totalCount: 6,
    });
    expect((await find('26 U.S.C. § 1245')).selfReferenceCount).toBe(1);
    expect((await find('11 U.S.C. § 105(b)')).selfReferenceCount).toBe(1);
    expect((await find('11 U.S.C. § 105', { in: 'notes' })).selfReferenceCount).toBe(0);
  });

  it('at an end of a range is cited itself, and inside it with the range', async () => {
    expect(await rowsOf('11 U.S.C. § 107')).toEqual(['11/s102 text -> 11 U.S.C. § 107, wording']);
    expect(await rowsOf('11 U.S.C. § 106')).toEqual([
      '11/s102 text -> 11 U.S.C. §§ 105 to 107, wording',
    ]);
    expect((await find('11 U.S.C. § 106')).notice).toBe(
      `${ALWAYS} 1 of them cites a range that includes § 106.`,
    );
  });

  it('is quoted with the words around the citation, cut between words', async () => {
    const { references } = await find('11 U.S.C. § 109');
    const [before = '', after = ''] =
      references[0]?.snippet.split('section 109 of this title') ?? [];
    expect(before).toBe('before '.repeat(18));
    expect(after).toMatch(/^(?: after){23,28}$/);
  });

  it.each([
    '1 USC 7',
    '1 U. S. C. § 7',
    'section 7 of title 1, United States Code',
    '/us/usc/t1/s7',
    'https://uscode.house.gov/us/usc/t1/s7/',
    '  1 U.S.C. § 7  ',
  ])('is read from %j', async (target) => {
    const { references, target: read } = await find(target);
    expect(read).toMatchObject({ citation: '1 U.S.C. § 7', key: '/us/usc/t1/s7' });
    expect(references.map(short)).toEqual([
      '1/s1 note 2 -> 1 U.S.C. § 7, link',
      '1/s1 note 2 -> 1 U.S.C. § 7, link',
      '1/s1 note 5 -> 1 U.S.C. § 7, link',
    ]);
  });

  it('is found with a hyphen for the dash that OLRC prints, and in any case', async () => {
    expect(await rowsOf('42 U.S.C. 1320a-7b')).toEqual([
      '18/s2326 text -> 42 U.S.C. § 1320a\u{2013}7b, link',
    ]);
    expect(await rowsOf('28 U.S.C. 1738c')).toHaveLength(3);
    expect(await rowsOf('28 U.S.C. 1738C')).toHaveLength(3);
  });

  it.each([
    ['15 U.S.C. § 657a'],
    ['1 U.S.C. § 7'],
    ['11 U.S.C. § 105'],
    ['8 U.S.C. § 1101'],
    ['50 U.S.C. § 3024'],
  ])('%s is quoted by the provision and note that each row names', async (target) => {
    const { references } = await find(target);
    expect(references.length).toBeGreaterThan(0);
    for (const { key, note, snippet } of references) {
      const { data } = await call(getSectionTool, {
        citations: [key],
        ...(note && { notes: [String(note.number)] }),
      });
      const [unit] = data.results[0]?.units ?? [];
      const words = note
        ? unit?.notes?.find(({ number }) => number === note.number)?.text
        : unit?.text;
      expect(words).toContain(snippet);
    }
  });
});

describe('a subdivision', () => {
  it('is cited by what names it or a part of it, and not by a label that starts alike', async () => {
    const { citingUnitCount, notice, references, target } = await find('11 U.S.C. § 105(b)(2)');
    expect(target).toEqual({
      kind: 'section',
      citation: '11 U.S.C. § 105(b)(2)',
      exists: true,
      key: '/us/usc/t11/s105/b/2',
      heading: 'Cited',
      url: 'https://uscode.house.gov/us/usc/t11/s105/',
    });
    expect(references.map(short)).toEqual([
      '11/s101 (a)(1)(A) text -> 11 U.S.C. § 105(b)(2)(A), link',
      '11/s103 note 1 -> 11 U.S.C. § 105(b)(2), link',
    ]);
    expect(citingUnitCount).toBe(2);
    expect(notice).toBe(
      `${ALWAYS} 2 more cite § 105 as a whole; drop the subdivision to see them.`,
    );
  });

  it('is read in the case OLRC prints, and from its key', async () => {
    for (const target of ['11 U.S.C. § 105(B)(2)', '/us/usc/t11/s105/b/2']) {
      const { references, target: read } = await find(target);
      expect(read).toMatchObject({
        citation: '11 U.S.C. § 105(b)(2)',
        key: '/us/usc/t11/s105/b/2',
      });
      expect(references).toHaveLength(2);
    }
  });

  it('that OLRC does not mark is looked up all the same', async () => {
    const { notice, references, target } = await find('11 U.S.C. § 105(b)(2)(A)');
    expect(target).not.toHaveProperty('key');
    expect(target).toMatchObject({ citation: '11 U.S.C. § 105(b)(2)(A)', exists: true });
    expect(references.map(short)).toEqual([
      '11/s101 (a)(1)(A) text -> 11 U.S.C. § 105(b)(2)(A), link',
    ]);
    expect(notice).toBe(
      `${ALWAYS} 11 U.S.C. § 105 has no (b)(2)(A) marked today. 2 more cite § 105 as a whole; drop the subdivision to see them.`,
    );
  });

  it('of a section that is gone is looked up by its number', async () => {
    const { notice, references, target } = await find('15 U.S.C. § 632(p)');
    expect(target).toEqual({ kind: 'section', citation: '15 U.S.C. § 632(p)', exists: false });
    expect(references.map(short)).toEqual(['48/s2199 note 1 -> 15 U.S.C. § 632(p)(5), link']);
    expect(notice).toBe(
      `${ALWAYS} ${GONE} 2 more cite § 632 as a whole; drop the subdivision to see them.`,
    );
  });

  it('counts the citations of the whole section within the same filters', async () => {
    expect((await find('11 U.S.C. § 105(b)', { within: '12' })).notice).toBe(
      `${ALWAYS} 1 more cites § 105 as a whole; drop the subdivision to see it. 4 references without within. Omit it to see them.`,
    );
    expect((await find('11 U.S.C. § 105(b)', { in: 'notes' })).notice).toBe(ALWAYS);
  });
});

describe('a number without one live section', () => {
  it.each<[target: string, info: Partial<Answer['target']>]>([
    ['2 U.S.C. § 4', { key: '/us/usc/t2/s3 /us/usc/t2/s4', heading: 'Omitted' }],
    [
      '42 U.S.C. § 1a',
      {
        key: '/us/usc/t42/s1...1j',
        heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
      },
    ],
    ['16 U.S.C. § 470f', { key: '/us/usc/t16/s470f' }],
    // OLRC gives no status it documents, and the heading says it was omitted.
    ['10 U.S.C. § 929a', { key: '/us/usc/t10/s929a', heading: 'Art. 129a. Omitted' }],
  ])('%s leads to its placeholder', async (target, info) => {
    const { notice, target: read, totalCount } = await find(target);
    expect(read).toMatchObject({ kind: 'section', citation: target, exists: false, ...info });
    expect(totalCount).toBe(0);
    expect(notice).toBe(`${ALWAYS} ${NO_SECTION}`);
  });

  it('that no unit carries has nothing to describe', async () => {
    const { notice, target, totalCount } = await find('42 U.S.C. § 99999');
    expect(target).toEqual({ kind: 'section', citation: '42 U.S.C. § 99999', exists: false });
    expect(totalCount).toBe(0);
    expect(notice).toBe(`${ALWAYS} ${NO_SECTION}`);
  });

  it('is looked for in a set of court rules by its name as by its key', async () => {
    for (const [name, key] of [
      ['Fed. R. Civ. P.', '/us/usc/t28a/courtRules/Civil'],
      ['Federal Rules of Bankruptcy Procedure', '/us/usc/t11a/~1'],
    ] as const) {
      const inSet = await find('28 U.S.C. § 2072', { within: key });
      expect(await find('28 U.S.C. § 2072', { within: name }), name).toEqual(inSet);
    }
    expect((await find('28 U.S.C. § 2072', { within: 'Supplemental Rules' })).notice).toContain(
      'within names 2 units, all of them covered: ',
    );
  });

  it('that is gone has nothing listed when a filter leaves nothing', async () => {
    expect((await find('15 U.S.C. § 657a', { within: '42' })).notice).toBe(
      `${ALWAYS} ${NO_SECTION} 2 references without within. Omit it to see them.`,
    );
  });

  it('that no unit carries can be a range of old numbers, and one of them is named to ask for', async () => {
    for (const range of ['41 U.S.C. 351-358', '40 U.S.C. 276a\u{2014}276a\u{2013}5']) {
      const { notice, target, totalCount } = await find(range);
      const first = range.startsWith('41') ? '41 U.S.C. § 351' : '40 U.S.C. § 276a';
      expect(target).toMatchObject({ kind: 'section', exists: false });
      expect(totalCount).toBe(0);
      expect(notice).toBe(
        `${ALWAYS} ${NO_SECTION} If you meant a range, ask for one section of it, such as ${first}.`,
      );
    }
    // A suffix that is lower than the number in front of it opens no range.
    expect((await find('42 U.S.C. § 2000e-99')).notice).toBe(`${ALWAYS} ${NO_SECTION}`);
  });

  it.each(['28 U.S.C. § 1932', '/us/usc/t28/s1932~2', '/us/usc/t28/s1932~1'])(
    '%s stands for both sections that have the number',
    async (target) => {
      const { notice, references, target: read } = await find(target);
      expect(read).toEqual({ kind: 'section', citation: '28 U.S.C. § 1932', exists: true });
      expect(references.map(short)).toEqual(['11/s102 text -> 28 U.S.C. § 1932, wording']);
      expect(notice).toBe(
        `${ALWAYS} 28 U.S.C. § 1932 names 2 provisions: /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation); /us/usc/t28/s1932~2 (Revocation of earned release credit). The references do not say which is meant.`,
      );
    },
  );

  it('stands for a live section and for the placeholder that lists it', async () => {
    const { notice, target } = await find('10 U.S.C. § 2891');
    expect(target).toEqual({ kind: 'section', citation: '10 U.S.C. § 2891', exists: true });
    expect(notice).toContain(
      '10 U.S.C. § 2891 names 2 provisions: /us/usc/t10/s2891 (Requirements relating to contracts for provision of housing units); /us/usc/t10/s2891 /us/usc/t10/s2892 (Repealed. ',
    );
  });

  it('is said of a subdivision that a section prints twice', async () => {
    const { notice, target } = await find('/us/usc/t8/s1182/t/1~2');
    expect(target).toMatchObject({ citation: '8 U.S.C. § 1182(t)(1)', exists: true });
    expect(target).not.toHaveProperty('key');
    expect(notice).toBe(
      `${ALWAYS} 8 U.S.C. § 1182(t)(1) names 2 provisions: /us/usc/t8/s1182/t/1~1 (Inadmissible aliens); /us/usc/t8/s1182/t/1~2 (Inadmissible aliens). The references do not say which is meant.`,
    );
  });
});

describe('a law', () => {
  it('comes with one row for each unit and place that names it', async () => {
    const { citingUnitCount, notice, references, selfReferenceCount, target, totalCount } =
      await find('Pub. L. 117-228');
    expect(target).toEqual({
      kind: 'law',
      citation: 'Pub. L. 117\u{2013}228',
      url: 'https://www.govinfo.gov/link/plaw/117/public/228?link-type=html',
    });
    expect(references.map(short)).toEqual([
      '1/s1 note 2 -> § 1, link',
      '1/s7 source_credit -> § 5, link',
      '1/s7 note 1 -> Pub. L. 117\u{2013}228, link',
      '1/s7 note 2 -> § 8, link',
      '1/s7 note 3 -> § 6, link',
    ]);
    expect({ citingUnitCount, selfReferenceCount, totalCount }).toEqual({
      citingUnitCount: 2,
      totalCount: 5,
    });
    expect(notice).toBe(CODE_ONLY);
  });

  it('is found in the text of a provision and in the heading of what it repealed', async () => {
    expect(await rowsOf('Pub. L. 89-554')).toEqual([
      '5a/reorgPlan/1953/4 text -> § 8(a), link',
      '8/s1551 note 1 -> § 1, link',
    ]);
    const { references } = await find('Pub. L. 87-456');
    expect(references.map(short)).toEqual([
      '26/s4521 heading -> title III, § 302(d), link',
      '26/s4531 /us/usc/t26/s4532 heading -> title III, § 302(d), link',
      '26/s4551...4553 heading -> title III, § 302(d), link',
      '26/stD/ch38~2 note 1 -> title III, § 302(d), link',
    ]);
    expect(references[0]).toMatchObject({
      status: 'repealed',
      snippet: 'Repealed. Pub. L. 87\u{2013}456, title III, § 302(d), May 24, 1962, 76 Stat. 77',
    });
  });

  it.each([
    'Public Law 117\u{2013}228',
    'Public Law No. 117-228',
    'P.L. 117-228',
    'PL 117-228',
    '/us/pl/117/228',
  ])('is read from %j', async (target) => {
    const { target: read, totalCount } = await find(target);
    expect(read.citation).toBe('Pub. L. 117\u{2013}228');
    expect(totalCount).toBe(5);
  });

  it.each([
    'June 6, 1934, ch. 404',
    'Act June 6, 1934, ch. 404',
    'act of June 6, 1934, ch. 404',
    '/us/act/1934-06-06/ch404',
  ])('before 1957 is read from %j', async (target) => {
    const { references, target: read } = await find(target);
    expect(read).toEqual({ kind: 'law', citation: 'June 6, 1934, ch. 404' });
    expect(references.map(short)).toEqual([
      '15/s78a source_credit -> title I, § 1, link',
      '15/s78a note 1 -> June 6, 1934, ch. 404, link',
      '15/s78j source_credit -> title I, § 10, link',
    ]);
  });

  it.each([
    ['Pub. L. 93-112, § 504', 'Pub. L. 93\u{2013}112, § 504', '29/s794', 'title V, § 504'],
    ['section 504 of Pub. L. 93-112', 'Pub. L. 93\u{2013}112, § 504', '29/s794', 'title V, § 504'],
    ['June 6, 1934, ch. 404, § 10', 'June 6, 1934, ch. 404, § 10', '15/s78j', 'title I, § 10'],
    [
      'section 10 of the Act of June 6, 1934, ch. 404',
      'June 6, 1934, ch. 404, § 10',
      '15/s78j',
      'title I, § 10',
    ],
  ])('and its section lead to where %s is codified', async (target, citation, unit, cites) => {
    const { notice, references, target: read } = await find(target);
    expect(read).toEqual({ kind: 'law', citation });
    expect(references.map(short)).toEqual([`${unit} source_credit -> ${cites}, link`]);
    expect(notice).toBe(IN_A_LAW);
  });

  it('and its section keep the first part that names the section', async () => {
    const { references } = await find('Pub. L. 113-295, § 221');
    expect(references.map(short)).toEqual([
      '26/s1245 source_credit -> div. A, title II, § 221(a)(34)(H), link',
      '26/s1252 source_credit -> div. A, title II, § 221(a)(85), link',
      '26/s1252 note 1 -> § 221(a)(85)(A), link',
      '26/s1252 note 2 -> section 221(b), link',
    ]);
  });

  it.each([
    'R.S. § 1979',
    'R.S. 1979',
    'R.S., § 1979',
    'Rev. Stat. § 1979',
    'Revised Statutes § 1979',
    'section 1979 of the Revised Statutes',
  ])('is the Revised Statutes in %j', async (target) => {
    const { notice, references, target: read, totalCount } = await find(target);
    expect(read).toEqual({ kind: 'law', citation: 'R.S. § 1979' });
    expect(references.map(short)).toEqual([
      '42/s1983 source_credit -> § 1979, wording',
      '43/s933 text -> section 1977, 1979, or 1980, wording',
      '43/s933 note 1 -> §§ 1977 to 1980, wording',
    ]);
    expect(totalCount).toBe(3);
    expect(notice).toBe(IN_A_LAW);
  });

  it('is the Revised Statutes as a whole, without what names no part of them', async () => {
    for (const target of ['R.S.', 'Revised Statutes']) {
      const { notice, references, target: read } = await find(target, { within: 'Title 43' });
      expect(read).toEqual({ kind: 'law', citation: 'R.S.' });
      expect(references.map(short)).toEqual([
        '43/s932 note 1 -> § 2477, wording',
        '43/s932 note 2 -> Revised Statute 2477, wording',
        '43/s933 text -> section 1977, 1979, or 1980, wording',
        '43/s933 note 1 -> §§ 1977 to 1980, wording',
      ]);
      expect(notice).toBe(
        `${CODE_ONLY} Places that name the Revised Statutes without a section or a title are not listed.`,
      );
    }
  });

  it('is found in notes when no source credit has the section', async () => {
    const { notice, references } = await find('R.S. § 2477');
    expect(references.map(short)).toEqual([
      '43/s932 note 1 -> § 2477, wording',
      '43/s932 note 2 -> Revised Statute 2477, wording',
    ]);
    expect(notice).toBe(IN_A_LAW);
  });

  it.each<[target: string, rest: Omit<Input, 'target'>, notice: string]>([
    [
      'R.S. § 5555',
      {},
      '6 places name a section or a title of the Revised Statutes, none of them § 5555. Drop the section to see them.',
    ],
    ['R.S. § 1979', { in: 'heading' }, '3 references without in. Omit it to see them.'],
    [
      'section 1977A of title 24 of the Revised Statutes',
      {},
      'title 24 was set aside. The lookup matches divisions, Roman-numbered titles and sections only. 6 places name a section or a title of the Revised Statutes, none of them § 1977A. Drop the section to see them.',
    ],
  ])('%s with %j says what the Revised Statutes have instead', async (target, rest, notice) => {
    const answer = await find(target, rest);
    expect(answer.references).toEqual([]);
    expect(answer.notice).toBe(`${IN_A_LAW} ${notice}`);
  });

  it.each([
    ['Pub. L. 101-509, § 403', '43/s933 note 2 -> §§ 401–405, link'],
    ['Pub. L. 85-536, § 8', '43/s933 note 3 -> § 2[8], link'],
  ])('and its section are found in a range and in a bracket: %s', async (target, row) => {
    expect((await find(target)).references.map(short)).toEqual([row]);
  });

  it('reads what a source credit lists, law and provision together', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['42 U.S.C. § 1983', '25 U.S.C. § 1'],
    });
    const entries = data.results.flatMap(({ units }) =>
      units.flatMap(({ key, sourceCreditLaws = [] }) =>
        sourceCreditLaws.slice(0, 1).map(({ law, provision }) => ({ key, law, provision })),
      ),
    );
    expect(entries).toEqual([
      { key: '/us/usc/t42/s1983', law: 'R.S.', provision: '§ 1979' },
      { key: '/us/usc/t25/s1', law: 'R.S.', provision: '§ 462' },
    ]);
    for (const { key, law, provision } of entries) {
      for (const joint of [' ', ', ']) {
        const { references } = await find(`${law}${joint}${provision}`, { in: 'source_credit' });
        expect(references.map((reference) => reference.key)).toEqual([key]);
      }
    }
  });

  it.each(['Colo. Rev. Stat. § 18-1-101', 'A.R.S. § 13-1105', 'R.S. 14:30', 'R.S. §§ 47, 48'])(
    'is not read from %s',
    async (target) => {
      const { data } = await fail(findReferencesTool, { target });
      expect(data.reason).toBe('target_unparsed');
    },
  );

  it.each([
    [
      'R.S. § 1979, 42 U.S.C. § 1983',
      '"R.S. § 1979" was set aside: only 42 U.S.C. § 1983 is looked up.',
    ],
    [
      '42 U.S.C. § 1983 (R.S. § 1979)',
      '(R.S. § 1979) was set aside: only 42 U.S.C. § 1983 is looked up.',
    ],
    [
      'Veterans’ Self-Help Act, 42 U.S.C. § 1983',
      '"Veterans’ Self-Help Act" was set aside: only 42 U.S.C. § 1983 is looked up.',
    ],
  ])('gives way to the section of the Code beside it: %s', async (target, notice) => {
    const answer = await find(target);
    expect(answer.target).toMatchObject({ kind: 'section', citation: '42 U.S.C. § 1983' });
    expect(answer.notice).toBe(`${ALWAYS} ${notice}`);
  });

  it.each([
    ['section 504(a) of Pub. L. 93-112', '(a) was'],
    ['Pub. L. 93-112, title V, § 504(a)(1)', '(a)(1) was'],
    ['title V of Pub. L. 93-112', ''],
  ])('is matched down to its sections: %s', async (target, setAside) => {
    const { notice, references } = await find(target);
    expect(references.map(short)).toEqual(['29/s794 source_credit -> title V, § 504, link']);
    expect(notice).toBe(
      setAside
        ? `${IN_A_LAW} ${setAside} set aside. The lookup matches divisions, Roman-numbered titles and sections only.`
        : CODE_ONLY,
    );
  });

  it.each([
    ['18 U.S.C. App. 3 § 4', 'Pub. L. 96\u{2013}456, § 4', '18a/pl/96/456/s4', '§ 4'],
    ['/us/usc/t18a/pl/91/538/s1', 'Pub. L. 91\u{2013}538, § 1', '18a/pl/91/538/s1', '§ 1'],
  ])('is what a section of the title 18 appendix is looked up as: %s', async (...row) => {
    const [target, citation, unit, cites] = row;
    const { references, target: read } = await find(target);
    expect(read).toEqual({ kind: 'law', citation });
    expect(references.map(short)).toEqual([`${unit} source_credit -> ${cites}, link`]);
  });

  it.each([
    ['Pub. L. 119-155', 'Pub. L. 119\u{2013}155 is left out of this release point, so its'],
    ['Pub. L. 119-155, § 2', 'Pub. L. 119\u{2013}155 is left out of this release point, so its'],
    ['Pub. L. 119-163', 'Pub. L. 119\u{2013}163 is later than this release point, so its'],
    ['Pub. L. 120-1, § 1', 'Pub. L. 120\u{2013}1 is later than this release point, so its'],
  ])('%s is not in this edition, and the notice says why', async (target, why) => {
    const { notice, references } = await find(target);
    expect(references).toEqual([]);
    expect(notice).toBe(
      `${target.includes('§') ? IN_A_LAW : CODE_ONLY} OLRC classification tables cover laws through Pub. L. 119–162. ${why} changes are not in the indexed text.`,
    );
  });

  it.each(['Pub. L. 119-162', 'Pub. L. 118-163', 'Pub. L. 90-1', 'June 7, 1934, ch. 404'])(
    '%s left nothing in the Code',
    async (target) => {
      const { notice, references } = await find(target);
      expect(references).toEqual([]);
      expect(notice).toBe(
        `${CODE_ONLY} Nothing in the Code names this law. A law that was not codified leaves no trace here.`,
      );
    },
  );

  it.each<[target: string, rest: Omit<Input, 'target'>, notice: string]>([
    [
      'Pub. L. 93-112, § 505',
      {},
      '1 place names this law, none of them its § 505. Drop the section to see them.',
    ],
    [
      'Pub. L. 117-228, § 99',
      {},
      '5 places name this law, none of them its § 99. Drop the section to see them.',
    ],
    [
      'Pub. L. 117-228, § 99',
      { in: 'text' },
      '5 places name this law, none of them its § 99. Drop the section and in to see them.',
    ],
  ])('%s with %j is named without that section', async (target, rest, notice) => {
    const answer = await find(target, rest);
    expect(answer.references).toEqual([]);
    expect(answer.notice).toBe(`${IN_A_LAW} ${notice}`);
  });

  it.each([
    // The heading and the notes print these sections behind the link to the law, not inside it.
    ['July 1, 1944, ch. 373, § 1313', '42/s1...1j heading', '§ 1313'],
    ['Pub. L. 98-473, § 1802', '18a/~1/~1 note 2', '§§ 1802'],
    ['June 23, 1939, ch. 242, § 1', '21/s301 note 1', '§§ 1'],
  ])('and its section are found where the words name them: %s', async (target, place, part) => {
    const { notice, references } = await find(target);
    expect(notice).not.toContain('none of them');
    expect(references.map(short)).toEqual([expect.stringContaining(place)]);
    expect(references[0]?.cites).toContain(part);
  });

  it('is cited by the first part a note names, though its first mention has none', async () => {
    const { references } = await find('Pub. L. 113-295', { in: 'notes' });
    expect(references[1]?.snippet).toBe(
      'Amendment by Pub. L. 113\u{2013}295 effective Dec. 19, 2014, subject to a savings provision, see section 221(b) of Pub. L. 113\u{2013}295, set out as a note under section 1 of this title.',
    );
    expect(references[1]?.cites).toBe('section 221(b)');
  });
});

describe('the filters', () => {
  it.each<[place: NonNullable<Input['in']>, law: string[], section: string[]]>([
    ['text', [], ['11/s101', '11/s101', '11/s102', '12/s1']],
    ['notes', ['26/s1252', '26/s1252'], ['11/s102', '11/s103']],
    ['source_credit', ['26/s1245', '26/s1252'], []],
    ['heading', [], []],
  ])('keep to %s', async (place, law, section) => {
    const unitsOf = async (target: string) =>
      (await find(target, { in: place })).references.map(({ key }) => key.replace('/us/usc/t', ''));
    expect(await unitsOf('Pub. L. 113-295')).toEqual(law);
    expect(await unitsOf('11 U.S.C. § 105')).toEqual(section);
  });

  it('keep to the placeholders a law repealed', async () => {
    const { citingUnitCount, references } = await find('Pub. L. 87-456', { in: 'heading' });
    expect(citingUnitCount).toBe(3);
    expect(references.map(({ status }) => status)).toEqual(['repealed', 'repealed', 'repealed']);
  });

  it('leave placeholders out', async () => {
    expect(await rowsOf('Pub. L. 87-456', { current_only: true })).toEqual([
      '26/stD/ch38~2 note 1 -> title III, § 302(d), link',
    ]);
    const { citingUnitCount, references, totalCount } = await find('11 U.S.C. § 105', {
      current_only: true,
    });
    expect(references.map(({ key }) => key)).not.toContain('/us/usc/t11/s103');
    expect({ citingUnitCount, totalCount }).toEqual({ citingUnitCount: 3, totalCount: 5 });
  });

  it.each([
    ['Title 26', 4],
    ['26', 4],
    ['/us/usc/t26/stA', 4],
    ['26 U.S.C. ch. 1', 4],
    ['26 U.S.C. § 1245', 1],
    ['/us/usc/t26/s1252', 3],
    ['  ', 4],
  ])('keep to %j', async (within, total) => {
    const { notice, references, totalCount } = await find('Pub. L. 113-295', { within });
    expect(references).toHaveLength(total);
    expect(totalCount).toBe(total);
    expect(notice).toBe(CODE_ONLY);
  });

  it('cover the whole section for a subdivision, and say so', async () => {
    const { notice, totalCount } = await find('Pub. L. 113-295', {
      within: '26 U.S.C. § 1252(a)(1)',
    });
    expect(totalCount).toBe(3);
    expect(notice).toBe(
      `${CODE_ONLY} within goes down to whole sections, so all of 26 U.S.C. § 1252 (Gain from disposition of farm land) was covered.`,
    );
  });

  it('cover both chapters that share a number, and name them', async () => {
    const both =
      'within names 2 units, all of them covered: /us/usc/t26/stD/ch38~1 (REPEALED); /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES).';
    const { notice, references } = await find('Pub. L. 87-456', { within: '26 U.S.C. ch. 38' });
    expect(references).toHaveLength(4);
    expect(notice).toBe(`${CODE_ONLY} ${both}`);
    expect(await rowsOf('Pub. L. 87-456', { within: '/us/usc/t26/stD/ch38~1' })).toHaveLength(3);
    expect((await find('Pub. L. 113-295', { within: '26 U.S.C. ch. 38' })).notice).toBe(
      `${CODE_ONLY} ${both} 4 references without within. Omit it to see them.`,
    );
  });

  it.each<[target: string, rest: Omit<Input, 'target'>, notice: string]>([
    ['11 U.S.C. § 105', { in: 'heading' }, '6 references without in. Omit it to see them.'],
    ['26 U.S.C. § 1245', { in: 'notes' }, '1 reference without in. Omit it to see it.'],
    [
      '50 U.S.C. § 3024',
      { current_only: true },
      '1 reference without current_only. Omit it to see it.',
    ],
    [
      'Pub. L. 113-295',
      { in: 'heading', within: '42' },
      '4 references without in and within. Omit those to see them.',
    ],
    [
      'Pub. L. 87-456',
      { in: 'heading', within: '42', current_only: true },
      '4 references without in and within and current_only. Omit those to see them.',
    ],
    ['Pub. L. 93-112, § 504', { in: 'notes' }, '1 reference without in. Omit it to see it.'],
  ])('say what %s has without them: %j', async (target, rest, notice) => {
    const answer = await find(target, rest);
    expect(answer.references).toEqual([]);
    expect(answer.totalCount).toBe(0);
    expect(answer.citingUnitCount).toBe(0);
    const covers = target.startsWith('Pub. L.') ? CODE_ONLY : ALWAYS;
    expect(answer.notice).toBe(`${target.includes('112, §') ? IN_A_LAW : covers} ${notice}`);
  });

  it('say nothing when there is nothing without them either', async () => {
    const { notice } = await find('42 U.S.C. § 1983', { in: 'text', current_only: true });
    expect(notice).toBe(ALWAYS);
  });
});

describe('a target that has no references', () => {
  const RECOVERY =
    'Give a section such as 47 U.S.C. § 230, a law such as Pub. L. 117-228, or a section of a law, by the full name of the act or by its law: "Clean Air Act § 111", "Pub. L. 93-112, § 504". To find the name or the law of an act, call uscode_search_sections with in: "names".';

  it.each([
    ['hello', '"hello" was not read as a section or a law.'],
    ['   ', '"   " was not read as a section or a law.'],
    [
      '§ 1983',
      '"§ 1983" was not read as a section or a law. Add the title number, for example 42 U.S.C. § 1983.',
    ],
    [
      '117-228',
      '"117-228" was not read as a section or a law. For a public law, write Pub. L. 117\u{2013}228 and call uscode_find_references. For a section, add the title number.',
    ],
    [
      '40 C.F.R. § 1',
      '"40 C.F.R. § 1" was not read as a section or a law. That is a regulation or Federal Register citation. This server covers the United States Code only.',
    ],
    ['42 U.S.C. §§ 1981, 1983', 'target names more than one section. Ask for one at a time.'],
    ['42 U.S.C. §§ 1981 to 1983', 'target names more than one section. Ask for one at a time.'],
    [
      '5 U.S.C. § 552(b)(6), (7)(C)',
      'target names more than one subdivision. Ask for one at a time.',
    ],
    [
      '5 U.S.C. § 552(b)(1) to (9)',
      'target names more than one subdivision. Ask for one at a time.',
    ],
    ['UCMJ arts. 83, 129a', 'target names more than one provision. Ask for one at a time.'],
    ['UCMJ art. 83(1) and (2)', 'target names more than one subdivision. Ask for one at a time.'],
    [
      '42 U.S.C. § 1983 and 28 U.S.C. § 1343',
      'target names more than one provision. Ask for one at a time.',
    ],
    [
      'UCMJ art. 900',
      '"UCMJ art. 900" was not read as a section or a law. No heading in 10 U.S.C. ch. 47 prints article 900. Nearest: art. 129a (10 U.S.C. § 929a).',
    ],
  ])('is not read: %j', async (target, message) => {
    const { code, data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(message);
    expect(code).toBe(JsonRpcErrorCode.ValidationError);
    expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint: RECOVERY } });
    expect(data.retryable).toBeUndefined();
  });

  it.each([
    ['Title 42', 'Title 42 (THE PUBLIC HEALTH AND WELFARE)'],
    ['42 U.S.C. ch. 21', '42 U.S.C. ch. 21 (CIVIL RIGHTS)'],
    ['/us/usc/t42/ch21/schI', '/us/usc/t42/ch21/schI (GENERALLY)'],
    ['Fed. R. Evid. 702', 'Fed. R. Evid. 702 (Testimony by Expert Witnesses)'],
    [
      'Reorganization Plan No. 4 of 1953',
      'Reorganization Plan No. 4 of 1953 (5 U.S.C. App.) (REORGANIZATION PLAN NO. 4 OF 1953)',
    ],
  ])('is no section: %s', async (target, name) => {
    const { code, data, message } = await fail(findReferencesTool, { target });
    expect(message).toBe(`${name} is not a section, and OLRC links citations of sections only.`);
    expect(code).toBe(JsonRpcErrorCode.ValidationError);
    expect(data).toMatchObject({
      reason: 'target_not_citable',
      recovery: {
        hint: 'For a title or chapter, call uscode_browse_titles on it and ask for one of its sections. Court rules and plans have no list of references; search for their wording with uscode_search_sections, for example "rule 12" "Civil Procedure".',
      },
    });
    expect(data.retryable).toBeUndefined();
  });

  it.each([
    ['UCMJ art. 83', '10 U.S.C. § 883', '/us/usc/t10/s883', true],
    ['Article 83(1), UCMJ', '10 U.S.C. § 883(1)', '/us/usc/t10/s883/1', true],
    // Not marked, so it is looked up as given.
    ['UCMJ art. 83(9)', '10 U.S.C. § 883(9)', undefined, true],
    // Listed as a placeholder of its own, and never as one for several numbers.
    ['UCMJ art. 129a', '10 U.S.C. § 929a', '/us/usc/t10/s929a', false],
  ])(
    'is the section whose heading prints an article: %s',
    async (target, citation, key, exists) => {
      const { target: read } = await find(target);
      expect(read).toMatchObject({ kind: 'section', citation, exists });
      expect(read.key).toBe(key);
    },
  );

  it('names what an article only introduces', async () => {
    const { notice, target } = await find('Article 83, UCMJ, 10 U.S.C. § 883');
    expect(target.citation).toBe('10 U.S.C. § 883');
    expect(notice).toContain(
      '"Article 83, UCMJ" was set aside: only 10 U.S.C. § 883 is looked up.',
    );
  });

  it.each([
    [
      'See section 7 of title 1',
      'section',
      '1 U.S.C. § 7',
      '"See" was set aside: only 1 U.S.C. § 7 is looked up.',
    ],
    [
      'See Title 1 section 7',
      'section',
      '1 U.S.C. § 7',
      '"See" was set aside: only 1 U.S.C. § 7 is looked up.',
    ],
    [
      'See UCMJ art. 83',
      'section',
      '10 U.S.C. § 883',
      '"See" was set aside: only 10 U.S.C. § 883 is looked up.',
    ],
    [
      'See 18 U.S.C. App. 3 § 4',
      'law',
      'Pub. L. 96\u{2013}456, § 4',
      '"See" was set aside: only Pub. L. 96\u{2013}456, § 4 is looked up.',
    ],
    [
      'See Pub. L. 117-228',
      'law',
      'Pub. L. 117\u{2013}228',
      '"See" was set aside: only Pub. L. 117\u{2013}228 is looked up.',
    ],
    [
      'See Pub. L. 93-112, § 504',
      'law',
      'Pub. L. 93\u{2013}112, § 504',
      '"See" was set aside: only Pub. L. 93\u{2013}112, § 504 is looked up.',
    ],
    [
      'See R.S. § 1979',
      'law',
      'R.S. § 1979',
      '"See" was set aside: only R.S. § 1979 is looked up.',
    ],
    [
      'See Respect for Marriage Act § 5',
      'law',
      'Pub. L. 117\u{2013}228, § 5',
      '"See" was set aside: only Pub. L. 117\u{2013}228, § 5 is looked up.',
    ],
    [
      'see also Pub. L. 117-228',
      'law',
      'Pub. L. 117\u{2013}228',
      '"see also" was set aside: only Pub. L. 117\u{2013}228 is looked up.',
    ],
    [
      'See Respect for Marriage Act, Pub. L. 117-228, § 5',
      'law',
      'Pub. L. 117\u{2013}228, § 5',
      '"See" and "Respect for Marriage Act" were set aside: only Pub. L. 117\u{2013}228, § 5 is looked up.',
    ],
  ])('sets aside a leading signal in %s', async (target, kind, citation, expectedNotice) => {
    const { data, text } = await call(findReferencesTool, { target });
    expect(data.target).toMatchObject({ kind, citation });
    expect(data.notice).toContain(expectedNotice);
    expect(text).toContain(expectedNotice);
  });

  it.each([
    ['/us/usc/t42/s1...1j', '42 U.S.C. §§ 1 to 1j', '42 U.S.C. § 1'],
    ['/us/usc/t2/s3 /us/usc/t2/s4', '2 U.S.C. §§ 3, 4', '2 U.S.C. § 3'],
  ])('is a placeholder for several numbers: %s', async (target, name, first) => {
    const { code, data, message } = await fail(findReferencesTool, { target });
    expect(message).toBe(`${name} is a placeholder for several section numbers.`);
    expect(code).toBe(JsonRpcErrorCode.ValidationError);
    expect(data).toMatchObject({
      reason: 'target_not_citable',
      recovery: { hint: `Ask for one of its numbers alone, for example ${first}.` },
    });
    // The number it proposes is one that works.
    expect((await find(first)).target).toMatchObject({ citation: first, key: target });
  });

  it('is empty', async () => {
    const { code } = await fail(findReferencesTool, { target: '' });
    expect(code).toBe(JsonRpcErrorCode.InvalidParams);
  });
});

describe('a within that names no one part of the Code', () => {
  it.each([
    ['nowhere', 'within "nowhere" names no single part of the Code.'],
    [
      '53',
      'within "53" names no single part of the Code. Title 53 is reserved and has no sections.',
    ],
    [
      '99',
      'within "99" names no single part of the Code. The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
    [
      '11 U.S.C. § 101(1) and (2)',
      'within "11 U.S.C. § 101(1) and (2)" names no single part of the Code.',
    ],
    [
      '11 U.S.C. § 101 and Title 42',
      'within "11 U.S.C. § 101 and Title 42" names no single part of the Code.',
    ],
    ['11 U.S.C. §§ 101, 102', 'within "11 U.S.C. §§ 101, 102" names no single part of the Code.'],
    [
      '11 U.S.C. §§ 101 to 103',
      'within "11 U.S.C. §§ 101 to 103" names no single part of the Code.',
    ],
    // A range with one section in it is still a range.
    [
      '48 U.S.C. §§ 2198 to 2200',
      'within "48 U.S.C. §§ 2198 to 2200" names no single part of the Code.',
    ],
  ])('is refused: %j', async (within, message) => {
    const {
      code,
      data,
      message: said,
    } = await fail(findReferencesTool, { target: '15 U.S.C. § 657a', within });
    expect(said).toBe(message);
    expect(code).toBe(JsonRpcErrorCode.NotFound);
    expect(data).toMatchObject({
      reason: 'within_not_found',
      recovery: {
        hint: 'Call uscode_browse_titles with no unit to list titles, then pass a key it returns as within. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy.',
      },
    });
    expect(data.retryable).toBeUndefined();
  });
});
