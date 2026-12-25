/**
 * @fileoverview Tests for what `uscode_get_section` says about changes, adjusted amounts, and ends
 * that OLRC records in a note and not in the text: which provisions are told, which notes are named,
 * and whether the call that is handed over reads them.
 * @module tests/tools/get-section-changes.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { describe, expect, it } from 'vitest';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { note, type WrittenSection, wordsOf, writeSection } from '../helpers/written-sections.js';

const TOPIC = 'prospectiveAmendment';
const change = (heading?: string, words = 'Will change.') => note(TOPIC, words, heading);
const adjustment = (words = 'Now $2.', heading = 'Adjustment of Dollar Amounts') =>
  note('miscellaneous', words, heading);
const end = (heading = 'Termination Date', words = 'Ended.') =>
  note('terminationDate', words, heading);
const written = (number: string, rest: Omit<WrittenSection, 'number' | 'title'>) =>
  writeSection({
    title: '10',
    number,
    ...(rest.parts === undefined && { words: `Words of ${number}.` }),
    ...rest,
  });

/** What the cut titles do not hold: sizes at the limit, shared numbers, and other guidance beside. */
const WRITTEN = [
  // The note does not fit beside the text of the first, and just fits beside that of the second.
  written('1', { words: wordsOf(39_000), notes: [change('Repeal of Section', wordsOf(1001))] }),
  written('2', { words: wordsOf(39_000), notes: [change('Repeal of Section', wordsOf(1000))] }),
  // Each of the two notes fits alone, and both together do not.
  written('3', {
    words: wordsOf(39_000),
    notes: [change('First', wordsOf(600)), change('Second', wordsOf(600))],
  }),
  // Two sections with one number, and a third part of the Code with two subsections (a).
  written('4', { heading: 'Old', notes: [change('Repeal of Section')] }),
  written('4', { heading: 'New' }),
  written('5', {
    chapeau:
      '<subsection identifier="/us/usc/t10/s5/a"><num value="a">(a)</num><content> One.</content></subsection>',
    parts: { a: 'Two.' },
    notes: [change('Amendment of Subsection (a)')],
  }),
  written('6', { notes: [change()] }),
  written('7', {
    notes: [
      change('Termination of Section'),
      note('priorProvisions', 'A prior section 7 was renumbered section 8 of this title.'),
    ],
  }),
  written('8', {
    notes: [
      note(
        'amendments',
        '2018—Pub. L. 115–282 renumbered section 7 of this title as this section.',
      ),
    ],
  }),
  // The note does not fit beside the text of the first, and just fits beside that of the second.
  written('11', { words: wordsOf(39_000), notes: [adjustment(wordsOf(1001))] }),
  written('12', { words: wordsOf(39_000), notes: [end('Termination Date', wordsOf(1000))] }),
  // The note on an amendment has the topic of the other one, and leaves it no room.
  written('13', {
    notes: [end('Termination Date of 2009 Amendment', wordsOf(39_999)), end()],
  }),
  // Several notes of a kind, and notes of two topics that tell of an end.
  written('14', {
    notes: [adjustment(), adjustment('Now $3.', 'Adjustments for Inflation'), end(), end()],
  }),
  written('15', { notes: [end(), note('miscellaneous', 'Shall end.', 'Sunset Provision')] }),
  // One number for two sections, each with a note of its own.
  written('16', { heading: 'Old', notes: [adjustment()] }),
  written('16', { heading: 'New', notes: [note('amendments', 'Plain.'), end()] }),
  // What gets no sentence of its own.
  written('17', { status: 'repealed', notes: [end('Termination Date of Repeal'), adjustment()] }),
  written('18', { notes: [note('miscellaneous', 'Raised.', 'Adjustment of Pay Rates')] }),
  written('19', { notes: [note('miscellaneous', 'Dates.', 'Effective and Termination Dates')] }),
  `<chapter identifier="/us/usc/t10/ch9"><num value="9">CHAPTER 9—</num><heading>ENDED</heading><notes><note topic="${TOPIC}"><heading>Termination of Chapter</heading><p>Ended.</p></note></notes>${written('20', { notes: [end(), adjustment()] })}</chapter>`,
  `<chapter identifier="/us/usc/t10/ch10"><num value="10">CHAPTER 10—</num><heading>LISTED</heading><notes><note topic="${TOPIC}"><heading>Amendment of Analysis</heading><p>Will change.</p></note></notes>${written('21', { notes: [end()] })}</chapter>`,
].join('');

const FIXTURES = [
  'usc05-analysis',
  'usc11-amounts',
  'usc12-termination',
  'usc15-terms',
  'usc19-assistance',
  'usc21-part',
  'usc26-amounts',
  'usc28-sunset',
  'usc50-repeal',
].map((name) => `unshown-changes/${name}.xml`);

serveIndex(() => [
  ...packFixtures([...FIXTURES, 'usc42-range-placeholder.xml']),
  ...packTitles([{ number: '10', content: WRITTEN }]),
]);

type Input = z.input<(typeof getSectionTool)['input']>;
type Result = Data<typeof getSectionTool>['results'][number];

async function resultsOf(citations: string[], rest: Omit<Input, 'citations'> = {}) {
  const { data, markdown } = await call(getSectionTool, { citations, ...rest });
  // A client that reads only text gets the same words.
  for (const { guidance } of data.results) {
    if (guidance !== undefined) expect(markdown.blocks).toContain(guidance);
  }
  return data.results;
}

async function resultOf(citation: string, rest: Omit<Input, 'citations'> = {}): Promise<Result> {
  const results = await resultsOf([citation], rest);
  expect(results).toHaveLength(1);
  return results[0] as Result;
}

/** Notes of an answer whose text is in it, by their headings. */
const readIn = ({ units }: Pick<Result, 'units'>): (string | undefined)[] =>
  units.flatMap(({ notes = [] }) =>
    notes.flatMap(({ heading, text }) => (text === undefined ? [] : [heading])),
  );

/** Arguments of a call that a line of guidance prints, read off as a caller would. */
function printed(guidance: string | undefined, before: string): Partial<Input> {
  const [, given] =
    new RegExp(`${before} ((?:, |\\w+: (?:\\[.*?\\]|".*?"))+)\\.`).exec(guidance ?? '') ?? [];
  if (!given) throw new Error(`No call in: ${guidance}`);
  return JSON.parse(`{${given.replace(/(?<=^|, )(\w+)(?=: )/g, '"$1"')}}`) as Partial<Input>;
}

const REPEAL =
  'OLRC marks a change to 50 U.S.C. § 1881a that the text does not show: note 1 (Repeal of Section). Read it before quoting: pass notes: ["prospectiveAmendment"].';
const AMOUNTS =
  'OLRC marks changes to 26 U.S.C. § 25B that the text does not show: note 1 (Amendment of Subsection (a)), note 2 (Inflation Adjusted Items for Certain Years). Read them before quoting: pass notes: ["prospectiveAmendment"].';
const partOf = (citation: string) =>
  `OLRC marks a change to /us/usc/t21/ch9/schV/ptI, which holds ${citation}, that the text does not show: note 1 (Termination of Part). Read it before quoting: call uscode_get_section with citations: ["/us/usc/t21/ch9/schV/ptI"], notes: ["prospectiveAmendment"].`;

const DETAILS = ['auto', 'text', 'outline', 'full'] as const;

describe('a provision with a change that its text does not show', () => {
  it.each(DETAILS)('is current, and its notes are named with detail %s', async (detail) => {
    const repealed = await resultOf('50 U.S.C. § 1881a', { detail });
    expect(repealed).toMatchObject({ outcome: 'found', guidance: REPEAL });
    expect(repealed.units.map(({ status }) => status)).toEqual(['current']);
    const amended = await resultOf('26 U.S.C. § 25B(a)', { detail });
    expect(amended).toMatchObject({ outcome: 'found', guidance: AMOUNTS });
    expect(amended.units.map(({ status }) => status)).toEqual(['current']);
  });

  it('has every note named in one sentence', async () => {
    expect((await resultOf('26 U.S.C. § 36B')).guidance).toBe(
      'OLRC marks changes to 26 U.S.C. § 36B that the text does not show: note 1 (Amendment of Subsection (c)(3)(A)), note 2 (Amendment of Subsection (c)(5), (6)), note 3 (Amendment of Subsection (e)), note 4 (Inflation Adjusted Items for Certain Years). Read them before quoting: pass notes: ["prospectiveAmendment"].',
    );
  });

  it('has a note without a heading named by its number', async () => {
    expect((await resultOf('10 U.S.C. § 6')).guidance).toBe(
      'OLRC marks a change to 10 U.S.C. § 6 that the text does not show: note 1. Read it before quoting: pass notes: ["prospectiveAmendment"].',
    );
  });

  it.each(['26 U.S.C. § 25B(b)', '26 U.S.C. § 25B(b)(1)', '/us/usc/t26/s25B/b', '26 USC 25B(z)'])(
    'has the same notes named for each part of it: %s',
    async (citation) => {
      const { guidance = '', units } = await resultOf(citation);
      expect(units).toHaveLength(1);
      expect(guidance.endsWith(AMOUNTS)).toBe(true);
    },
  );

  it('can be a chapter, whose notes are its own', async () => {
    expect((await resultOf('5 U.S.C. ch. 33')).guidance).toBe(
      'Call uscode_browse_titles with unit /us/usc/t5/ptIII/sptB/ch33 to list what it holds. OLRC marks a change to 5 U.S.C. ch. 33 that the text does not show: note 1 (Amendment of Analysis). Read it before quoting: pass notes: ["prospectiveAmendment"].',
    );
  });

  it.each([
    ['a section without such a note', '42 U.S.C. § 1983'],
    ['one whose chapter has a change to its table of sections only', '5 U.S.C. § 3301'],
    ['a part of the Code around one', '/us/usc/t50/ch36/schVI'],
  ])('is not %s', async (_, citation) => {
    expect((await resultOf(citation)).guidance ?? '').not.toContain('OLRC marks');
  });

  it.each([
    ['with such notes of its own', '26 U.S.C. § 199', 2],
    ['inside a part that has one', '21 U.S.C. § 360fff-5', 0],
  ])('is no placeholder %s, which has no text to quote', async (_, citation, own) => {
    const { guidance, units } = await resultOf(citation, { notes: [TOPIC] });
    expect(guidance).toBeUndefined();
    expect(units).toMatchObject([{ status: 'repealed', characters: 0 }]);
    expect(units[0]?.notes?.filter(({ topic }) => topic === TOPIC)).toHaveLength(own);
  });
});

describe('a provision inside a unit with such a change', () => {
  it.each(DETAILS)('has the note of that unit named with detail %s', async (detail) => {
    const result = await resultOf('21 U.S.C. § 360fff–1', { detail });
    expect(result).toMatchObject({
      outcome: 'found',
      guidance: partOf('21 U.S.C. § 360fff–1'),
    });
  });

  it('has those of the nearest one only', async () => {
    expect((await resultOf('26 U.S.C. § 4254')).guidance).toBe(
      'OLRC marks a change to /us/usc/t26/stD/ch33/schB, which holds 26 U.S.C. § 4254, that the text does not show: note 1 (Repeal). Read it before quoting: call uscode_get_section with citations: ["/us/usc/t26/stD/ch33/schB"], notes: ["prospectiveAmendment"].',
    );
  });

  it('has those of one further out when the nearer ones have none', async () => {
    const said = (inside: string) =>
      `OLRC marks a change to 26 U.S.C. ch. 33, which holds ${inside}, that the text does not show: note 1 (Repeal of Subchapter B). Read it before quoting: call uscode_get_section with citations: ["/us/usc/t26/stD/ch33"], notes: ["prospectiveAmendment"].`;
    expect((await resultOf('26 U.S.C. § 4291')).guidance).toBe(said('26 U.S.C. § 4291'));
    const { guidance = '' } = await resultOf('/us/usc/t26/stD/ch33/schE');
    expect(guidance.endsWith(said('/us/usc/t26/stD/ch33/schE'))).toBe(true);
  });

  it('is told when it asked for notes of that topic and has none itself', async () => {
    const { guidance, units } = await resultOf('21 U.S.C. § 360fff-1', { notes: [TOPIC] });
    expect(units[0]?.unmatchedNotes).toEqual([TOPIC]);
    expect(guidance).toBe(partOf('21 U.S.C. § 360fff–1'));
  });
});

describe('the call that reads the notes', () => {
  it('reads those of the provision', async () => {
    const answer = await resultOf('26 U.S.C. § 25B(a)', { detail: 'outline' });
    const more = printed(answer.guidance, 'pass');
    expect(more).toEqual({ notes: [TOPIC] });
    expect(readIn(await resultOf('26 U.S.C. § 25B(a)', { detail: 'outline', ...more }))).toEqual([
      'Amendment of Subsection (a)',
      'Inflation Adjusted Items for Certain Years',
    ]);
  });

  it('reads those of the unit around it', async () => {
    const { guidance } = await resultOf('21 U.S.C. § 360fff-1');
    const input = printed(guidance, 'call uscode_get_section with') as Input;
    const { data } = await call(getSectionTool, input);
    expect(data.results.map(({ outcome }) => outcome)).toEqual(['found']);
    expect(data.results.flatMap(readIn)).toEqual(['Termination of Part']);
    expect(data.results[0]?.units[0]?.notes?.[0]?.text).toBe(
      'This part ceased to be effective at the end of fiscal year 2022, see section 360fff–8 of this title.',
    );
  });

  it.each([
    ['10 U.S.C. § 1', true, false],
    ['10 U.S.C. § 2', true, true],
    ['10 U.S.C. § 3', false, false],
  ])('leaves the text out where both would not fit: %s', async (citation, alone, beside) => {
    const passes = { notes: [TOPIC] };
    const passesOutline = { detail: 'outline', notes: [TOPIC] };
    const others = { 'by itself': [citation], 'beside another': [citation, '42 USC 1983'] };
    for (const [place, citations] of Object.entries(others)) {
      const fits = place === 'by itself' ? alone : beside;
      const [answer] = await resultsOf(citations);
      const more = printed(answer?.guidance, 'pass');
      expect(more, place).toEqual(fits ? passes : passesOutline);
      const [read] = await resultsOf(citations, more);
      expect(read && readIn(read)).toHaveLength(citation.endsWith('3') ? 2 : 1);
    }
  });

  it('fits whatever the size with detail full, and beside an outline', async () => {
    for (const detail of ['full', 'outline'] as const) {
      const answer = await resultOf('10 U.S.C. § 3', { detail });
      const more = printed(answer.guidance, 'pass');
      expect(more).toEqual({ notes: [TOPIC] });
      expect(readIn(await resultOf('10 U.S.C. § 3', { detail, ...more }))).toHaveLength(2);
    }
  });

  it('is left out when the answer holds the text of every note named', async () => {
    const read = AMOUNTS.replace(/: pass notes: .*/, '.');
    for (const notes of [[TOPIC], ['all'], ['1', '2'], ['prospective amendments']]) {
      expect((await resultOf('26 U.S.C. § 25B', { notes })).guidance).toBe(read);
    }
    for (const notes of [['1'], ['miscellaneous'], []]) {
      expect((await resultOf('26 U.S.C. § 25B', { notes })).guidance).toBe(AMOUNTS);
    }
  });

  it('is left out when the note of the unit around it is read beside it', async () => {
    const part = '/us/usc/t21/ch9/schV/ptI';
    const [first, own, last] = await resultsOf(
      ['21 U.S.C. § 360fff-1', part, '21 U.S.C. § 360fff-8'],
      { notes: [TOPIC] },
    );
    const said = (inside: string) => partOf(inside).replace(/: call uscode_get_section .*/, '.');
    expect(first?.guidance).toBe(said('21 U.S.C. § 360fff–1'));
    expect(last?.guidance).toBe(said('21 U.S.C. § 360fff–8'));
    expect(own?.guidance).toBe(
      `Call uscode_browse_titles with unit ${part} to list what it holds. OLRC marks a change to ${part} that the text does not show: note 1 (Termination of Part). Read it before quoting.`,
    );
  });

  it('stays when the note was asked for and did not fit', async () => {
    const [answer] = await resultsOf(['10 U.S.C. § 1', '42 USC 1983'], { notes: [TOPIC] });
    expect(answer?.guidance).toBe(
      'Selected notes without text on 10 U.S.C. § 1 did not fit in this answer: 1. Select fewer by number. OLRC marks a change to 10 U.S.C. § 1 that the text does not show: note 1 (Repeal of Section). Read it before quoting: pass detail: "outline", notes: ["prospectiveAmendment"].',
    );
  });
});

describe('an answer with several units or citations', () => {
  it('names each unit in its sentence, by key where two share a citation', async () => {
    const { guidance = '', units } = await resultOf('10 U.S.C. § 4');
    expect(units.map(({ key }) => key)).toEqual(['/us/usc/t10/s4~1', '/us/usc/t10/s4~2']);
    expect(guidance.split(' OLRC ').slice(1)).toEqual([
      'marks a change to /us/usc/t10/s4~1 that the text does not show: note 1 (Repeal of Section). Read it before quoting: pass notes: ["prospectiveAmendment"].',
    ]);
  });

  it('says it once for two parts of one section', async () => {
    const { guidance = '', units } = await resultOf('10 U.S.C. § 5(a)');
    expect(units).toHaveLength(2);
    expect(guidance.split(' OLRC ').slice(1)).toEqual([
      'marks a change to 10 U.S.C. § 5 that the text does not show: note 1 (Amendment of Subsection (a)). Read it before quoting: pass notes: ["prospectiveAmendment"].',
    ]);
  });

  it('says it under each citation it is about, and under no other', async () => {
    const results = await resultsOf([
      '50 U.S.C. § 1881a',
      '42 U.S.C. § 1983',
      '21 U.S.C. §§ 360fff-1 to 360fff-8',
      'Clean Air Act',
      '26 U.S.C. § 25B',
    ]);
    expect(results.map(({ guidance }) => guidance)).toEqual([
      REPEAL,
      undefined,
      partOf('21 U.S.C. § 360fff–1'),
      undefined,
      partOf('21 U.S.C. § 360fff–8'),
      expect.stringMatching(/^Not read as a citation\./),
      AMOUNTS,
    ]);
  });

  it('comes after what the citation is told of an edition and of an earlier number', async () => {
    const { guidance } = await resultOf('10 U.S.C. § 7 (2012)');
    expect(guidance).toBe(
      'An earlier § 7 was renumbered and is now 10 U.S.C. § 8. An older document that cites § 7 can mean that one. (2012) was set aside. The text is current through the release point. This number belonged to another section before, which the citation may mean: pass notes: ["priorProvisions"] to see where that section went. OLRC marks a change to 10 U.S.C. § 7 that the text does not show: note 1 (Termination of Section). Read it before quoting: pass notes: ["prospectiveAmendment"].',
    );
  });
});

/** @param call What the sentence hands over, or nothing when the note is in the answer. */
const adjusted = (unit: string, notes: string, call?: string) =>
  `OLRC has a note on adjusted amounts under ${unit}: ${notes}. Amounts in force can differ from the text. Read it before quoting${call === undefined ? '' : `: pass ${call}`}.`;
const ended = (unit: string, notes: string, call?: string) =>
  `OLRC has a note on a termination date under ${unit}: ${notes}. Read it before quoting${call === undefined ? '' : `: pass ${call}`}.`;

const EXEMPTIONS = adjusted(
  '11 U.S.C. § 522',
  'note 2 (Adjustment of Dollar Amounts)',
  'notes: ["2"]',
);
const GUARANTEES = ended(
  '12 U.S.C. § 4713a',
  'note 2 (Termination Date)',
  'notes: ["terminationDate"]',
);

describe('a provision with a note on adjusted amounts', () => {
  it.each(DETAILS)('is current, and the note is named with detail %s', async (detail) => {
    const result = await resultOf('11 U.S.C. § 522(d)(1)', { detail });
    expect(result).toMatchObject({ outcome: 'found', guidance: EXEMPTIONS });
    expect(result.units.map(({ status }) => status)).toEqual(['current']);
  });

  it.each([
    ['11 U.S.C. § 1326', '11 U.S.C. § 1326', 'note 1 (Adjustment of Dollar Amounts)'],
    ['11 U.S.C. § 1326(b)(3)', '11 U.S.C. § 1326', 'note 1 (Adjustment of Dollar Amounts)'],
    ['/us/usc/t15/s1667', '15 U.S.C. § 1667', 'note 1 (Adjustments for Inflation)'],
  ])('is told of no change that the text does not show: %s', async (citation, unit, named) => {
    expect((await resultOf(citation)).guidance).toBe(adjusted(unit, named, 'notes: ["1"]'));
  });

  it('is told of a change that the text does not show as well, each with its own note', async () => {
    expect((await resultOf('11 U.S.C. § 507(a)(4)')).guidance).toBe(
      `OLRC marks a change to 11 U.S.C. § 507 that the text does not show: note 1 (Amendment of Section). Read it before quoting: pass notes: ["prospectiveAmendment"]. ${adjusted('11 U.S.C. § 507', 'note 2 (Adjustment of Dollar Amounts)', 'notes: ["2"]')}`,
    );
  });
});

describe('a provision with a note on a termination date', () => {
  it.each(DETAILS)('is current, and the note is named with detail %s', async (detail) => {
    const result = await resultOf('12 U.S.C. § 4713a(k)', { detail });
    expect(result).toMatchObject({ outcome: 'found', guidance: GUARANTEES });
    expect(result.units.map(({ status }) => status)).toEqual(['current']);
  });

  it('has one of another topic named by its number', async () => {
    expect((await resultOf('28 U.S.C. § 1491(b)(1)')).guidance).toBe(
      ended('28 U.S.C. § 1491', 'note 2 (Sunset Provision)', 'notes: ["2"]'),
    );
  });

  it('can be a part of the Code, which is told of its own note, and sections of it of theirs', async () => {
    const [part, inside] = await resultsOf(['/us/usc/t19/ch12/schII/pt3', '19 U.S.C. § 2342']);
    expect(part?.guidance).toBe(
      `Call uscode_browse_titles with unit /us/usc/t19/ch12/schII/pt3 to list what it holds. ${ended('/us/usc/t19/ch12/schII/pt3', 'note 1 (Termination Date)', 'notes: ["terminationDate"]')}`,
    );
    expect(inside?.guidance).toBe(
      ended('19 U.S.C. § 2342', 'note 1 (Termination Date)', 'notes: ["terminationDate"]'),
    );
  });

  it.each([
    [
      'its own',
      '19 U.S.C. § 2311',
      'to 19 U.S.C. § 2311 that',
      'note 1 (Termination of Assistance)',
    ],
    [
      'around it',
      '10 U.S.C. § 20',
      'to 10 U.S.C. ch. 9, which holds',
      'note 1 (Termination of Chapter)',
    ],
  ])(
    'is told of the change that the text does not show instead, %s',
    async (_, citation, to, named) => {
      const { guidance = '' } = await resultOf(citation);
      expect(guidance).toContain(`OLRC marks a change ${to}`);
      expect(guidance).toContain(`does not show: ${named}. `);
      expect(guidance).not.toContain('termination date');
    },
  );

  it('is told of it when the unit around it has a change to its table of sections only', async () => {
    expect((await resultOf('10 U.S.C. § 21')).guidance).toBe(
      ended('10 U.S.C. § 21', 'note 1 (Termination Date)', 'notes: ["terminationDate"]'),
    );
  });

  it('is told of its adjusted amounts beside a change of the unit around it', async () => {
    const { guidance = '' } = await resultOf('10 U.S.C. § 20');
    expect(
      guidance.endsWith(
        ` ${adjusted('10 U.S.C. § 20', 'note 2 (Adjustment of Dollar Amounts)', 'notes: ["2"]')}`,
      ),
    ).toBe(true);
  });
});

describe('no sentence on amounts or an end', () => {
  it.each([
    ['the end of an amendment', '15 U.S.C. § 1666f'],
    ['pay rates', '10 U.S.C. § 18'],
    ['dates under another heading', '10 U.S.C. § 19'],
    ['a placeholder', '10 U.S.C. § 17'],
    ['a section without such a note', '42 U.S.C. § 1983'],
  ])('comes with %s', async (_, citation) => {
    expect((await resultOf(citation)).guidance).toBeUndefined();
  });

  it('comes with the inflation adjusted items that another sentence leads to', async () => {
    expect((await resultOf('26 U.S.C. § 25B')).guidance).toBe(AMOUNTS);
  });
});

describe('the call that reads a note on amounts or an end', () => {
  /** What the notes of an answer say, by number. Only those that were read. */
  const wordsRead = ({ units }: Pick<Result, 'units'>) =>
    units.flatMap(({ notes = [] }) =>
      notes.flatMap(({ number, text }) =>
        text === undefined ? [] : [[number, text.slice(0, 40)]],
      ),
    );

  it.each(DETAILS)('reads the note that is named, with detail %s', async (detail) => {
    for (const [citation, number, words] of [
      ['11 U.S.C. § 522(d)(1)', 2, 'The dollar amounts specified in this sect'],
      ['12 U.S.C. § 4713a', 2, 'Pub. L. 119–75, div. E, title I, Feb. 3,'],
      ['19 U.S.C. § 2312', 1, 'No trade adjustment assistance, vouchers,'],
      ['28 U.S.C. § 1491', 2, 'Pub. L. 104–320, § 12(d), Oct. 19, 1996,'],
    ] as const) {
      const more = printed((await resultOf(citation, { detail })).guidance, 'pass');
      expect(wordsRead(await resultOf(citation, { detail, ...more }))).toEqual([
        [number, words.slice(0, 40)],
      ]);
    }
  });

  it.each([
    ['10 U.S.C. § 11', ['1'], false],
    ['10 U.S.C. § 12', ['terminationDate'], true],
  ])('leaves the text out where both would not fit: %s', async (citation, notes, beside) => {
    for (const detail of ['auto', 'text'] as const) {
      expect(printed((await resultOf(citation, { detail })).guidance, 'pass')).toEqual({ notes });
      const citations = [citation, '42 USC 1983'];
      const [answer] = await resultsOf(citations, { detail });
      const more = printed(answer?.guidance, 'pass');
      expect(more).toEqual(beside ? { notes } : { detail: 'outline', notes });
      const [read] = await resultsOf(citations, { detail, ...more });
      expect(read && readIn(read)).toHaveLength(1);
    }
  });

  it('passes the number where the topic would read other notes too', async () => {
    const { guidance } = await resultOf('10 U.S.C. § 13');
    expect(guidance).toBe(ended('10 U.S.C. § 13', 'note 2 (Termination Date)', 'notes: ["2"]'));
    expect((await resultOf('10 U.S.C. § 15')).guidance).toBe(
      'OLRC has notes on a termination date under 10 U.S.C. § 15: note 1 (Termination Date), note 2 (Sunset Provision). Read them before quoting: pass notes: ["1", "2"].',
    );
  });

  it('reads all of several notes', async () => {
    const { guidance = '' } = await resultOf('10 U.S.C. § 14');
    expect(guidance).toBe(
      'OLRC has notes on adjusted amounts under 10 U.S.C. § 14: note 1 (Adjustment of Dollar Amounts), note 2 (Adjustments for Inflation). Amounts in force can differ from the text. Read them before quoting: pass notes: ["1", "2"]. OLRC has notes on a termination date under 10 U.S.C. § 14: note 3 (Termination Date), note 4 (Termination Date). Read them before quoting: pass notes: ["terminationDate"].',
    );
    const [amounts, ends] = guidance.split(/(?<=\.) (?=OLRC)/).map((line) => printed(line, 'pass'));
    expect(wordsRead(await resultOf('10 U.S.C. § 14', amounts))).toEqual([
      [1, 'Now $2.'],
      [2, 'Now $3.'],
    ]);
    expect(wordsRead(await resultOf('10 U.S.C. § 14', ends))).toEqual([
      [3, 'Ended.'],
      [4, 'Ended.'],
    ]);
  });

  it.each(DETAILS)('is left out when the answer has the note, with detail %s', async (detail) => {
    const read = EXEMPTIONS.replace(/: pass .*/, '.');
    for (const [notes, guidance] of [
      [['2'], read],
      [['miscellaneous'], read],
      [['all'], read],
      [['1'], EXEMPTIONS],
      [['none such'], EXEMPTIONS],
    ] as const) {
      const result = await resultOf('11 U.S.C. § 522(d)(1)', { detail, notes: [...notes] });
      expect(result.guidance, notes[0]).toBe(guidance);
    }
  });

  it('is given for each unit and citation by its name', async () => {
    const both = await resultOf('10 U.S.C. § 16');
    expect(both.units.map(({ key }) => key)).toEqual(['/us/usc/t10/s16~1', '/us/usc/t10/s16~2']);
    expect(both.guidance?.split(/(?<=\.) (?=OLRC)/).slice(1)).toEqual([
      adjusted('/us/usc/t10/s16~1', 'note 1 (Adjustment of Dollar Amounts)', 'notes: ["1"]'),
      ended('/us/usc/t10/s16~2', 'note 2 (Termination Date)', 'notes: ["terminationDate"]'),
    ]);
    const results = await resultsOf(['19 U.S.C. §§ 2311 to 2312', '42 USC 1983', '11 USC 522'], {
      detail: 'text',
    });
    expect(results.map(({ guidance }) => guidance)).toEqual([
      expect.stringMatching(
        /^OLRC marks a change to 19 U\.S\.C\. § 2311 [^:]+: note 1 [^:]+: pass notes: \["prospectiveAmendment"\]\.$/,
      ),
      ended('19 U.S.C. § 2312', 'note 1 (Termination Date)', 'notes: ["terminationDate"]'),
      undefined,
      EXEMPTIONS,
    ]);
  });
});
