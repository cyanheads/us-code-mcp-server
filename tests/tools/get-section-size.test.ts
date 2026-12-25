/**
 * @fileoverview Tests for how much `uscode_get_section` returns: 40,000 characters for a provision
 * with its selected notes, and 25 provisions for a call.
 * @module tests/tools/get-section-size.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data, fail } from '../helpers/tool-calls.js';
import { packTitles } from '../helpers/uslm-index.js';
import { note, type WrittenSection, wordsOf, writeSection } from '../helpers/written-sections.js';

/** Sections whose text or notes stand at a limit. The label of a part takes four characters. */
const SIZES: readonly Omit<WrittenSection, 'title'>[] = [
  { number: '1', parts: { a: wordsOf(20_000 - 4), b: wordsOf(20_000 - 5) } },
  {
    number: '2',
    parts: { a: wordsOf(20_000 - 4), b: wordsOf(20_001 - 5) },
    notes: [note('amendments', wordsOf(40_000))],
  },
  { number: '3', words: wordsOf(40_001) },
  { number: '4', words: wordsOf(40_000), notes: [note('amendments', 'N')] },
  { number: '5', parts: { a: wordsOf(40_001 - 4), b: 'Short.' } },
  {
    number: '6',
    words: wordsOf(39_000),
    notes: [
      note('amendments', wordsOf(1000)),
      note('codification', 'N'),
      note('effectiveDate', 'Last.'),
    ],
  },
  {
    number: '7',
    words: wordsOf(30_000),
    notes: [note('amendments', wordsOf(10_001)), note('codification', wordsOf(5000))],
  },
  {
    number: '8',
    words: 'Short.',
    notes: [note('amendments', wordsOf(40_001)), note('codification', 'Brief.')],
  },
  {
    number: '9',
    chapeau:
      '<subsection identifier="/us/usc/t10/s9/a"><num value="a">(a)</num><content> One.</content></subsection>',
    parts: { a: 'Two.' },
    notes: [note('amendments', wordsOf(40_001))],
  },
];

/** A title of 60 sections, the last number of which is used twice. */
const MANY = [...Array.from({ length: 59 }, (_, index) => String(index + 1)), '60', '60'];

serveIndex(() =>
  packTitles([
    {
      number: '10',
      content: SIZES.map((written) => writeSection({ ...written, title: '10' })).join(''),
    },
    {
      number: '12',
      content: MANY.map((number, index) =>
        writeSection({ title: '12', number, words: `Words of section ${index + 1}.` }),
      ).join(''),
    },
  ]),
);

type Input = z.input<(typeof getSectionTool)['input']>;
type Result = Data<typeof getSectionTool>['results'][number];
type Unit = Result['units'][number];

async function resultOf(citation: string, rest: Omit<Input, 'citations'> = {}): Promise<Result> {
  const { data } = await call(getSectionTool, { citations: [citation], ...rest });
  return data.results[0] as Result;
}

/** The answer to a citation that is not the only one of its call. */
async function resultBeside(
  citation: string,
  rest: Omit<Input, 'citations'> = {},
): Promise<Result> {
  const { data } = await call(getSectionTool, { citations: [citation, '12 U.S.C. § 1'], ...rest });
  expect(data.results).toHaveLength(2);
  return data.results[0] as Result;
}

/** What stands for the text of a provision. */
const shown = ({ characters, outline, text }: Unit) => ({
  characters,
  text: text?.length,
  parts: outline?.map((part) => part.characters),
});

/** Numbers of the notes that were read. */
const readNotes = ({ notes = [] }: Unit): number[] =>
  notes.flatMap(({ number, text }) => (text === undefined ? [] : number));

describe('the text of a provision', () => {
  it('is returned up to 40,000 characters', async () => {
    const { guidance, units } = await resultBeside('10 U.S.C. § 1');
    expect(guidance).toBeUndefined();
    expect(units.map(shown)).toEqual([{ characters: 40_000, text: 40_000 }]);
  });

  it('gives way to an outline from 40,001 on, alone or not', async () => {
    for (const { guidance, units } of [
      await resultOf('10 U.S.C. § 2'),
      await resultBeside('10 U.S.C. § 2'),
    ]) {
      expect(guidance).toBeUndefined();
      expect(units.map(shown)).toEqual([{ characters: 40_001, parts: [20_000, 20_000] }]);
      expect(units[0]?.outline?.map(({ key, label }) => [key, label])).toEqual([
        ['/us/usc/t10/s2/a', '(a)'],
        ['/us/usc/t10/s2/b', '(b)'],
      ]);
    }
  });

  it('is returned whole when it has no smaller part and is all that was asked for', async () => {
    const section = await resultOf('10 U.S.C. § 3');
    expect(section.guidance).toBeUndefined();
    expect(section.units.map(shown)).toEqual([{ characters: 40_001, text: 40_001 }]);
    const part = await resultOf('10 U.S.C. § 5(a)');
    expect(part.guidance).toBeUndefined();
    expect(part.units.map(shown)).toEqual([{ characters: 40_001, text: 40_001 }]);
  });

  it('is left out with a word on how to read it when other provisions are returned as well', async () => {
    const section = await resultBeside('10 U.S.C. § 3');
    expect(section.guidance).toBe(
      '10 U.S.C. § 3 has 40001 characters and no smaller part. Request it alone to read it.',
    );
    expect(section.units.map(shown)).toEqual([{ characters: 40_001 }]);
    const part = await resultBeside('10 U.S.C. § 5(a)');
    expect(part.guidance).toBe(
      '10 U.S.C. § 5(a) has 40001 characters and no smaller part. Request it alone to read it.',
    );
    expect(part.units.map(shown)).toEqual([{ characters: 40_001 }]);
  });

  it('counts as alone beside citations that lead to nothing', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['77 U.S.C. § 1', '10 U.S.C. § 3', 'Clean Air Act'],
    });
    expect(data.results.map(({ outcome }) => outcome)).toEqual(['not_found', 'found', 'unparsed']);
    expect(data.results[1]?.units.map(shown)).toEqual([{ characters: 40_001, text: 40_001 }]);
  });

  it('is returned whatever its size with detail full', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 2', { detail: 'full', notes: ['all'] });
    expect(guidance).toBeUndefined();
    expect(units.map(shown)).toEqual([{ characters: 40_001, text: 40_001 }]);
    expect(units.map(readNotes)).toEqual([[1]]);
  });
});

describe('the words alone, with detail text', () => {
  const detail = 'text';

  it('have the limits of the default', async () => {
    for (const number of ['1', '2', '3', '5(a)']) {
      const citation = `10 U.S.C. § ${number}`;
      for (const read of [resultOf, resultBeside]) {
        const { guidance, units } = await read(citation);
        const short = await read(citation, { detail });
        expect(short.guidance).toBe(guidance);
        expect(short.units.map(shown)).toEqual(units.map(shown));
      }
    }
    const { units } = await resultBeside('10 U.S.C. § 2', { detail });
    expect(units.map(shown)).toEqual([{ characters: 40_001, parts: [20_000, 20_000] }]);
    expect(units[0]).toMatchObject({ noteCount: 1 });
    expect(units[0]).not.toHaveProperty('notes');
  });

  it('keep the entry of a selected note that did not fit, and leave out the others', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 6', {
      detail,
      notes: ['amendments', 'codification'],
    });
    expect(units[0]?.noteCount).toBe(3);
    expect(units[0]?.notes?.map(({ number, text }) => [number, text?.length])).toEqual([
      [1, 1000],
      [2, undefined],
    ]);
    expect(guidance).toBe(
      'Selected notes without text on 10 U.S.C. § 6 did not fit in this answer: 2. Select fewer by number.',
    );
    const again = await resultOf('10 U.S.C. § 6', { detail, notes: ['2'] });
    expect(again.guidance).toBeUndefined();
    expect(again.units[0]?.notes).toEqual([
      { number: 2, topic: 'codification', characters: 1, text: 'N' },
    ]);
  });

  it('name a note that never fits, and the call that reads it', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 8', { detail, notes: ['all'] });
    expect(units.map(readNotes)).toEqual([[2]]);
    expect(units[0]?.notes).toHaveLength(2);
    expect(guidance).toBe(
      'Note 1 on 10 U.S.C. § 8 has 40001 characters. Request it alone, with this citation only and notes: ["1"].',
    );
    const alone = await resultOf('10 U.S.C. § 8', { detail, notes: ['1'] });
    expect(alone.guidance).toBeUndefined();
    expect(alone.units[0]?.notes?.map(({ text }) => text?.length)).toEqual([40_001]);
  });

  it('come for 25 provisions, and the rest of the range is deferred', async () => {
    const { data } = await call(getSectionTool, { citations: ['12 U.S.C. §§ 1 to 60'], detail });
    expect(data.deferred).toEqual(['12 U.S.C. §§ 26 to 60']);
    expect(wordsIn(data.results)).toEqual(
      Array.from({ length: 25 }, (_, index) => `Words of section ${index + 1}.`),
    );
  });
});

describe('selected notes', () => {
  it('fill what the text leaves of 40,000 characters, and are never cut', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 6', { notes: ['all'] });
    expect(units.map(readNotes)).toEqual([[1]]);
    expect(units[0]?.notes?.map(({ characters }) => characters)).toEqual([1000, 1, 5]);
    expect(units[0]?.notes?.[0]?.text).toHaveLength(1000);
    expect(guidance).toBe(
      'Selected notes without text on 10 U.S.C. § 6 did not fit in this answer: 2, 3. Select fewer by number.',
    );
  });

  it('have no room beside a text of 40,000, unless one is selected in a call of its own', async () => {
    const beside = await resultBeside('10 U.S.C. § 4', { notes: ['1'] });
    expect(beside.units.map(shown)).toEqual([{ characters: 40_000, text: 40_000 }]);
    expect(beside.units.map(readNotes)).toEqual([[]]);
    expect(beside.guidance).toBe(
      'Selected notes without text on 10 U.S.C. § 4 did not fit in this answer: 1. Select fewer by number.',
    );
    const alone = await resultOf('10 U.S.C. § 4', { notes: ['1'] });
    expect(alone.units.map(readNotes)).toEqual([[1]]);
    expect(alone.guidance).toBeUndefined();
  });

  it('have the whole room when an outline stands for the text', async () => {
    const { guidance, units } = await resultBeside('10 U.S.C. § 2', { notes: ['all'] });
    expect(units[0]).toHaveProperty('outline');
    expect(units.map(readNotes)).toEqual([[1]]);
    expect(guidance).toBeUndefined();
  });

  it('are skipped one by one, so that a short one after a long one is still read', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 7', { notes: ['all'] });
    expect(units.map(readNotes)).toEqual([[2]]);
    expect(guidance).toBe(
      'Selected notes without text on 10 U.S.C. § 7 did not fit in this answer: 1. Select fewer by number.',
    );
    expect((await resultOf('10 U.S.C. § 7', { notes: ['1'] })).units.map(readNotes)).toEqual([[1]]);
  });

  it('name one that never fits, and the call that reads it', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 8', { notes: ['all'] });
    expect(units.map(readNotes)).toEqual([[2]]);
    expect(guidance).toBe(
      'Note 1 on 10 U.S.C. § 8 has 40001 characters. Request it alone, with this citation only and notes: ["1"].',
    );
    const alone = await resultOf('10 U.S.C. § 8', { notes: ['1'] });
    expect(alone.guidance).toBeUndefined();
    expect(alone.units[0]?.notes?.[0]?.text).toHaveLength(40_001);
  });

  it('are spoken of once for two parts of one section', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 9(a)', { notes: ['all'] });
    expect(units.map(({ text }) => text)).toEqual(['(a) One.', '(a) Two.']);
    expect(guidance).toBe(
      '2 provisions are labelled (a) in 10 U.S.C. § 9. Use the key to select one. Note 1 on 10 U.S.C. § 9 has 40001 characters. Request it alone, with this citation only and notes: ["1"].',
    );
  });

  it('keep to 40,000 characters without the text as well', async () => {
    const { guidance, units } = await resultOf('10 U.S.C. § 8', {
      detail: 'outline',
      notes: ['all'],
    });
    expect(units.map(readNotes)).toEqual([[2]]);
    expect(guidance).toMatch(/^Note 1 on 10 U\.S\.C\. § 8 has 40001 characters\./);
  });
});

/** Calls until nothing is deferred. */
async function walk(input: Input): Promise<{ pages: number[]; results: Result[] }> {
  const pages: number[] = [];
  const results: Result[] = [];
  let { citations } = input;
  while (citations.length > 0) {
    const { data } = await call(getSectionTool, { ...input, citations });
    expect(data.deferred).not.toEqual(citations);
    pages.push(data.results.reduce((total, { units }) => total + units.length, 0));
    results.push(...data.results);
    citations = data.deferred;
  }
  return { pages, results };
}

const wordsIn = (results: readonly Result[]) =>
  results.flatMap(({ units }) => units.map(({ text }) => text));

describe('a call for more than 25 provisions', () => {
  it('answers the first 25 and defers the rest of a range as one range', async () => {
    const { data, text } = await call(getSectionTool, { citations: ['12 U.S.C. §§ 1 to 60'] });
    expect(data.results.map(({ input }) => input)).toEqual(
      Array.from({ length: 25 }, (_, index) => `12 U.S.C. § ${index + 1}`),
    );
    expect(data.deferred).toEqual(['12 U.S.C. §§ 26 to 60']);
    expect(text).toContain('- `12 U.S.C. §§ 26 to 60`');
  });

  it('leads through the whole range without a gap or a repeat', async () => {
    const { pages, results } = await walk({ citations: ['12 U.S.C. §§ 1 to 60'] });
    expect(pages).toEqual([25, 25, 11]);
    expect(wordsIn(results)).toEqual(MANY.map((_, index) => `Words of section ${index + 1}.`));
  });

  it('gives each provision as a call for it alone does', async () => {
    const { results } = await walk({ citations: ['12 U.S.C. §§ 20 to 50'] });
    const single = await Promise.all(
      Array.from({ length: 31 }, (_, index) => resultOf(`12 U.S.C. § ${index + 20}`)),
    );
    expect(results).toEqual(single);
  });

  it('defers a citation of two provisions whole when only one more fits', async () => {
    const citations = ['12 U.S.C. §§ 1 to 24', '12 U.S.C. § 60', '12 U.S.C. § 59'];
    const { data } = await call(getSectionTool, { citations });
    expect(data.results).toHaveLength(24);
    expect(data.deferred).toEqual(['12 U.S.C. § 60', '12 U.S.C. § 59']);
    const { pages } = await walk({ citations });
    expect(pages).toEqual([24, 3]);
  });

  it('defers what follows the 25th provision as it was given', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['12 U.S.C. §§ 1 to 25', 'Clean Air Act', '77 USC 1', '/us/usc/t12/s60~2'],
    });
    expect(data.results).toHaveLength(25);
    expect(data.deferred).toEqual(['Clean Air Act', '77 USC 1', '/us/usc/t12/s60~2']);
  });

  it('answers 25 of a longer list of any length and defers the others in order', async () => {
    const citations = Array.from({ length: 201 }, (_, index) => `12 U.S.C. § ${(index % 59) + 1}`);
    const { data } = await call(getSectionTool, { citations, detail: 'outline' });
    expect(data.results.map(({ input }) => input)).toEqual(citations.slice(0, 25));
    expect(data.deferred).toEqual(citations.slice(25));
    expect(data.deferred).toHaveLength(176);
  });

  it('defers an empty citation as it was given, and takes it back', async () => {
    const citations = ['12 U.S.C. §§ 1 to 25', '', '77 USC 1', ''];
    const { data, text } = await call(getSectionTool, { citations });
    expect(data.deferred).toEqual(['', '77 USC 1', '']);
    expect(text).toContain('- (empty)\n- `77 USC 1`\n- (empty)\n');
    const { data: rest } = await call(getSectionTool, { citations: data.deferred });
    expect(rest.results.map(({ input, outcome }) => [input, outcome])).toEqual([
      ['', 'unparsed'],
      ['77 USC 1', 'not_found'],
      ['', 'unparsed'],
    ]);
  });

  it('gives every answer to a list of 1,000 once and in order, whatever is in it', async () => {
    const kinds = [
      '12 U.S.C. § 7',
      '',
      '12 U.S.C. §§ 41 to 44',
      '12 U.S.C. § 60',
      '12 U.S.C. § 99',
      '12 USC 7',
      '   ',
      '12 U.S.C. §§ 3, 60, 2',
      'Clean Air Act',
      '12 U.S.C. §§ 55 to 60',
    ];
    const alone = new Map<string, unknown[]>();
    const answersOf = (results: readonly Result[]) =>
      results.map(({ input, outcome, units }) => [input, outcome, units.map(({ key }) => key)]);
    for (const kind of kinds) {
      alone.set(kind, answersOf((await walk({ citations: [kind], detail: 'outline' })).results));
    }
    const citations = Array.from({ length: 1000 }, (_, index) => kinds[index % kinds.length] ?? '');
    const { pages, results } = await walk({ citations, detail: 'outline' });
    expect(Math.max(...pages)).toBe(25);
    expect(answersOf(results)).toEqual(citations.flatMap((citation) => alone.get(citation)));
    // The ten kinds lead to 1, 0, 4, 2, 0, 1, 0, 4, 0, and 7 provisions.
    expect(pages.reduce((sum, page) => sum + page, 0)).toBe(1900);
  });

  it('does not count citations that lead to nothing', async () => {
    const { data } = await call(getSectionTool, {
      citations: [...Array.from({ length: 30 }, () => '77 USC 1'), '12 U.S.C. §§ 1 to 25'],
    });
    expect(data.results).toHaveLength(55);
    expect(data.deferred).toEqual([]);
  });
});

describe('detail full', () => {
  it('answers one provision for each call, and two that share a number together', async () => {
    const { pages, results } = await walk({
      citations: ['12 U.S.C. §§ 1 to 3', '12 U.S.C. § 60', '12 U.S.C. § 5'],
      detail: 'full',
    });
    expect(pages).toEqual([1, 1, 1, 2, 1]);
    expect(wordsIn(results)).toEqual(
      [1, 2, 3, 60, 61, 5].map((number) => `Words of section ${number}.`),
    );
  });
});

describe('the values of notes', () => {
  it.each([
    ['101 of them', Array(101).fill('amendments'), 'notes: Too big: expected array to have <=100'],
    ['one of 201 characters', ['a'.repeat(201)], 'notes.0: Too big: expected string to have <=200'],
  ])('are refused with %s', async (_, notes, message) => {
    const refusal = await fail(getSectionTool, { citations: ['12 U.S.C. § 1'], notes });
    expect(refusal.code).toBe(JsonRpcErrorCode.InvalidParams);
    expect(refusal.message).toContain(message);
  });
});

describe('several citations', () => {
  it('are answered in the order given, a list and a range with one entry for each provision', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['12 U.S.C. §§ 9, 7, and 4 to 5', '12 U.S.C. § 99', '12 U.S.C. § 60'],
    });
    expect(
      data.results.map(({ input, outcome, units }) => [
        input,
        outcome,
        units.map(({ key }) => key),
      ]),
    ).toEqual([
      ['12 U.S.C. § 9', 'found', ['/us/usc/t12/s9']],
      ['12 U.S.C. § 7', 'found', ['/us/usc/t12/s7']],
      ['12 U.S.C. § 4', 'found', ['/us/usc/t12/s4']],
      ['12 U.S.C. § 5', 'found', ['/us/usc/t12/s5']],
      ['12 U.S.C. § 99', 'not_found', []],
      ['12 U.S.C. § 60', 'ambiguous', ['/us/usc/t12/s60~1', '/us/usc/t12/s60~2']],
    ]);
  });

  it('are answered again when they repeat', async () => {
    const { data } = await call(getSectionTool, { citations: ['12 USC 1', '12 U.S.C. § 1'] });
    expect(data.results.map(({ units }) => units[0]?.key)).toEqual([
      '/us/usc/t12/s1',
      '/us/usc/t12/s1',
    ]);
  });
});
