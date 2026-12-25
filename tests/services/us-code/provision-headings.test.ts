/**
 * @fileoverview Tests for finding provisions by their heading: what counts in one, what does not, and
 * that the table is read once.
 * @module tests/services/us-code/provision-headings.test
 */

import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IndexReader } from '@/services/us-code/index-reader.js';
import { ProvisionHeadings } from '@/services/us-code/provision-headings.js';
import { TABLES } from '@/services/us-code/schema.js';

/** Headings as OLRC prints them, by the id of their unit. */
const PRINTED: readonly [heading: string, status?: string][] = [
  ['Definitions'],
  ['Article 1. Definitions'],
  ['Art. 81. Conspiracy'],
  ['Conspiracy to commit offense or to defraud United States'],
  ['“Vessel” as including all means of water transportation'],
  ['Rule making'],
  ['Rulemaking'],
  ['Hawaiʻi Volcanoes National Park'],
  ['Repealed. Pub. L. 90–351, title I, § 1301', 'repealed'],
  [''],
  ['2-percent floor on miscellaneous itemized deductions'],
  ['Definitions', 'omitted'],
  ['DEFINITIONS'],
];

function readHeadings(): { readonly all: () => number; readonly headings: ProvisionHeadings } {
  const db = new DatabaseSync(':memory:');
  db.exec(TABLES);
  const insert = db.prepare(
    "INSERT INTO units(id, key, title, kind, heading, status, depth, last, section_count, note_count) VALUES(?, ?, '1', 'section', ?, ?, 1, ?, 0, 0)",
  );
  for (const [at, [heading, status]] of PRINTED.entries()) {
    insert.run(at + 1, `/us/usc/t1/s${at + 1}`, heading, status ?? null, at + 1);
  }
  const reader = new IndexReader(db);
  const all = vi.spyOn(reader, 'all');
  return { headings: new ProvisionHeadings(reader), all: () => all.mock.calls.length };
}

afterEach(() => vi.restoreAllMocks());

describe('the provisions with a heading', () => {
  const { headings } = readHeadings();

  it.each([
    ['Definitions', [1, 2, 13]],
    ['definitions.', [1, 2, 13]],
    ['«DEFINITIONS»', [1, 2, 13]],
    ['Article 1. Definitions', [2]],
    ['Conspiracy', [3]],
    ['Art. 81. Conspiracy', [3]],
    ['art 81 conspiracy', [3]],
    ['"Vessel" as including all means of water transportation', [5]],
    ['rulemaking', [6, 7]],
    ['rule-making', [6, 7]],
    ['Rule making', [6, 7]],
    ['Hawaii Volcanoes National Park', [8]],
    ['2 percent floor on miscellaneous itemized deductions', [11]],
  ])('%s are those with its letters and digits', (words, expected) => {
    expect(headings.find(words)).toEqual(expected);
  });

  it.each([
    ['another ending', 'Definition'],
    ['the start of one', 'Conspiracy to commit offense'],
    ['a word more', 'Definitions of terms'],
    ['other words', 'Conspiracy to commit offense and to defraud United States'],
    ['words in another order', 'making rule'],
    ['another number', '3-percent floor on miscellaneous itemized deductions'],
    ['the article alone', 'Art. 81.'],
    ['the number of another article', 'Art. 82. Conspiracy'],
    ['the words of a placeholder', 'Repealed. Pub. L. 90–351, title I, § 1301'],
    ['no letter or digit', '§ — ()'],
    ['nothing that counts', 'ʻ'],
  ])('are none for %s', (_, words) => {
    expect(headings.find(words)).toEqual([]);
  });

  it('are read from the index once, when the first is asked for', () => {
    const { all, headings: fresh } = readHeadings();
    expect(all()).toBe(0);
    expect(fresh.find('§')).toEqual([]);
    expect(all()).toBe(0);
    fresh.find('Definitions');
    fresh.find('Nowhere');
    fresh.find('Conspiracy');
    expect(all()).toBe(1);
  });

  it('are looked up by words with at most 30 marks on a letter', () => {
    headings.find('Definitions');
    const normalize = vi.spyOn(String.prototype, 'normalize');
    expect(headings.find(`Definitions${'\u{301}\u{316}'.repeat(5000)}`)).toEqual([1, 2, 13]);
    const composed = normalize.mock.contexts.map(String);
    expect(composed.some((text) => text.startsWith('Definitions'))).toBe(true);
    expect(composed.filter((text) => /\p{M}{31}/u.test(text))).toEqual([]);
  });
});
