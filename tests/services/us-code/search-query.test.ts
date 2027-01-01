/**
 * @fileoverview Tests for the translation of a caller's words. Every query runs against a real FTS5
 * table, since only FTS5 can say whether an expression is valid and what it finds.
 * @module tests/services/us-code/search-query.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { parseQuery } from '@/services/us-code/query-syntax.js';
import { translateQuery } from '@/services/us-code/search-query.js';
import { indexTexts } from '../../helpers/text-index.js';
import { countWork } from '../../helpers/work-meter.js';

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
  const spellings = indexTexts({
    joined: 'nonprofit hospital',
    split: 'non-profit hospital',
    workers: 'workers compensation',
    literal: "worker's compensation",
    release: 'release',
    resign: 'resign',
    care: 'health care',
  });
  it.each([
    ['non-profit hospital', ['joined', 'split']],
    ['(non‐profit hospital) OR (worker’s compensation)', ['joined', 'split', 'workers', 'literal']],
    ["worker's compensation", ['workers', 'literal']],
    ['"non-profit" hospital', ['split']],
    ['"non-profit" non-profit', ['split']],
    ['non-profit OR "non-profit"', ['joined', 'split']],
    ['non-profit, hospital', ['joined', 'split']],
    ['non-profit -(worker’s)', ['joined', 'split']],
    ['compensation -worker’s', ['workers']],
    ['compensation NOT (worker’s compensation)', ['workers']],
    ['re-sign OR re-lease OR healthcare', []],
  ])('reads spelling variants and replays %s', (query, expected) => {
    expect(find(query, spellings)).toEqual(expected);
    const first = translate(query, spellings);
    expect(translate(first.effectiveQuery, spellings).effectiveQuery).toBe(first.effectiveQuery);
    expect(translate(first.effectiveQuery, spellings).match).toBe(first.match);
  });
  it('keeps a full query within the word budget', () => {
    const full = `non-profit "${'word '.repeat(98)}"`;
    expect(translate(full).match).not.toContain('"nonprofit"');
    expect(translate(full.replace('word ', '')).match).toContain('"nonprofit"');
  });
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

describe('parentheses', () => {
  it.each([
    ['(dirty) OR (clean water)', ['cleanWater', 'dirtyAir', 'allThree']],
    ['(clean water) OR dirty', ['cleanWater', 'dirtyAir', 'allThree']],
    ['(air dirty) OR (clean water)', ['cleanWater', 'dirtyAir', 'allThree']],
    ['dirty OR (clean AND water)', ['cleanWater', 'dirtyAir', 'allThree']],
    ['dirty OR ("clean water" land)', ['dirtyAir', 'allThree']],
    ['dirty OR (clean (water OR land))', ['cleanWater', 'dirtyAir', 'allThree']],
    ['dirty OR ((clean (water)) land) OR station', ['dirtyAir', 'allThree', 'station']],
    ['administrator ((air dirty) OR (clean water))', ['cleanWater']],
  ])('make one thing of the words between them: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['clean -(air water)', ['cleanAir', 'cleanWater', 'airClean', 'station', 'heading']],
    ['clean NOT (air water)', ['cleanAir', 'cleanWater', 'airClean', 'station', 'heading']],
    ['clean -(air OR water)', ['heading']],
    ['clean -((air administrator) OR water)', ['airClean', 'station', 'heading']],
    ['clean -(water -land)', ['cleanAir', 'airClean', 'allThree', 'station', 'heading']],
  ])('can be excluded as one thing: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['(-water) clean', ['cleanAir', 'airClean', 'station', 'heading']],
    ['(NOT water) clean', ['cleanAir', 'airClean', 'station', 'heading']],
    ['dirty OR (clean -water)', ['cleanAir', 'dirtyAir', 'airClean', 'station', 'heading']],
    ['clean (air -station) -water', ['cleanAir', 'airClean']],
    // Not without water.
    ['clean -(-water)', ['cleanWater', 'allThree']],
    ['clean -(-water -station)', ['cleanWater', 'allThree', 'station']],
  ])('hold what is excluded inside them: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['(admin*) clean', ['cleanAir', 'cleanWater']],
    ['dirty OR (wat* land)', ['dirtyAir', 'allThree']],
    ['(admin)* water', ['cleanWater']],
    ['dirty OR (clean wat)*', ['cleanWater', 'dirtyAir', 'allThree']],
    ['("clean wat")*', ['cleanWater', 'allThree']],
  ])('leave a star with its word: %s', (query, found) => {
    expect(find(query)).toEqual(found);
  });

  it.each([
    ['dirty OR(clean water)', ['cleanWater', 'dirtyAir', 'allThree']],
    ['clean NOT(air water)', ['cleanAir', 'cleanWater', 'airClean', 'station', 'heading']],
    ['(clean water)OR dirty', ['cleanWater', 'dirtyAir', 'allThree']],
    ['(dirty OR water)(clean OR fumes)', ['cleanWater', 'dirtyAir', 'allThree']],
    ['(water)(clean land)', ['allThree']],
    ['dirty OR ( clean water )', ['cleanWater', 'dirtyAir', 'allThree']],
    ['dirty OR (clean water)-land', ['cleanWater', 'dirtyAir']],
    ['clean \u{2212}(air water)', ['cleanAir', 'cleanWater', 'airClean', 'station', 'heading']],
    ['[(clean water) OR dirty]', ['cleanWater', 'dirtyAir', 'allThree']],
  ])('need no space around them: %s', (query, found) => {
    expect(find(query)).toEqual(found);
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
    ['an exclusion in parentheses', '(-water)'],
    ['an excluded group', '-(clean water)'],
    ['exclusions in groups', '(-water -air) NOT (clean -land)'],
    ['empty parentheses', '() -(( ))'],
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
    ['(ab*)', 'ab*'],
    ['clean OR (dirty ab*)', 'ab*'],
    ['clean (ab)*', 'ab*'],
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
    ['(clean) OR (dirty air)', 'clean OR (dirty air)', 2],
    ['clean -(dirty air)', 'clean -(dirty air)', 1],
    ['clean OR (dirty air -(land water))', 'clean OR (dirty air -(land water))', 2],
    // Groups that change nothing.
    ['(clean OR dirty) air', 'clean OR dirty air', 2],
    ['Clean Air Act (CAA)', 'Clean Air Act CAA', 4],
    ['(clean air) (land water)', 'clean air land water', 4],
    ['((clean OR (dirty)) OR air)', 'clean OR dirty OR air', 1],
    ['clean OR (air air)', 'clean OR air', 1],
    ['(clean air) OR (clean air)', 'clean air', 2],
    ['clean -(air OR water)', 'clean -air -water', 1],
    ['clean () air', 'clean air', 2],
    ['clean OR () air', 'clean OR air', 1],
    ['(clean NOT) air', 'clean air', 2],
    ['(clean OR) air', 'clean air', 2],
    ['clean OR (-water) air', 'clean air -water', 2],
    // Part of a word.
    ['501(c)(3)', '"501 c 3"', 1],
    ['charity OR 501(c)(3)', 'charity OR "501 c 3"', 1],
    ['(c)(3)', '"c 3"', 1],
    ['employee(s)', '"employee s"', 1],
    ['(re)-entry', '"re entry"', 1],
    ['(state)\u{2019}s', '"state s"', 1],
    ['(a)-(c)', '"a c"', 1],
    ['clean-(air water)', '"clean air" water', 2],
    ['"section 1(a) or (b)"', '"section 1 a or b"', 1],
    ['"(clean air)" OR water', '"clean air" OR water', 1],
    // Without a partner.
    ['(clean air', 'clean air', 2],
    ['clean air)', 'clean air', 2],
    ['clean) OR (dirty air', 'clean OR dirty air', 2],
    ['(clean -(water air', 'clean air -water', 2],
    ['(-water clean', 'clean -water', 1],
    ['wate*) clean', 'wate* clean', 2],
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
    'air OR (clean -water "the air") -(dirty OR (land water))',
    '((clean "NOT") OR "OR" (dirty)) OR (air wat*)',
    '-(clean (air OR water)) dirty',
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

  describe('in groups', () => {
    /** `(word0 word1) OR (word0 word2) OR \u{2026}`. */
    const sharing = (groups: number, shared = 'word0') =>
      Array.from({ length: groups }, (_, at) => `(${shared} word${at + 1})`).join(' OR ');

    it('counts every word of them', () => {
      expect(() => translate(`other -(${fifty.join(' ')})`)).toThrowError(
        expect.objectContaining({
          message: 'The query has 51 different terms, and one search takes at most 50.',
        }),
      );
      expect(find(`(${fifty.slice(1).join(' ')}) OR nothing`, long)).toEqual(['all', 'none']);
    });

    it('counts a term once that several groups have', () => {
      expect(find(sharing(49), long)).toEqual(['all']);
      expect(find(`(${fifty.join(' ')}) OR word49`, long)).toEqual(['all', 'last']);
      expect(() => translate(sharing(49, '"one two three four five"'))).not.toThrow();
    });

    it('counts a group that is there twice once, and one that dissolves as its words', () => {
      expect(() =>
        translate(`(${words.slice(0, 40).join(' ')}) OR other `.repeat(9)),
      ).not.toThrow();
      expect(() => translate(`(${fifty.join(' ')}) (${fifty.join(' ')})`)).not.toThrow();
    });

    it('counts the different prefixes', () => {
      expect(() => translate(sharing(11, 'abc*'))).not.toThrow();
      expect(() => translate(`(${prefixes(6)}) OR (other (${prefixes(11)}))`)).toThrowError(
        expect.objectContaining({
          message: 'The query has 11 terms that end in *, and one search takes at most 10.',
        }),
      );
    });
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

    it('counts them once when several groups have the prefix', () => {
      const groups = Array.from({ length: 40 }, (_, at) => `(dis* one${at})`).join(' OR ');
      expect(find(`${groups} OR (dis* the)`, listed)).toEqual(['one']);
    });

    it('counts one word where FTS5 finds the prefix by itself', () => {
      const many = Array.from({ length: 200 }, (_, at) => `reg${at}`);
      const search = indexTexts({ all: many.join(' ') });
      expect(find('reg*', search)).toEqual(['all']);
    });
  });
});

describe('a query that repeats its terms', () => {
  /** Different pairs of `count` words. */
  const pairsOf = (count: number): (readonly [string, string])[] =>
    Array.from({ length: count }, (_, a) =>
      Array.from({ length: count - a - 1 }, (_, b) => [`w${a}`, `w${a + b + 1}`] as const),
    ).flat();
  const flat = (pairs: number): string =>
    pairsOf(40)
      .slice(0, pairs)
      .map(([a, b]) => `${a} OR ${b}`)
      .join(' ');
  const grouped = (pairs: number): string =>
    pairsOf(40)
      .slice(0, pairs)
      .map(([a, b]) => `(${a} ${b})`)
      .join(' OR ');
  const index = indexTexts({
    both: 'w0 w1',
    first: 'w0',
    most: Array.from({ length: 39 }, (_, at) => `w${at + 1}`).join(' '),
    none: 'other',
  });

  it.each([
    ['without parentheses', flat],
    ['in groups', grouped],
  ])('is ranked by the query itself up to 50 of them, %s', (_, write) => {
    expect(translate(write(25)).ranking).toBeUndefined();
    expect(translate(write(26)).ranking).toBeDefined();
  });

  it('is ranked by each of its terms once, whatever their number', () => {
    const once = Array.from({ length: 40 }, (_, at) => `"w${at}"`).join(' OR ');
    expect(translate(flat(500)).ranking).toBe(`(${once})`);
    expect(translate(grouped(500)).ranking).toBe(`(${once})`);
  });

  it('is not ranked by what it excludes', () => {
    const { ranking } = translate(`${flat(30)} -gone -(w0 lost)`);
    expect(ranking).toContain('"w0"');
    expect(ranking).not.toMatch(/gone|lost/);
  });

  it('finds what it asks for, and no more', () => {
    expect(find(flat(39), index)).toEqual(['both', 'first', 'most']);
    expect(find(flat(40), index)).toEqual(['both', 'most']);
    expect(find(grouped(39), index)).toEqual(['both']);
    expect(find(grouped(500), index)).toEqual(['both', 'most']);
  });

  it.each([
    ['without parentheses', flat],
    ['in groups', grouped],
  ])('may be 1,000 words long, and no longer, %s', (_, write) => {
    expect(() => find(write(500))).not.toThrow();
    expect(() => translate(write(501))).toThrowError(
      expect.objectContaining({
        code: JsonRpcErrorCode.ValidationError,
        data: expect.objectContaining({ reason: 'invalid_query' }),
        message:
          'The query has 1002 words with those it repeats, and one search takes at most 1000.',
      }),
    );
  });

  describe('in groups inside groups', () => {
    let used = 0;
    const word = () => `w${used++ % 40}`;
    const chain = (depth: number): string =>
      depth === 0 ? word() : `(${word()} -${chain(depth - 1)})`;
    /** Each group is the last of several that are as deep, so that FTS5 holds most of them open. */
    const bushy = (depth: number): string =>
      `${word()} OR ${chain(depth)} ${chain(depth)} OR ${depth === 0 ? word() : `(${bushy(depth - 1)})`} -${word()}`;

    it('stays within what the parser of FTS5 holds, 12 deep', () => {
      expect(() => find(bushy(12))).not.toThrow();
      expect(() => search(translate(bushy(12)).ranking ?? '')).not.toThrow();
    });

    it('is refused deeper than that', () => {
      expect(() => translate(bushy(13))).toThrowError(
        expect.objectContaining({
          data: expect.objectContaining({ reason: 'invalid_query' }),
          message: expect.stringMatching(
            /^The query has \d{3} terms in groups 13 deep\. One search takes at most 50 terms there, or groups at most 12 deep\.$/,
          ),
        }),
      );
    });
  });
});

describe('groups inside groups', () => {
  const numbered = Array.from({ length: 20 }, (_, at) => `w${at}`);
  /** Groups that stand this deep, around the words in the middle. */
  const nest = (depth: number, before: string, after = '', middle = 'x y') =>
    `${Array.from({ length: depth }, (_, at) => before.replaceAll('#', String(at))).join('')}${middle}${`${after})`.repeat(depth)}`;

  it('are read 20 deep, one of two inside each other', () => {
    // Each level excludes the texts of the next, so every parenthesis changes what is found.
    const texts = Array.from({ length: 22 }, (_, at) =>
      Array.from({ length: at }, (_, word) => `w${word}`).join(' '),
    );
    const levels = indexTexts(Object.fromEntries(texts.map((text, at) => [`to${at}`, text])));
    const query = nest(20, 'w# -(', '', 'w20');
    expect(parseQuery(query).hasDeepGroups).toBe(false);
    expect(find(query, levels)).toEqual([
      'to1',
      'to3',
      'to5',
      'to7',
      'to9',
      'to11',
      'to13',
      'to15',
      'to17',
      'to19',
      'to21',
    ]);
    expect(translate(translate(query).effectiveQuery)).toEqual(translate(query));
  });

  it('are left out deeper than that', () => {
    const excluding = nest(21, 'w# -(');
    expect(parseQuery(excluding).hasDeepGroups).toBe(true);
    // The minus stays with the first word behind it.
    expect(translate(excluding).effectiveQuery).toBe(nest(20, 'w# -(', '', 'w20 y -x'));
    const joining = nest(21, 'w# u# OR (');
    expect(parseQuery(joining).hasDeepGroups).toBe(true);
    expect(translate(nest(21, 'w# OR (')).effectiveQuery).toBe(
      `${numbered.join(' OR ')} OR (w20 OR x y)`,
    );
  });

  it.each([
    ['one word', `${'('.repeat(30)}clean${')'.repeat(30)}`, 'clean'],
    ['an excluded word', `air ${'('.repeat(30)}-clean${')'.repeat(30)}`, 'air -clean'],
    ['a citation', nest(20, 'w# (', '', '501(c)(3)'), `${numbered.join(' ')} "501 c 3"`],
    ['groups beside each other', '(clean air) OR '.repeat(30), 'clean air'],
  ])('are not deep around %s', (_, query, effectiveQuery) => {
    expect(parseQuery(query).hasDeepGroups).toBe(false);
    expect(translate(query).effectiveQuery).toBe(effectiveQuery);
  });

  it('stay within what the parser of FTS5 holds, at every cap', () => {
    const rest = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, at) => `v${from + at}`);
    for (const query of [
      nest(20, 'w# -(', '', `x -(${rest(0, 9).join(' ')})`),
      nest(20, 'w# OR (', ' -u#'),
      `${nest(16, 'w# -(', '', 'x -((a b) OR (c -(d e) -(f g)) OR (h -(i j) -(k -(l m))))')}`,
      nest(10, 'w# u# OR (y# -(', ')', 'x -disa* -disb* -disc*'),
      nest(19, 'w# -(', '', '(admin* fue* wat*) OR (stat* phys* -sect*) OR (vehic* fleet*)'),
    ]) {
      expect(() => find(query)).not.toThrow();
      expect(() => search(`{heading text} : ${translate(query).match}`)).not.toThrow();
    }
  });
});

describe('a word that upper case would make an operator', () => {
  const operatorWords = (query: string) => [...parseQuery(query).operatorWords].toSorted();

  it.each([
    ['clean or dirty', ['or']],
    ['clean Or dirty', ['or']],
    ['clean oR dirty', ['or']],
    ['clean air or dirty water', ['or']],
    ['clean or dirty or wet', ['or']],
    ['(clean air) or (dirty water)', ['or']],
    ['(clean or dirty) water', ['or']],
    ['"clean air" or "dirty water"', ['or']],
    ['clean or dirt*', ['or']],
    ['water -(clean or dirty)', ['or']],
    ['clean OR dirty or wet', ['or']],
    ['clean or ((dirty -wet))', ['or']],
    ['fire not smoke', ['not']],
    ['fire Not smoke', ['not']],
    ['not smoke', ['not']],
    ['fire not (smoke ash)', ['not']],
    ['fire not "smoke alarm"', ['not']],
    ['fire (heat not smoke)', ['not']],
    ['whether or not smoke', ['not', 'or']],
    ['fire or not', ['or']],
    ['fire or smoke not ash', ['not', 'or']],
  ])('is found in %s', (query, expected) => {
    expect(operatorWords(query)).toEqual(expected);
  });

  it.each([
    'clean OR dirty',
    'fire NOT smoke',
    'clean and dirty',
    '"clean or dirty"',
    '"fire not smoke"',
    'clean "or" dirty',
    'fire "not" smoke',
    'clean or',
    'or clean',
    'fire not',
    'or',
    'not',
    'and/or',
    'clean and/or dirty',
    'clean, or, dirty',
    'either-or choices',
    'clean -or dirty',
    'fire NOT not smoke',
    'clean OR or dirty',
    'clean or OR dirty',
    'clean or -dirty',
    'clean or NOT dirty',
    '-clean or dirty',
    'clean or (-dirty)',
    '(clean or) dirty',
    'clean (or dirty)',
    '(fire not) smoke',
    'oregon nothing order',
  ])('is not found in %s', (query) => {
    expect(operatorWords(query)).toEqual([]);
  });

  it('is searched as a word', () => {
    const texts = indexTexts({
      both: 'Clean or dirty, but not wet.',
      one: 'Clean and dirty.',
      other: 'Dirty.',
    });
    expect(find('clean or dirty', texts)).toEqual(['both']);
    expect(find('clean OR dirty', texts)).toEqual(['both', 'one', 'other']);
    expect(find('dirty not wet', texts)).toEqual(['both']);
    expect(find('dirty NOT wet', texts)).toEqual(['one', 'other']);
    expect(translate('clean or dirty').effectiveQuery).toBe('clean or dirty');
  });
});

describe('a quotation mark without a partner', () => {
  it.each([
    '"clean air',
    '\u{201c}clean air',
    'clean air"',
    'clean\u{201d} air',
    '"clean air" "water',
    '\u{ab}clean air',
    '"',
    'clean " air',
  ])('is noticed in %s', (query) => {
    expect(parseQuery(query).hasLoneMark).toBe(true);
  });

  it.each([
    'clean air',
    '"clean air"',
    '\u{201c}clean air\u{201d}',
    '\u{ab}clean\u{bb} "air"',
    '"clean\u{201d} air',
    '""',
    'physicians\u{2019} services',
    "the 'clean air",
  ])('is not in %s', (query) => {
    expect(parseQuery(query).hasLoneMark).toBe(false);
  });
});

describe('a query of nothing but words and phrases that must appear', () => {
  it.each([
    'clean',
    'clean air',
    '"clean air"',
    '"clean" air',
    'clean AND air',
    '((clean air))',
    '(clean) (air)',
    'clean clean',
    '1395w-4',
    'clean or air',
    'clean -',
    'clean *',
    `${'('.repeat(25)}clean air${')'.repeat(25)}`,
  ])('is %s', (query) => {
    expect(translate(query).isPlain).toBe(true);
  });

  it.each([
    'clean OR air',
    'clean -air',
    'clean NOT air',
    'clean*',
    '"clean air"*',
    '(clean air) OR water',
    'water (clean OR air)',
    'water -(clean air)',
    '(clean)*',
  ])('is not %s', (query) => {
    expect(translate(query).isPlain).toBe(false);
  });
});

describe('the work of reading a query', () => {
  const nested = (open: string, close: string) => (length: number) => {
    const depth = Math.floor(length / (open.length + close.length));
    return `${open.repeat(depth)}a${close.repeat(depth)}`;
  };
  const repeated =
    (unit: string, before = '', after = '') =>
    (length: number) =>
      `${before}${unit.repeat(Math.floor(length / unit.length))}${after}`;

  it.each([
    ['parentheses that open and never close', repeated('(')],
    ['parentheses that close and never open', repeated(')')],
    ['groups inside groups', nested('(aa OR (bb ', '))')],
    ['excluded groups inside groups', nested('-(aa ', ')')],
    ['parentheses inside parentheses', nested('(', ')')],
    ['stars behind parentheses', nested('(', ')*')],
    ['groups beside each other', repeated('x OR (aa bb) ')],
    ['groups that touch', repeated('(aa bb)')],
    ['labels behind a word', repeated('(a)', 'x')],
    ['labels with punctuation between them', repeated('(a),,,,')],
    ['punctuation behind a label', repeated(',', '(a)', '(b)')],
    ['one long word', repeated('a', '(')],
    ['one long line that ends in a break', repeated('a ', '(', '\n)')],
    ['breaks', repeated('\n', '(a', ')')],
    ['quotation marks in groups', repeated('("a b") OR ')],
    ['quotation marks that never close', repeated('("a ', '"')],
    ['operators in front of parentheses', repeated('OR(')],
    ['minus signs in front of parentheses', repeated('-(')],
    ['minus signs', repeated('-', '(', '(')],
    ['words like operators', repeated('or not ')],
    ['words like operators in groups', repeated('(a or b) not ')],
  ])('grows with its length: %s', (_, write) => {
    const work = (length: number) => countWork(() => parseQuery(write(length)));
    // Sixteen times the text.
    expect(work(80_000)).toBeLessThanOrEqual(work(5_000) * 16 * 1.2);
  });
});
