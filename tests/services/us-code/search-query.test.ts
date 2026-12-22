/**
 * @fileoverview Tests for the translation of a caller's words. Every query runs against a real FTS5
 * table, since only FTS5 can say whether an expression is valid and what it finds.
 * @module tests/services/us-code/search-query.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { translateQuery } from '@/services/us-code/search-query.js';
import { indexTexts } from '../../helpers/text-index.js';

const search = indexTexts({
  cleanAir: 'The Administrator shall protect clean air.',
  cleanWater: 'The Administrator shall protect clean water.',
  dirtyAir: 'Fumes make the air dirty.',
  airClean: 'Air clean enough to breathe needs no permit.',
  allThree: 'Clean land needs clean air and clean water.',
  station: 'A station near clean air shall report.',
  physicians: 'Payment for physicians’ services under section 1395w–4 of this title.',
  numbersApart: 'Section 1395w of this title and 4 other sections.',
  heading: ['Clean fuels', 'Fleets of vehicles'],
  cafe: 'The café in the Capitol.',
});

const translate = (query: string, { words } = search) => translateQuery(query, words);
const find = (query: string, index = search): string[] => index(translate(query, index).match);

describe('words', () => {
  it.each([
    ['clean air', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['CLEAN AIR', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['clean AND air', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['administrator clean water', ['cleanWater']],
    ['clean fuels', ['heading']],
    ['clean nothing', []],
    ['cafe', ['cafe']],
    ['café', ['cafe']],
    ['cafe\u0301', ['cafe']],
    ['physicians’ services', ['physicians']],
    ["physicians' services", ['physicians']],
  ])('must all appear, in any order: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it('are matched by their stems', () => {
    const endings = indexTexts({
      regulation: 'a regulation of commerce',
      regulations: 'the Secretary shall prescribe regulations',
      regulate: 'to regulate commerce',
      regular: 'at regular intervals',
    });
    expect(find('regulation', endings)).toEqual(['regulation', 'regulations', 'regulate']);
  });
});

describe('a phrase', () => {
  it.each([
    ['"clean air"', ['cleanAir', 'allThree', 'station']],
    ['“clean air”', ['cleanAir', 'allThree', 'station']],
    ['«clean air»', ['cleanAir', 'allThree', 'station']],
    ['"clean air" water', ['allThree']],
    ['"air clean"', ['airClean']],
    ['"" clean water', ['cleanWater', 'allThree']],
  ])('holds its words together: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each(['1395w-4', '1395w–4', '1395w—4', '1395w\u20114'])(
    'is what a hyphenated number becomes: %s',
    (query) => {
      expect(find(query)).toEqual(['physicians']);
      expect(translate(query).match).toContain('"1395w 4"');
    },
  );

  it.each([
    ['"clean air', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['clean “air', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['"clean air" "water', ['allThree']],
    ['clean" water', ['cleanWater', 'allThree']],
  ])('needs both quotation marks, and is read as words without: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });
});

describe('OR', () => {
  it.each([
    ['dirty OR water', ['cleanWater', 'dirtyAir', 'allThree']],
    ['clean air OR water', ['cleanAir', 'cleanWater', 'airClean', 'allThree', 'station']],
    ['administrator air OR water clean', ['cleanAir', 'cleanWater']],
    ['administrator air OR water OR dirty', ['cleanAir', 'cleanWater']],
    ['administrator OR fumes air OR water', ['cleanAir', 'cleanWater', 'dirtyAir']],
    ['"air dirty" OR "air clean"', ['dirtyAir', 'airClean']],
    ['"the air" OR "clean water"', ['cleanWater', 'dirtyAir', 'allThree']],
  ])('joins only the two terms beside it: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['OR dirty', ['dirtyAir']],
    ['dirty OR', ['dirtyAir']],
    ['dirty OR OR water', ['cleanWater', 'dirtyAir', 'allThree']],
    ['(dirty OR water) administrator', ['cleanWater']],
  ])('that has nothing on one side is passed over: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it('is a word like any other in lower case', () => {
    expect(find('dirty or water')).toEqual([]);
  });

  it('does not reach past an exclusion to a word it does not stand beside', () => {
    // The word before OR is excluded, so only the one after it is left to require.
    expect(find('clean -air OR water')).toEqual(['cleanWater']);
  });
});

describe('a leading minus', () => {
  it.each([
    ['clean -water', ['cleanAir', 'airClean', 'station', 'heading']],
    ['-water clean', ['cleanAir', 'airClean', 'station', 'heading']],
    ['clean -water -station', ['cleanAir', 'airClean', 'heading']],
    ['clean -"clean air"', ['cleanWater', 'airClean', 'heading']],
    ['air OR water -clean', ['dirtyAir']],
    ['clean −water', ['cleanAir', 'airClean', 'station', 'heading']],
    ['clean –water', ['cleanAir', 'airClean', 'station', 'heading']],
  ])('excludes a term from the whole query: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it('is not read from a dash that belongs to the sentence', () => {
    expect(find('clean — water')).toEqual(['cleanWater', 'allThree']);
    expect(find('clean —water')).toEqual(['cleanWater', 'allThree']);
    expect(find('clean - water')).toEqual(['cleanWater', 'allThree']);
  });
});

describe('a trailing *', () => {
  it.each([
    ['admin*', ['cleanAir', 'cleanWater']],
    ['1395w*', ['physicians', 'numbersApart']],
    ['"clean wat"*', ['cleanWater', 'allThree']],
    ['"clean wat*"', ['cleanWater', 'allThree']],
    ['admin* -water', ['cleanAir']],
    ['wat* OR dirt*', ['cleanWater', 'dirtyAir', 'allThree']],
  ])('finds what starts that way: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  describe('on part of a word whose ending the index drops', () => {
    const endings = indexTexts({
      regulation: 'a regulation of commerce',
      regulate: 'to regulate commerce',
      regulatory: 'regulatory relief',
      regular: 'at regular intervals',
      nationality: 'nationality at birth',
      national: 'a national park',
      environmental: 'environmental quality',
    });

    it.each([
      ['regulat*', ['regulation', 'regulate', 'regulatory']],
      // "nationality" and "national" have one stem, so nothing in the index tells them apart.
      ['nationali*', ['nationality', 'national']],
      ['environmenta*', ['environmental']],
    ])('finds the words that start that way: %s', (query, found) => {
      expect(find(query, endings)).toEqual(found);
    });

    it('finds nothing when no word starts that way', () => {
      // "nationalize" would have the stem of "national".
      expect(find('nationalize*', endings)).toEqual([]);
      expect(find('nationalize* OR regular', endings)).toEqual(['regular']);
      expect(find('regular -nationalize*', endings)).toEqual(['regular']);
      expect(find('"a nationalize"*', endings)).toEqual([]);
    });

    it('expands only the last word of a phrase', () => {
      expect(find('"a regulat"*', endings)).toEqual(['regulation']);
      expect(find('"regulat relief"', endings)).toEqual([]);
      expect(find('regulat* -"regulatory rel"*', endings)).toEqual(['regulation', 'regulate']);
    });

    it('does not find words that start another way', () => {
      expect(find('regulation*', endings)).not.toContain('regular');
    });
  });
});

describe('characters that FTS5 gives a meaning', () => {
  it.each([
    ['clean + air', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['^air clean', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['(clean) (air)', ['cleanAir', 'airClean', 'allThree', 'station']],
    ['NEAR(clean air)', ['station']],
    ['heading : clean air', []],
    ['heading:clean', []],
    ['{heading text} : clean', []],
    ['clean\u0000air', ['cleanAir', 'allThree', 'station']],
    ['clean; DROP TABLE text_fts; --', []],
    ['* clean water', ['cleanWater', 'allThree']],
    ['clean & water', ['cleanWater', 'allThree']],
    ["clean ' water", ['cleanWater', 'allThree']],
    ['§ 1395w-4', ['physicians']],
  ])('are not passed on: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['clean', ['heading']],
    ['clean -water', ['heading']],
    ['clean OR dirty -fuels', []],
    ['"clean fue"*', ['heading']],
  ])('still allow a column filter in front of the whole expression: %s', (query, found) => {
    expect(search(`{heading} : ${translate(query).match}`)).toEqual(found);
  });
});

describe('a query with nothing to look for', () => {
  it.each([
    ['nothing', ''],
    ['spaces', ' \u00a0\u202f\t'],
    ['marks', '§ — *** ()'],
    ['quotation marks', '""'],
    ['one quotation mark', '"'],
    ['operators', 'OR OR'],
    ['a lone minus', '-'],
    ['one exclusion', '-water'],
    ['exclusions', '-water -"clean air" -dirt*'],
    ['exclusions joined with OR', '-water OR -air'],
  ])('is refused: %s', (_what, query) => {
    expect(() => translate(query)).toThrow(
      expect.objectContaining({
        code: JsonRpcErrorCode.ValidationError,
        data: expect.objectContaining({ reason: 'invalid_query' }) as unknown,
      }),
    );
  });
});

describe('a prefix of one or two characters', () => {
  it.each([
    ['a*', 'a*'],
    ['clean wa*', 'wa*'],
    ['"clean w"*', 'w*'],
    ['clean -st*', 'st*'],
    ['clean OR e\u0301e*', 'ée*'],
    ['1395w-4*', '4*'],
  ])('is refused, and named: %s', (query, prefix) => {
    expect(() => translate(query)).toThrow(
      expect.objectContaining({
        code: JsonRpcErrorCode.ValidationError,
        data: expect.objectContaining({ reason: 'invalid_query' }) as unknown,
        message: `The prefix "${prefix}" matches too many words. Give at least 3 characters before the *.`,
      }),
    );
  });
});

describe('what is said about a query', () => {
  it.each([
    ['clean   air', 'clean air', 2],
    ['clean AND air', 'clean air', 2],
    ['“clean air” act', '"clean air" act', 2],
    ['clean air OR water', 'clean air OR water', 2],
    ['clean -water', 'clean -water', 1],
    ['-water clean', 'clean -water', 1],
    ['1395w-4', '"1395w 4"', 1],
    ['regulat*', 'regulat*', 1],
    ['"clean air', 'clean air', 2],
    ['clean Clean CLEAN', 'CLEAN', 1],
    ['OR clean', 'clean', 1],
    ['clean -air OR water', 'clean water -air', 2],
    ['clean "OR" air', 'clean "OR" air', 3],
    ['clean -"AND"', 'clean -"AND"', 1],
    ['clean NOT water', 'clean -water', 1],
    ['NOT water clean', 'clean -water', 1],
    ['clean AND NOT "the air" dirt', 'clean dirt -"the air"', 2],
    ['clean NOT -water', 'clean -water', 1],
    ['clean NOT', 'clean', 1],
    ['clean not water', 'clean not water', 3],
    ['clean "NOT" water', 'clean "NOT" water', 3],
    ['clean "-air"', 'clean air', 2],
    ['"clean*" air', 'clean* air', 2],
    ['"clean wat"* air', '"clean wat"* air', 2],
  ])('shows how %j was read', (query, effectiveQuery, requiredCount) => {
    expect(translate(query)).toMatchObject({ effectiveQuery, requiredCount });
  });

  it.each([
    'clean "OR" air',
    '"AND" clean',
    '"NOT" clean',
    'clean NOT air water',
    'clean -"OR" air',
    'clean "-air"',
    '"clean*" air',
    'air -clean OR water -"the air"',
    '"clean wat"* OR dirt* -"air dir"*',
    '"clean wat*"',
  ])('can be sent again and mean the same: %s', (query) => {
    const { effectiveQuery, match } = translate(query);
    expect(translate(effectiveQuery).match).toBe(match);
  });
});

describe('the number of terms', () => {
  const words = Array.from({ length: 51 }, (_, index) => `word${index}`);
  const long = indexTexts({ all: words.join(' '), last: 'word49', none: 'nothing' });
  const fifty = words.slice(0, 50);
  const excluding = (count: number) =>
    `word49 OR nothing ${words
      .slice(0, count)
      .map((word) => `-${word}`)
      .join(' ')}`;
  const prefixes = (count: number) =>
    Array.from({ length: count }, (_, index) => `abc${index}*`).join(' OR ');

  it.each([
    ['words', fifty.join(' '), ['all']],
    ['alternatives', fifty.join(' OR '), ['all', 'last']],
    ['exclusions', excluding(48), ['last', 'none']],
    ['repeated words', 'word49 '.repeat(3000), ['all', 'last']],
    ['words in one phrase', `"${words.join(' ')}"`, ['all']],
  ])('may be 50: %s', (_what, query, found) => {
    expect(find(query, long)).toEqual(found);
  });

  it.each([
    ['words', words.join(' ')],
    ['alternatives', words.join(' OR ')],
    ['exclusions', excluding(49)],
  ])('may not be 51: %s', (_what, query) => {
    expect(() => translate(query)).toThrowError(
      expect.objectContaining({
        message: 'The query has 51 different terms, and one search takes at most 50.',
        data: expect.objectContaining({ reason: 'invalid_query' }),
      }),
    );
  });

  const TOO_LONG = (count: number) =>
    expect.objectContaining({
      message: `The query has ${count} words, those in phrases included, and one search takes at most 100. Quote a shorter part.`,
      data: expect.objectContaining({ reason: 'invalid_query' }),
    });

  it.each([
    ['one phrase', (count: number) => `"${'of the '.repeat(count).slice(0, count * 7 - 1)}"`, 50],
    ['a word with hyphens', (count: number) => 'a-b-'.repeat(count), 50],
    [
      'several phrases',
      (count: number) =>
        Array.from({ length: count }, (_, at) => `"one two ${at} four"`).join(' OR '),
      25,
    ],
  ])('may be 100 words in %s, and no more', (_what, write, most) => {
    expect(() => translate(write(most))).not.toThrow();
    const over = write(most + 1);
    expect(() => translate(over)).toThrowError(TOO_LONG(most === 25 ? 104 : 102));
  });

  it('counts a repeated phrase once', () => {
    expect(() => translate('"one two three" '.repeat(500))).not.toThrow();
  });

  it('may include ten prefixes, and not eleven', () => {
    expect(() => translate(prefixes(10))).not.toThrow();
    expect(() => translate(prefixes(11))).toThrowError(
      expect.objectContaining({
        message: 'The query has 11 terms that end in *, and one search takes at most 10.',
        data: expect.objectContaining({ reason: 'invalid_query' }),
      }),
    );
  });

  describe('with a prefix', () => {
    // Sixteen words that start with "dis", each with a stem of its own.
    const starts = [...'abcdefghijklmnop'].map((letter) => `dis${letter}ax`);
    const listed = indexTexts({ all: starts.join(' '), one: 'the disaax' });
    const others = (count: number) =>
      Array.from({ length: count }, (_, at) => ` -other${at}`).join('');
    const TOO_WIDE = (count: number) =>
      expect.objectContaining({
        message: `The query has ${count} words with those that its prefixes stand for, and one search takes at most 100. Give more letters before the *.`,
        data: expect.objectContaining({ reason: 'invalid_query' }),
      });

    it('counts each word that the prefix stands for', () => {
      expect(find(`dis* the${others(48)}`, listed)).toEqual(['one']);
      const phrase = (words: number) => `"${'the '.repeat(words - 1)}dis*"`;
      expect(() => translate(phrase(6), listed)).not.toThrow();
      expect(() => translate(phrase(7), listed)).toThrowError(TOO_WIDE(112));
      expect(() => translate(`${phrase(6)} one two three four five`, listed)).toThrowError(
        TOO_WIDE(101),
      );
    });

    it('counts one word where FTS5 finds the prefix by itself', () => {
      const many = Array.from({ length: 200 }, (_, at) => `reg${at}`);
      const search = indexTexts({ all: many.join(' ') });
      expect(find('reg*', search)).toEqual(['all']);
    });
  });
});
