/**
 * @fileoverview Tests for `uscode_get_section`: what one call returns for a citation, out of titles
 * cut from the Code. Sizes and batches have files of their own.
 * @module tests/tools/get-section.tool.test
 */

import { z } from '@cyanheads/mcp-ts-core';
import { describe, expect, it } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { note, writeSection } from '../helpers/written-sections.js';

/** What the cut titles do not hold: a footnote inside a note, and labels printed without markup. */
const WRITTEN = [
  writeSection({
    title: '11',
    number: '1',
    words:
      'Text<ref class="footnoteRef" idref="f1">1</ref><note type="footnote" id="f1"><num>1</num> On the text.</note>.',
    notes: [
      note('amendments', 'Plain.'),
      note(
        'effectiveDate',
        'Words<ref class="footnoteRef" idref="f2">1</ref><note type="footnote" id="f2"><num>1</num> On the note.</note>.',
      ),
    ],
  }),
  writeSection({
    title: '11',
    number: '2',
    parts: { a: 'The court may (i) dismiss the case; or (ii) convert it.', b: 'Other.' },
  }),
  writeSection({
    title: '11',
    number: '3',
    chapeau: '<chapeau>(1) set policy and (2) agencies shall—</chapeau>',
    parts: { A: 'Report.', B: 'Review.' },
  }),
  writeSection({
    title: '11',
    number: '4',
    status: 'repealed',
    notes: [
      note(
        'removalDescription',
        'See, generally, sections 2(a) to (b) and 3 of this title. Loans under section 7 of this title.',
      ),
      note(
        'codification',
        'See, now, section 1 et seq. of this title. See Codification note set out under section 8 of this title.',
      ),
      note('amendments', 'See section 9 of this title.'),
    ],
  }),
].join('');

serveIndex(() => [...packFixtures(), ...packTitles([{ number: '11', content: WRITTEN }])]);

type Input = z.input<(typeof getSectionTool)['input']>;
type Result = Data<typeof getSectionTool>['results'][number];
type Unit = Result['units'][number];

const RELEASE_LINE =
  'Source: Office of the Law Revision Counsel, U.S. House of Representatives, release point 119-162not155, current through Public Law 119-162, except for Public Law 119-155.';

async function resultOf(citation: string, rest: Omit<Input, 'citations'> = {}): Promise<Result> {
  const { data } = await call(getSectionTool, { citations: [citation], ...rest });
  expect(data.deferred).toEqual([]);
  expect(data.results).toHaveLength(1);
  return data.results[0] as Result;
}

/** The one provision that a citation leads to. */
async function unitOf(citation: string, rest: Omit<Input, 'citations'> = {}): Promise<Unit> {
  const { units } = await resultOf(citation, rest);
  expect(units).toHaveLength(1);
  return units[0] as Unit;
}

/** Address of what an answer is about: the subdivision, or the whole provision. */
const addressOf = ({ key, subdivision }: Unit): string => subdivision?.key ?? key;

describe('a section', () => {
  it('comes with its text, place, standing, and source credit', async () => {
    const { data, text } = await call(getSectionTool, { citations: ['42 U.S.C. § 1983'] });
    expect(data).toEqual({
      release: {
        publisher: 'Office of the Law Revision Counsel, U.S. House of Representatives',
        releasePoint: '119-162not155',
        currentThrough: 'Public Law 119-162, except for Public Law 119-155',
      },
      results: [
        {
          input: '42 U.S.C. § 1983',
          outcome: 'found',
          units: [
            {
              key: '/us/usc/t42/s1983',
              kind: 'section',
              citation: '42 U.S.C. § 1983',
              heading: 'Civil action for deprivation of rights',
              status: 'current',
              sourceUrl: 'https://uscode.house.gov/us/usc/t42/s1983/',
              title: { number: '42', name: 'THE PUBLIC HEALTH AND WELFARE', positiveLaw: false },
              location: [
                { key: '/us/usc/t42', label: 'Title 42', heading: 'THE PUBLIC HEALTH AND WELFARE' },
                { key: '/us/usc/t42/ch21', label: 'CHAPTER 21', heading: 'CIVIL RIGHTS' },
                { key: '/us/usc/t42/ch21/schI', label: 'SUBCHAPTER I', heading: 'GENERALLY' },
              ],
              matchedBy: 'number',
              characters: 887,
              text: 'Every person who, under color of any statute, ordinance, regulation, custom, or usage, of any State or Territory or the District of Columbia, subjects, or causes to be subjected, any citizen of the United States or other person within the jurisdiction thereof to the deprivation of any rights, privileges, or immunities secured by the Constitution and laws, shall be liable to the party injured in an action at law, suit in equity, or other proper proceeding for redress, except that in any action brought against a judicial officer for an act or omission taken in such officer’s judicial capacity, injunctive relief shall not be granted unless a declaratory decree was violated or declaratory relief was unavailable. For the purposes of this section, any Act of Congress applicable exclusively to the District of Columbia shall be considered to be a statute of the District of Columbia.',
              sourceCredit:
                '(R.S. § 1979; Pub. L. 96\u{2013}170, § 1, Dec. 29, 1979, 93 Stat. 1284; Pub. L. 104\u{2013}317, title III, § 309(c), Oct. 19, 1996, 110 Stat. 3853.)',
              sourceCreditLaws: [
                { law: 'R.S.', provision: '§ 1979', statutesAtLarge: [] },
                {
                  law: 'Pub. L. 96\u{2013}170',
                  provision: '§ 1',
                  date: '1979-12-29',
                  statutesAtLarge: ['93 Stat. 1284'],
                  statutesAtLargeUrl: 'https://www.govinfo.gov/link/statute/93/1284',
                },
                {
                  law: 'Pub. L. 104\u{2013}317',
                  provision: 'title III, § 309(c)',
                  date: '1996-10-19',
                  url: 'https://www.govinfo.gov/link/plaw/104/public/317?link-type=html',
                  statutesAtLarge: ['110 Stat. 3853'],
                  statutesAtLargeUrl: 'https://www.govinfo.gov/link/statute/110/3853',
                },
              ],
              noteCount: 0,
              notes: [],
            },
          ],
        },
      ],
      deferred: [],
    });
    expect(text.trimEnd().split('\n').at(-1)).toBe(RELEASE_LINE);
  });

  it.each([
    ['42 U. S. C. 1983', '/us/usc/t42/s1983', 'number'],
    ['section 1983 of title 42, United States Code', '/us/usc/t42/s1983', 'number'],
    ['https://uscode.house.gov/us/usc/t42/s1983/', '/us/usc/t42/s1983', 'key'],
    ['https://www.law.cornell.edu/uscode/text/42/1983', '/us/usc/t42/s1983', 'number'],
    ['/us/usc/t28/s1932~2', '/us/usc/t28/s1932~2', 'key'],
    ['28 U.S.C. § 1932(1)', '/us/usc/t28/s1932~2/1', 'number'],
    ['26 USC § 4671(A)', '/us/usc/t26/s4671/a', 'number'],
    ['2 U.S.C. § 4', '/us/usc/t2/s3 /us/usc/t2/s4', 'listed_placeholder'],
    ['/us/usc/t2/s3 /us/usc/t2/s4', '/us/usc/t2/s3 /us/usc/t2/s4', 'key'],
    ['42 U.S.C. § 1a', '/us/usc/t42/s1...1j', 'range_placeholder'],
    ['Fed. R. Evid. 702(b)', '/us/usc/t28a/courtRules/Evid/rule702/b', 'number'],
    ['18 U.S.C. App. 3 § 4', '/us/usc/t18a/pl/96/456/s4', 'number'],
    ['Reorganization Plan No. 4 of 1953', '/us/usc/t5a/reorgPlan/1953/4', 'number'],
  ])('is found as %s', async (citation, address, matchedBy) => {
    const { guidance, input, outcome, units } = await resultOf(citation);
    expect({ input, outcome, guidance }).toEqual({ input: citation, outcome: 'found' });
    expect(units.map(addressOf)).toEqual([address]);
    expect(units[0]?.matchedBy).toBe(matchedBy);
  });
});

describe('an outcome that is not simply found', () => {
  it.each<[citation: string, outcome: Result['outcome'], addresses: string[], guidance: string]>([
    [
      '28 U.S.C. § 1932',
      'ambiguous',
      ['/us/usc/t28/s1932~1', '/us/usc/t28/s1932~2'],
      '28 U.S.C. § 1932 names 2 provisions. Use the key of the one you want: /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation); /us/usc/t28/s1932~2 (Revocation of earned release credit).',
    ],
    [
      '8 U.S.C. § 1182(t)',
      'ambiguous',
      ['/us/usc/t8/s1182/t~1', '/us/usc/t8/s1182/t~2'],
      '2 provisions are labelled (t) in 8 U.S.C. § 1182. Use the key to select one.',
    ],
    [
      '18 U.S.C. § 1001(z)',
      'subdivision_not_found',
      ['/us/usc/t18/s1001'],
      '18 U.S.C. § 1001 has no (z). 18 U.S.C. § 1001 contains (a)…(c).',
    ],
    [
      '18 U.S.C. § 1001(c)(2)(Z)',
      'subdivision_not_found',
      ['/us/usc/t18/s1001/c/2'],
      '(c)(2) has no labelled parts and does not print (Z).',
    ],
    [
      '50 U.S.C. § 403-1(i)(1)',
      'subdivision_not_found',
      ['/us/usc/t50/s403\u{2013}1'],
      "50 U.S.C. § 403\u{2013}1 is a transferred placeholder with no text. It points to 50 U.S.C. § 3024. Labels can change on transfer; read that section's amendments note.",
    ],
    [
      '8 U.S.C. § 1101',
      'not_found',
      [],
      'No § 1101 in title 8. Nearest: §§ 1182, 1551. 3 references inside the Code still cite it; call uscode_find_references with this citation.',
    ],
    [
      '37 U.S.C. § 310',
      'not_found',
      [],
      'No § 310 in title 37. Nearest: § 1004. Revision notes under 37 U.S.C. § 1004 list the old § 310.',
    ],
    [
      '42 U.S.C. § 1981-99',
      'not_found',
      [],
      'No § 1981\u{2013}99 in title 42. Nearest: §§ 1 to 1j, 1395w\u{2013}4, 1983. If you meant a range, write 42 U.S.C. §§ 1981 to 1999.',
    ],
    ['53 U.S.C. § 1', 'not_found', [], 'Title 53 is reserved and has no sections.'],
    [
      '77 U.S.C. § 1',
      'not_found',
      [],
      'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
    [
      '50 U.S.C. App. § 5',
      'not_found',
      [],
      'The title 50 appendix was eliminated and its sections moved into title 50. Call uscode_search_sections with in: "notes", query: "\\"section 5 of the former Appendix\\"".',
    ],
    [
      '5 U.S.C. App. 3 § 6',
      'not_found',
      [],
      'The acts of the title 5 appendix were re-enacted in title 5. Call uscode_search_sections with in: "names" and the act\'s name.',
    ],
    [
      '18 U.S.C. App. 9',
      'not_found',
      [],
      'That appendix item cannot be addressed by number. Call uscode_browse_titles with unit /us/usc/t18a.',
    ],
    [
      '5 U.S.C. § 552(b)(6), (ii)',
      'unparsed',
      [],
      '"(ii)" after 5 U.S.C. § 552(b)(6) could not be read. Send each provision as its own citation.',
    ],
    [
      '40 C.F.R. § 122.26',
      'unparsed',
      [],
      'That is a regulation or Federal Register citation. This server covers the United States Code only.',
    ],
    ['§ 1983', 'unparsed', [], 'Add the title number, for example 42 U.S.C. § 1983.'],
    [
      'Pub. L. 93-112, § 504',
      'unparsed',
      [],
      'That cites a section of an act. Call uscode_find_references with "Pub. L. 93-112, § 504" to find where it is codified.',
    ],
    [
      'R.S. § 1979',
      'unparsed',
      [],
      'That cites a section of an act. Call uscode_find_references with "R.S. § 1979" to find where it is codified.',
    ],
    [
      'Respect for Marriage Act',
      'unparsed',
      [],
      'Not read as a citation. For a section of an act, call uscode_find_references with the full name of the act and the section, for example "Clean Air Act § 111". To find a law by name, call uscode_search_sections with in: "names"; to search by words, use in: "text".',
    ],
  ])('is explained for %s', async (citation, outcome, addresses, guidance) => {
    const result = await resultOf(citation);
    expect(result).toMatchObject({ input: citation, outcome, guidance });
    expect(result.units.map(addressOf)).toEqual(addresses);
  });

  it.each([
    [
      '18 U.S.C. § 1001 note',
      'The citation points to a note, and 18 U.S.C. § 1001 has none. To search the notes of the whole Code, call uscode_search_sections with in: "notes".',
    ],
    [
      '11 U.S.C. § 1 note',
      'The citation points to a note under this section. Pass notes with a topic or number to read one; detail: "auto" lists them.',
    ],
    [
      '42 U.S.C. § 1983 et seq.',
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.',
    ],
    [
      '42 U.S.C. § 1983 (2018 & Supp. IV 2022)',
      '(2018 & Supp. IV 2022) was set aside. The text is current through the release point.',
    ],
    ['Title 42', 'Call uscode_browse_titles with unit /us/usc/t42 to list what it holds.'],
  ])('is found with a remark for %s', async (citation, guidance) => {
    expect(await resultOf(citation)).toMatchObject({ outcome: 'found', guidance });
  });

  it('is the provision around a label that OLRC prints without marking it', async () => {
    const { guidance, outcome, units } = await resultOf('11 U.S.C. § 2(a)(ii)');
    expect(outcome).toBe('enclosing_provision');
    expect(guidance).toBe(
      'OLRC does not mark (ii) separately. The text of (a) is returned; (ii) is printed inside it.',
    );
    expect(units.map(addressOf)).toEqual(['/us/usc/t11/s2/a']);
    expect(units[0]?.text).toBe('(a) The court may (i) dismiss the case; or (ii) convert it.');
  });

  it('names the marked part but returns the text around its printed parent', async () => {
    const { guidance, outcome, units } = await resultOf('11 USC 3(2)(B)');
    expect(outcome).toBe('enclosing_provision');
    expect(units[0]?.text).toBe('(1) set policy and (2) agencies shall—\n(A) Report.\n(B) Review.');
    expect(guidance).toContain('OLRC marks (B) as /us/usc/t11/s3/B.');
    expect((await unitOf('/us/usc/t11/s3/B')).text).toBe('(B) Review.');
  });

  it('answers a missing subdivision with the outline of the closest level, or with its text when it has no parts', async () => {
    const parts = await unitOf('18 U.S.C. § 1001(c)(9)');
    expect(parts.subdivision).toEqual({ key: '/us/usc/t18/s1001/c', label: '(c)' });
    expect(parts).not.toHaveProperty('text');
    expect(parts.outline).toEqual([
      { key: '/us/usc/t18/s1001/c/1', label: '(c)(1)', characters: 317 },
      { key: '/us/usc/t18/s1001/c/2', label: '(c)(2)', characters: 195 },
    ]);
    const leaf = await unitOf('18 U.S.C. § 1001(c)(2)(Z)');
    expect(leaf).not.toHaveProperty('outline');
    expect(leaf.text).toBe(
      '(2) any investigation or review, conducted pursuant to the authority of any committee, subcommittee, commission or office of the Congress, consistent with applicable rules of the House or Senate.',
    );
  });
});

describe('a call that guidance hands over', () => {
  it('lists what follows a section cited with et seq.', async () => {
    const { data } = await call(browseTitlesTool, { unit: '/us/usc/t42/ch21/schI' });
    expect(data.children.map(({ key }) => key)).toEqual(['/us/usc/t42/s1983']);
  });

  it('finds the new section of an old number in its revision note', async () => {
    const { data } = await call(searchSectionsTool, {
      in: 'notes',
      query: '"37:310"',
      note_topics: ['historicalAndRevision'],
    });
    expect(data.hits.map(({ key }) => key)).toEqual(['/us/usc/t37/s1004']);
  });

  it('finds what still cites a number that is gone, as many as were announced', async () => {
    const { data } = await call(findReferencesTool, { target: '8 U.S.C. § 1101' });
    expect(data.totalCount).toBe(3);
  });

  it('finds where a section of an act is codified', async () => {
    const { data } = await call(findReferencesTool, { target: 'Pub. L. 93-112, § 504' });
    expect(data.references.map(({ key }) => key)).toEqual(['/us/usc/t29/s794']);
  });

  it('reads one of two provisions by its key', async () => {
    expect((await unitOf('/us/usc/t8/s1182/t~2')).subdivision).toEqual({
      key: '/us/usc/t8/s1182/t~2',
      label: '(t)',
      heading: 'Foreign residence requirement',
    });
  });
});

describe('a repeated number', () => {
  it('returns every section that has it, each with its own page and words', async () => {
    const { units } = await resultOf('28 U.S.C. § 1932');
    expect(
      units.map(({ citation, heading, key, sourceUrl }) => [citation, heading, key, sourceUrl]),
    ).toEqual([
      [
        '28 U.S.C. § 1932',
        'Judicial Panel on Multidistrict Litigation',
        '/us/usc/t28/s1932~1',
        'https://uscode.house.gov/us/usc/t28/s1932/',
      ],
      [
        '28 U.S.C. § 1932',
        'Revocation of earned release credit',
        '/us/usc/t28/s1932~2',
        'https://uscode.house.gov/us/usc/t28/s1932-1/',
      ],
    ]);
    expect(units[0]?.text).toBe(
      'The Judicial Conference of the United States shall prescribe from time to time the fees and costs to be charged and collected by the Judicial Panel on Multidistrict Litigation.',
    );
    expect(units[1]?.text).toMatch(/^In any civil action brought by an adult convicted of a crime/);
  });

  it('returns every subsection that has it, whole', async () => {
    const { units } = await resultOf('8 U.S.C. § 1182(t)');
    expect(units.map(({ characters, subdivision }) => [subdivision?.heading, characters])).toEqual([
      ['Nonimmigrant professionals; labor attestations', 1590],
      ['Foreign residence requirement', 1001],
    ]);
    expect(units.map(({ text }) => text?.split('\n')[0])).toEqual([
      '(t) [^11] Nonimmigrant professionals; labor attestations',
      '(t) [^12] Foreign residence requirement',
    ]);
  });
});

describe('the words around a subdivision', () => {
  it('are those of each level above it, outermost first, with its parts left out', async () => {
    const { context, text } = await unitOf('8 U.S.C. § 1182(t)(1)(A)(i)(II)');
    expect(context).toEqual([
      { label: '(t)', text: '(t) [^11] Nonimmigrant professionals; labor attestations\n…' },
      {
        label: '(t)(1)',
        text: '(1) No alien may be admitted or provided status as a nonimmigrant under section 1101(a)(15)(H)(i)(b1) of this title or section 1101(a)(15)(E)(iii) of this title in an occupational classification unless the employer has filed with the Secretary of Labor an attestation stating the following:\n…',
      },
      { label: '(t)(1)(A)', text: '(A) The employer\u{2014}\n…' },
      {
        label: '(t)(1)(A)(i)',
        text: '(i) is offering and will offer during the period of authorized employment to aliens admitted or provided status under section 1101(a)(15)(H)(i)(b1) of this title or section 1101(a)(15)(E)(iii) of this title wages that are at least\u{2014}\n…\nwhichever is greater, based on the best information available as of the time of filing the attestation; and',
      },
    ]);
    expect(text).toBe(
      '(II) the prevailing wage level for the occupational classification in the area of employment,',
    );
  });

  it('begin with those of the section itself', async () => {
    const { context } = await unitOf('28 U.S.C. § 1932(2)');
    expect(context).toEqual([
      {
        label: '§ 1932',
        text: 'In any civil action brought by an adult convicted of a crime and confined in a Federal correctional facility, the court may order the revocation of such earned good time credit under section 3624(b) of title 18, United States Code, that has not yet vested, if, on its own motion or the motion of any party, the court finds that\u{2014}\n…',
      },
    ]);
  });

  it('are absent for a whole section', async () => {
    expect(await unitOf('18 U.S.C. § 1001')).not.toHaveProperty('context');
  });
});

describe('footnotes', () => {
  it('come with the section they belong to', async () => {
    expect((await unitOf('48 U.S.C. § 2199')).footnotes).toEqual([
      { marker: '1', text: 'See References in Text note below.' },
      { marker: '1b', text: 'So in original.' },
    ]);
  });

  it('come with a heading or number they are attached to', async () => {
    expect((await unitOf('/us/usc/t28/s1932~1')).footnotes).toEqual([
      { marker: '1', text: 'Another section 1932 is set out after this section.' },
    ]);
  });

  it('of a note name the note, and come only when it is read', async () => {
    const onText = { marker: '1', text: 'On the text.' };
    expect((await unitOf('11 U.S.C. § 1')).footnotes).toEqual([onText]);
    expect((await unitOf('11 U.S.C. § 1', { notes: ['1'] })).footnotes).toEqual([onText]);
    const read = await unitOf('11 U.S.C. § 1', { notes: ['2'] });
    expect(read.footnotes).toEqual([onText, { marker: '1', note: 2, text: 'On the note.' }]);
    // Without the text, only the note still has a footnote to show.
    const outlined = await unitOf('11 U.S.C. § 1', { detail: 'outline', notes: ['all'] });
    expect(outlined.footnotes).toEqual([{ marker: '1', note: 2, text: 'On the note.' }]);
  });

  it('are those called in the words returned, when a subdivision is read', async () => {
    expect((await unitOf('48 U.S.C. § 2199(b)(2)(B)')).footnotes).toEqual([
      { marker: '1b', text: 'So in original.' },
    ]);
    expect(await unitOf('48 U.S.C. § 2199(b)(2)(C)')).not.toHaveProperty('footnotes');
    // Called in the words of subsection (t), which are part of the answer.
    expect((await unitOf('8 U.S.C. § 1182(t)(1)(A)(ii)')).footnotes).toEqual([
      { marker: '11', text: 'So in original. Two subsecs. (t) have been enacted.' },
    ]);
  });
});

describe('notes', () => {
  const LISTED = [
    {
      number: 1,
      topic: 'amendments',
      group: 'editorialNotes',
      heading: 'Amendments',
      characters: 453,
    },
    {
      number: 2,
      topic: 'separability',
      group: 'statutoryNotes',
      heading: 'Severability',
      characters: 523,
    },
    {
      number: 3,
      topic: 'miscellaneous',
      group: 'statutoryNotes',
      heading: 'No Impact on Religious Liberty and Conscience',
      characters: 1232,
    },
  ];

  it('are listed with their length, and not read unasked', async () => {
    const { notes, ...unit } = await unitOf('1 U.S.C. § 7');
    expect(notes).toEqual(LISTED);
    expect(unit).not.toHaveProperty('unmatchedNotes');
  });

  it.each<[selectors: string[], numbers: number[], unmatched?: string[]]>([
    [['amendments'], [1]],
    [['SEPARABILITY'], [2]],
    [['3'], [3]],
    [
      [' 2 ', 'amendments'],
      [1, 2],
    ],
    [['all'], [1, 2, 3]],
    [
      ['All', '1'],
      [1, 2, 3],
    ],
    [['codification', '3', '4'], [3], ['codification', '4']],
    [['all', 'effectiveDate'], [1, 2, 3], ['effectiveDate']],
    [['', '  '], []],
    [['0', '-1', '1.0', '01'], [], ['0', '-1', '1.0', '01']],
    [['1 ', '- 2', '_3', '3s'], [1], ['- 2', '_3', '3s']],
    [['a-l-l', 'alls', 'a l l'], [], ['a-l-l', 'alls', 'a l l']],
    [
      ['Amendment', 'SEPARABILITY'],
      [1, 2],
    ],
    [
      ['amendment', 'prior provision', '3', 'amendment*'],
      [1, 3],
      ['prior provision', 'amendment*'],
    ],
    // Two ways to write one topic, and a group that notes stand in.
    [['amendment', 'AMENDMENTS', 'statutoryNotes'], [1], ['statutoryNotes']],
  ])('are read when %j selects them', async (selectors, numbers, unmatched) => {
    const { notes = [], unmatchedNotes } = await unitOf('1 U.S.C. § 7', { notes: selectors });
    expect(notes.map(({ text: _, ...listed }) => listed)).toEqual(LISTED);
    expect(notes.filter((listed) => 'text' in listed).map(({ number }) => number)).toEqual(numbers);
    for (const { characters, text } of notes) {
      if (text !== undefined) expect(text).toHaveLength(characters);
    }
    expect(unmatchedNotes).toEqual(unmatched);
  });

  it.each([
    'effectiveDate',
    'EFFECTIVEDATE',
    'Effective Date',
    'effective_dates',
    ' effective-date ',
  ])('are read by a topic whatever way it is written: %s', async (topic) => {
    const { notes = [], unmatchedNotes } = await unitOf('11 U.S.C. § 1', { notes: [topic] });
    expect(notes.filter((listed) => 'text' in listed).map(({ number }) => number)).toEqual([2]);
    expect(unmatchedNotes).toBeUndefined();
  });

  it('have the words OLRC prints', async () => {
    const { notes = [] } = await unitOf('1 U.S.C. § 7', { notes: ['amendments'] });
    expect(notes[0]?.text).toBe(
      '2022\u{2014}Pub. L. 117\u{2013}228 amended section generally. Prior to amendment, text read as follows: “In determining the meaning of any Act of Congress, or of any ruling, regulation, or interpretation of the various administrative bureaus and agencies of the United States, the word ‘marriage’ means only a legal union between one man and one woman as husband and wife, and the word ‘spouse’ refers only to a person of the opposite sex who is a husband or a wife.”',
    );
  });

  it('are those of the section when a subdivision is read', async () => {
    const { notes = [] } = await unitOf('1 U.S.C. § 7(b)', { notes: ['1'] });
    expect(notes).toHaveLength(3);
    expect(notes[0]).toHaveProperty('text');
  });

  it('are matched in each provision for itself', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['1 U.S.C. § 7', '50 U.S.C. § 858', '42 U.S.C. § 1983'],
      notes: ['codification', 'amendments'],
    });
    expect(
      data.results.map(({ units: [unit] }) => [
        unit?.notes?.filter(({ text }) => text !== undefined).map(({ topic }) => topic),
        unit?.unmatchedNotes,
      ]),
    ).toEqual([
      [['amendments'], ['codification']],
      [['codification'], ['amendments']],
      [[], ['codification', 'amendments']],
    ]);
  });
});

describe('a source credit', () => {
  it('names acts before 1957 by date and chapter, and every page of the Statutes at Large', async () => {
    const { sourceCreditLaws } = await unitOf('15 U.S.C. § 78j');
    expect(sourceCreditLaws).toEqual([
      {
        law: 'June 6, 1934, ch. 404',
        provision: 'title I, § 10',
        date: '1934-06-06',
        statutesAtLarge: ['48 Stat. 891'],
        statutesAtLargeUrl: 'https://www.govinfo.gov/link/statute/48/891',
      },
      {
        law: 'Pub. L. 106\u{2013}554',
        provision: '§ 1(a)(5) [title II, § 206(g), title III, § 303(d)]',
        date: '2000-12-21',
        url: 'https://www.govinfo.gov/link/plaw/106/public/554?link-type=html',
        statutesAtLarge: [
          '114 Stat. 2763',
          '114 Stat. 2763A\u{2013}432',
          '114 Stat. 2763A\u{2013}454',
        ],
        statutesAtLargeUrl: 'https://www.govinfo.gov/link/statute/114/2763',
      },
      {
        law: 'Pub. L. 111\u{2013}203',
        provision: 'title VII, § 762(d)(3), title IX, §§ 929L(2), 984(a)',
        date: '2010-07-21',
        url: 'https://www.govinfo.gov/link/plaw/111/public/203?link-type=html',
        statutesAtLarge: ['124 Stat. 1761', '124 Stat. 1861', '124 Stat. 1932'],
        statutesAtLargeUrl: 'https://www.govinfo.gov/link/statute/124/1761',
      },
    ]);
  });

  it('gives laws that the list of references takes as target', async () => {
    const { sourceCreditLaws = [] } = await unitOf('15 U.S.C. § 78j');
    for (const { law = '' } of sourceCreditLaws) {
      const { data } = await call(findReferencesTool, { target: law, in: 'source_credit' });
      expect(data.references.map(({ key }) => key)).toContain('/us/usc/t15/s78j');
    }
  });

  it('is printed without a list of laws for a court rule', async () => {
    const rule = await unitOf('Fed. R. Civ. P. 1');
    expect(rule.sourceCredit).toBe(
      '(As amended Dec. 29, 1948, eff. Oct. 20, 1949; Feb. 28, 1966, eff. July 1, 1966; Apr. 22, 1993, eff. Dec. 1, 1993; Apr. 30, 2007, eff. Dec. 1, 2007; Apr. 29, 2015, eff. Dec. 1, 2015.)',
    );
    expect(rule).not.toHaveProperty('sourceCreditLaws');
  });
});

describe('a placeholder', () => {
  it.each(['auto', 'outline', 'text', 'full'] as const)(
    'keeps plain-text pointers under detail %s',
    async (detail) => {
      const { units, guidance, outcome } = await resultOf('11 USC 4(a)', { detail });
      expect(outcome).toBe('subdivision_not_found');
      expect(units[0]?.pointsTo).toEqual([
        { citation: '11 U.S.C. § 2(a)', key: '/us/usc/t11/s2', from: 'codification_note' },
        { citation: '11 U.S.C. § 2(b)', key: '/us/usc/t11/s2', from: 'codification_note' },
        { citation: '11 U.S.C. § 3', key: '/us/usc/t11/s3', from: 'codification_note' },
        { citation: '11 U.S.C. § 1', key: '/us/usc/t11/s1', from: 'codification_note' },
      ]);
      expect(guidance).toContain(
        'It points to 11 U.S.C. § 2(a), 11 U.S.C. § 2(b), 11 U.S.C. § 3, 11 U.S.C. § 1.',
      );
    },
  );

  it('has no text, says so in numbers, and points where OLRC does', async () => {
    const placeholder = await unitOf('2 U.S.C. § 3');
    expect(placeholder).toMatchObject({
      citation: '2 U.S.C. §§ 3, 4',
      heading: 'Omitted',
      status: 'omitted',
      characters: 0,
      pointsTo: [{ citation: '2 U.S.C. § 2a', key: '/us/usc/t2/s2a', from: 'codification_note' }],
    });
    for (const field of ['text', 'outline', 'sourceCredit']) {
      expect(placeholder).not.toHaveProperty(field);
    }
  });

  it('gives no key for a target that the Code does not have', async () => {
    expect((await unitOf('42 U.S.C. § 1a')).pointsTo).toEqual([
      { citation: '42 U.S.C. § 202', from: 'codification_note' },
      { citation: '42 U.S.C. § 203', from: 'codification_note' },
      { citation: '42 U.S.C. § 206', from: 'codification_note' },
      { citation: '42 U.S.C. § 207', from: 'codification_note' },
      { citation: '42 U.S.C. § 210', from: 'codification_note' },
    ]);
  });

  it('points where its heading says it was renumbered', async () => {
    expect(await unitOf('10 U.S.C. § 114a')).toMatchObject({
      status: 'renumbered',
      heading: 'Renumbered § 221',
      pointsTo: [{ citation: '10 U.S.C. § 221', from: 'heading' }],
    });
  });

  it('leads to the section that took its place', async () => {
    const { pointsTo = [] } = await unitOf('50 U.S.C. § 403-1');
    const [target] = pointsTo;
    expect(target).toEqual({
      citation: '50 U.S.C. § 3024',
      key: '/us/usc/t50/s3024',
      from: 'codification_note',
    });
    expect((await unitOf(target?.key ?? '')).status).toBe('current');
  });
});

describe('units that are no sections', () => {
  it('return a chapter with its notes and no text', async () => {
    const { guidance, units } = await resultOf('/us/usc/t26/stD/ch38~2', { notes: ['all'] });
    expect(guidance).toBe(
      'Call uscode_browse_titles with unit /us/usc/t26/stD/ch38~2 to list what it holds.',
    );
    expect(units).toEqual([
      {
        key: '/us/usc/t26/stD/ch38~2',
        kind: 'chapter',
        citation: '26 U.S.C. ch. 38',
        heading: 'ENVIRONMENTAL TAXES',
        status: 'current',
        title: { number: '26', name: 'INTERNAL REVENUE CODE', positiveLaw: false },
        location: [
          { key: '/us/usc/t26', label: 'Title 26', heading: 'INTERNAL REVENUE CODE' },
          { key: '/us/usc/t26/stD', label: 'Subtitle D', heading: 'Miscellaneous Excise Taxes' },
        ],
        matchedBy: 'key',
        characters: 0,
        noteCount: 1,
        notes: [
          {
            number: 1,
            topic: 'priorProvisions',
            group: 'editorialNotes',
            heading: 'Prior Provisions',
            characters: 240,
            text: expect.stringMatching(/^A prior chapter 38, /),
          },
        ],
      },
    ]);
  });

  it('return a title with an empty location', async () => {
    expect(await unitOf('Title 1')).toMatchObject({
      key: '/us/usc/t1',
      kind: 'title',
      title: { number: '1', name: 'GENERAL PROVISIONS', positiveLaw: true },
      location: [],
    });
  });

  it('return a court rule under its own citation, and never as positive law', async () => {
    expect(await unitOf('Fed. R. Evid. 702(b)')).toMatchObject({
      key: '/us/usc/t28a/courtRules/Evid/rule702',
      kind: 'courtRule',
      citation: 'Fed. R. Evid. 702',
      sourceUrl: 'https://uscode.house.gov/us/usc/t28a/courtRules/Evid/aVII/rule702/',
      title: { number: '28a', name: 'Title 28\u{2014}APPENDIX', positiveLaw: false },
      subdivision: { key: '/us/usc/t28a/courtRules/Evid/rule702/b', label: '(b)' },
      context: [{ label: 'Rule 702' }],
      text: '(b) the testimony is based on sufficient facts or data;',
    });
  });

  it('return a form that prints words of its own like any provision', async () => {
    const { guidance, units } = await resultOf('/us/usc/t28a/courtRules/App/6');
    expect(guidance).toBeUndefined();
    expect(units[0]).toMatchObject({ kind: 'level', text: '[image: 28ap6.eps]', characters: 18 });
    expect(units[0]).not.toHaveProperty('citation');
    expect(units[0]).not.toHaveProperty('sourceUrl');
  });
});

describe('detail', () => {
  it('gives the text of a short provision by default, and no outline beside it', async () => {
    const unit = await unitOf('18 U.S.C. § 1001');
    expect(unit.text).toHaveLength(1789);
    expect(unit).not.toHaveProperty('outline');
    expect(await unitOf('18 U.S.C. § 1001', { detail: 'auto' })).toEqual(unit);
  });

  it('outline: gives structure and status without text, credit, context, or footnotes', async () => {
    const whole = await unitOf('48 U.S.C. § 2199', { detail: 'outline', notes: ['codification'] });
    expect(whole.outline).toEqual([
      { key: '/us/usc/t48/s2199/a', label: '(a)', heading: 'Omitted', characters: 11 },
      {
        key: '/us/usc/t48/s2199/b',
        label: '(b)',
        heading: 'Improving oversight',
        characters: 1706,
      },
    ]);
    expect(whole.characters).toBe(1718);
    expect(whole.notes?.map(({ number, text }) => [number, text !== undefined])).toEqual([
      [1, false],
      [2, true],
    ]);
    const part = await unitOf('8 U.S.C. § 1182(t)(1)(A)', { detail: 'outline' });
    expect(part.outline?.map(({ key, label }) => [key, label])).toEqual([
      ['/us/usc/t8/s1182/t/1/A/i', '(t)(1)(A)(i)'],
      ['/us/usc/t8/s1182/t/1/A/ii', '(t)(1)(A)(ii)'],
    ]);
    for (const unit of [whole, part]) {
      for (const field of ['text', 'context', 'sourceCredit', 'sourceCreditLaws', 'footnotes']) {
        expect(unit).not.toHaveProperty(field);
      }
    }
  });

  it('outline: counts the notes, and lists them only when some are asked for', async () => {
    const counted = await call(getSectionTool, {
      citations: ['48 U.S.C. § 2199'],
      detail: 'outline',
      notes: [' '],
    });
    const [unit] = counted.data.results[0]?.units ?? [];
    const { notes: listed = [] } = await unitOf('48 U.S.C. § 2199');
    expect(listed.length).toBeGreaterThan(1);
    expect(unit).toMatchObject({ noteCount: listed.length });
    expect(unit).not.toHaveProperty('notes');
    expect(counted.text).toContain(`**Notes** (${listed.length})`);
    expect(counted.text).not.toContain('- Note 1');

    const asked = await unitOf('48 U.S.C. § 2199', { detail: 'outline', notes: ['1'] });
    expect(asked.noteCount).toBe(listed.length);
    expect(asked.notes).toHaveLength(listed.length);
  });

  it('outline: gives only the length of a provision without parts, and says nothing is wrong', async () => {
    const { guidance, units } = await resultOf('42 U.S.C. § 1983', { detail: 'outline' });
    expect(guidance).toBeUndefined();
    expect(units[0]).toMatchObject({ status: 'current', characters: 887 });
    for (const field of ['text', 'outline']) expect(units[0]).not.toHaveProperty(field);
  });

  it.each([
    ['a section', '18 U.S.C. § 1001'],
    ['a part, with the words and the footnote around it', '48 U.S.C. § 2199(b)'],
    ['a part three levels down', '8 U.S.C. § 1182(t)(1)(A)'],
    ['two sections with one number', '28 U.S.C. § 1932'],
    ['a label that OLRC prints without marking it', '11 U.S.C. § 2(a)(ii)'],
    ['a part that is not there', '18 U.S.C. § 1001(z)'],
    ['a placeholder', '50 U.S.C. § 403-1'],
    ['a court rule', 'Fed. R. Evid. 702(b)'],
    ['a chapter', '42 U.S.C. ch. 21'],
    ['a citation of a note', '18 U.S.C. § 1001 note'],
    ['nothing', '42 U.S.C. § 99999'],
  ])(
    'text: gives what the default does but for the credit and the list of notes, for %s',
    async (_, citation) => {
      const { units, ...answer } = await resultOf(citation);
      const { units: short, ...same } = await resultOf(citation, { detail: 'text' });
      expect(same).toEqual(answer);
      expect(short).toEqual(
        units.map(
          ({ notes: _notes, sourceCredit: _credit, sourceCreditLaws: _laws, ...rest }) => rest,
        ),
      );
    },
  );

  it('text: leaves no trace of the credit and the notes in the page', async () => {
    const { text } = await call(getSectionTool, { citations: ['1 U.S.C. § 7(a)'], detail: 'text' });
    expect(text).toBe(
      [
        '## found',
        'Citation: 1 U.S.C. § 7(a)',
        '',
        '### 1 U.S.C. § 7: Marriage',
        'Key `/us/usc/t1/s7` · section · current · [Official page](<https://uscode.house.gov/us/usc/t1/s7/>) · matched by number',
        '',
        'Title 1, GENERAL PROVISIONS (positive law: true)',
        '',
        'In:',
        '- Title 1: GENERAL PROVISIONS (`/us/usc/t1`)',
        '- CHAPTER 1: RULES OF CONSTRUCTION (`/us/usc/t1/ch1`)',
        '',
        'Subdivision (a) (`/us/usc/t1/s7/a`)',
        '',
        '**Text** (462 characters)',
        '```',
        '(a) For the purposes of any Federal law, rule, or regulation in which marital status is a factor, an individual shall be considered married if that individual’s marriage is between 2 individuals and is valid in the State where the marriage was entered into or, in the case of a marriage entered into outside any State, if the marriage is between 2 individuals and is valid in the place where entered into and the marriage could have been entered into in a State.',
        '```',
        '',
        '**Notes** (3)',
        '',
        RELEASE_LINE,
      ].join('\n'),
    );
  });

  it.each<[selectors: string[], numbers: number[] | undefined, unmatched?: string[]]>([
    [['amendments'], [1]],
    [
      ['3', 'amendments'],
      [1, 3],
    ],
    [['all'], [1, 2, 3]],
    [['codification', '2'], [2], ['codification']],
    [['none such'], undefined, ['none such']],
    [[' '], undefined],
  ])('text: has only the notes that %j selects', async (selectors, numbers, unmatched) => {
    const whole = await unitOf('1 U.S.C. § 7', { notes: selectors });
    const unit = await unitOf('1 U.S.C. § 7', { detail: 'text', notes: selectors });
    expect(unit.noteCount).toBe(3);
    expect(unit.notes?.map(({ number }) => number)).toEqual(numbers);
    expect(unit.notes).toEqual(numbers && whole.notes?.filter(({ text }) => text !== undefined));
    expect(unit.unmatchedNotes).toEqual(unmatched);
    if (numbers === undefined) expect(unit).not.toHaveProperty('notes');
  });

  it('text: has the footnotes of the notes that were read', async () => {
    const { footnotes } = await unitOf('11 U.S.C. § 1', { detail: 'text', notes: ['2'] });
    expect(footnotes).toEqual([
      { marker: '1', text: 'On the text.' },
      { marker: '1', note: 2, text: 'On the note.' },
    ]);
  });

  it('full: gives the same as the default for a short provision', async () => {
    expect(await unitOf('48 U.S.C. § 2199(b)', { detail: 'full', notes: ['all'] })).toEqual(
      await unitOf('48 U.S.C. § 2199(b)', { notes: ['all'] }),
    );
  });
});

describe('an outline', () => {
  it('has keys that read each part with the length announced, and that together hold every word', async () => {
    const { outline = [] } = await unitOf('18 U.S.C. § 1001', { detail: 'outline' });
    const { text = '' } = await unitOf('18 U.S.C. § 1001');
    const parts = await Promise.all(outline.map(({ key }) => unitOf(key)));
    expect(parts.map((part) => part.characters)).toEqual(outline.map((part) => part.characters));
    expect(parts.map((part) => part.text).join('\n')).toBe(text);
  });
});

describe('the input', () => {
  it.each([
    ['no citation', { citations: [] }],
    ['an unknown detail', { citations: ['1 USC 1'], detail: 'brief' }],
  ])('is refused with %s', (_, input) => {
    expect(getSectionTool.input.safeParse(input).success).toBe(false);
  });

  it('bounds neither how many citations there are nor how short one is', () => {
    const { properties } = z.toJSONSchema(getSectionTool.input, { io: 'input' });
    expect(properties?.citations).toEqual({
      type: 'array',
      minItems: 1,
      items: { type: 'string', description: expect.any(String) },
      description: expect.any(String),
    });
  });

  it('can hold an empty citation, which is answered beside the others as one of spaces is', async () => {
    const { data, text } = await call(getSectionTool, {
      citations: ['42 USC 1983', '', '   ', '1 USC 1'],
    });
    expect(data.results.map(({ input, outcome }) => [input, outcome])).toEqual([
      ['42 USC 1983', 'found'],
      ['', 'unparsed'],
      ['   ', 'unparsed'],
      ['1 USC 1', 'found'],
    ]);
    const [, empty, spaces] = data.results;
    expect(empty?.guidance).toMatch(/^Not read as a citation\. /);
    expect(empty?.guidance).toBe(spaces?.guidance);
    expect(text).toContain('## unparsed\nCitation: (empty)\n');
  });

  it('can hold nothing but empty citations', async () => {
    const { data } = await call(getSectionTool, { citations: ['', ''] });
    expect(data).toMatchObject({
      results: [
        { input: '', outcome: 'unparsed', units: [] },
        { input: '', outcome: 'unparsed', units: [] },
      ],
      deferred: [],
    });
  });
});
