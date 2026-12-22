/**
 * @fileoverview Tests for the list of words that prefixes are looked up in.
 * @module tests/services/us-code/word-list.test
 */

import { describe, expect, it } from 'vitest';
import { indexTexts } from '../../helpers/text-index.js';

const { words } = indexTexts({
  heading: ['Regulations', 'The Secretary shall regulate; REGULATORY relief at regular intervals.'],
  accents: 'The café in Ñuñoa, a résumé, and Ёлка by the Елка.',
  numbers: 'Section 1395w–4 and section 1395ww.',
});
const starts = (prefix: string): string[] =>
  words
    .termsForPrefix(prefix)
    .map(({ isPrefix, word }) => `${word}${isPrefix ? '*' : ''}`)
    .toSorted();

describe('termsForPrefix', () => {
  it('gives one word for each stem', () => {
    // "regulations" and "regulate" have the stem `regul`.
    expect(starts('regul')).toEqual(['regular', 'regulate', 'regulatory']);
    expect(starts('regulat')).toEqual(['regulate', 'regulatory']);
    expect(starts('regulati')).toEqual(['regulations']);
  });

  it.each([
    ['REGULATO', ['regulatory']],
    ['1395w', ['1395w', '1395ww']],
    ['café', ['cafe']],
    ['CAFE\u0301', ['cafe']],
    ['ñuñ', ['nunoa']],
    ['Ёл', ['ёлка']],
    ['ел', ['елка']],
  ])('reads %s as the search indexes do', (prefix, found) => {
    expect(starts(prefix)).toEqual(found);
  });

  it.each(['xyz', 'regulatoryx', '%', '\u{10ffff}'])('gives nothing for %j', (prefix) => {
    expect(starts(prefix)).toEqual([]);
  });
});

describe('a prefix of many words', () => {
  const letters = [...'abcdefghijklmnopqrstuvwxyz'];
  const many = (start: string) => letters.map((letter) => `${start}${letter}k`).join(' ');
  // The index would stem `dis*` to `di`, and it holds "may" as `mai`.
  const search = indexTexts({
    con: many('con'),
    dis: many('dis'),
    di: 'di',
    mai: many('mai'),
    may: 'may',
  });
  const terms = (prefix: string) => search.words.termsForPrefix(prefix);
  const find = (prefix: string) =>
    search(
      terms(prefix)
        .map(({ isPrefix, word }) => `"${word}"${isPrefix ? '*' : ''}`)
        .join(' OR '),
    );

  it('is left to the search index', () => {
    expect(terms('con')).toEqual([{ word: 'con', isPrefix: true }]);
    expect(find('con')).toEqual(['con']);
  });

  it.each([
    ['dis', ['dis']],
    ['mai', ['mai']],
  ])('is split where the index would read %s as another stem', (prefix, found) => {
    expect(find(prefix)).toEqual(found);
  });
});
