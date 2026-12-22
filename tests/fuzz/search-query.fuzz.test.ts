/**
 * @fileoverview Properties that hold for every search query: FTS5 accepts what it becomes, and it
 * finds what the words say.
 * @module tests/fuzz/search-query.fuzz.test
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { translateQuery } from '@/services/us-code/search-query.js';
import { indexTexts } from '../helpers/text-index.js';
import { countWork } from '../helpers/work-meter.js';

/** Words that are their own stems, so that a document can be checked by looking at it. */
const WORDS = ['tax', 'air', 'land', 'ship', 'bank', '1395w', '4'] as const;

const TEXTS = [
  'tax air land',
  'land air tax ship',
  'ship bank',
  'bank ship tax',
  '1395w 4 tax',
  '4 1395w land',
  'air air bank land',
  'tax',
];
const search = indexTexts(Object.fromEntries(TEXTS.map((text) => [text, text])));

function translate(query: string) {
  try {
    return translateQuery(query, search.words);
  } catch (error) {
    if ((error as { data?: { reason?: string } }).data?.reason === 'invalid_query') return;
    throw error;
  }
}

const SYNTAX = [
  '"',
  '“',
  '-',
  '–',
  '—',
  '*',
  ' ',
  ' OR ',
  ' AND ',
  ' NOT ',
  'NEAR(',
  '(',
  ')',
  '{heading} :',
  ':',
  '^',
  '+',
  '.',
  ',',
  '\\',
  "'",
  '§',
  '\u0000',
  'e\u0301',
  '\ud800',
  ...WORDS,
];
const messy = fc.oneof(
  fc.array(fc.constantFrom(...SYNTAX), { maxLength: 15 }).map((pieces) => pieces.join('')),
  fc.string({ unit: 'binary', maxLength: 40 }),
  fc.string({ unit: 'grapheme', maxLength: 40 }),
);

describe('translateQuery', () => {
  it('turns every string into an expression that FTS5 accepts, or refuses it', () => {
    fc.assert(
      fc.property(messy, (query) => {
        const translated = translate(query);
        if (!translated) return;
        search(translated.match);
        search(`{heading text} : ${translated.match}`);
      }),
      { numRuns: 5000 },
    );
  });

  it('finds the texts that hold a term of each group and none of the excluded', () => {
    const term = fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 });
    const print = (words: readonly string[]) =>
      words.length > 1 ? `"${words.join(' ')}"` : words.join('');
    const query = fc.record({
      groups: fc.array(fc.array(term, { minLength: 1, maxLength: 3 }), {
        minLength: 1,
        maxLength: 3,
      }),
      excluded: fc.array(term, { maxLength: 2 }),
    });
    fc.assert(
      fc.property(query, ({ excluded, groups }) => {
        const holds = (text: string) => (words: readonly string[]) =>
          ` ${text} `.includes(` ${words.join(' ')} `);
        const expected = TEXTS.filter(
          (text) => groups.every((group) => group.some(holds(text))) && !excluded.some(holds(text)),
        );
        const written = [
          ...groups.map((group) => group.map(print).join(' OR ')),
          ...excluded.map((words) => `-${print(words)}`),
        ].join(' ');
        const { effectiveQuery, match } = translateQuery(written, search.words);
        expect(search(match)).toEqual(expected);
        expect(translateQuery(effectiveQuery, search.words).match).toBe(match);
      }),
      { numRuns: 2000 },
    );
  });

  it('takes work in proportion to the length of the query', () => {
    const piece = fc
      .array(fc.constantFrom(...SYNTAX), { minLength: 1, maxLength: 4 })
      .map((pieces) => pieces.join(''));
    fc.assert(
      fc.property(piece, piece, (head, repeated) => {
        const work = (length: number) =>
          countWork(() =>
            translate(`${head}${repeated.repeat(Math.ceil(length / repeated.length))}`),
          );
        expect(work(1000)).toBeLessThanOrEqual(work(250) * 6 + 1000);
      }),
      { numRuns: 100 },
    );
  });
});
