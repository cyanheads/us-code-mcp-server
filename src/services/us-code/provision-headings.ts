/**
 * @fileoverview Finds the provisions that have a heading.
 * @module services/us-code/provision-headings
 */

import { foldHeading } from './citation/match-heading.js';
import { withoutArticle } from './citation/military-code.js';
import { composeText } from './compose-text.js';
import type { IndexReader } from './index-reader.js';

/**
 * The headings of one index, without those of placeholders. They are read once, when one is asked
 * for.
 */
export class ProvisionHeadings {
  readonly #reader: IndexReader;
  /** Ids of units by what counts in their heading, with and without the article it prints. */
  #units: ReadonlyMap<string, readonly number[]> | undefined;

  constructor(reader: IndexReader) {
    this.#reader = reader;
  }

  /** Ids of the units whose heading is the given words, in document order. */
  find(words: string): readonly number[] {
    const letters = foldHeading(composeText(words));
    if (letters === '') return [];
    this.#units ??= this.#read();
    return this.#units.get(letters) ?? [];
  }

  #read(): ReadonlyMap<string, readonly number[]> {
    const units = new Map<string, number[]>();
    const rows = this.#reader.all<{ heading: string; id: number }>(
      'SELECT id, heading FROM units WHERE status IS NULL ORDER BY id',
    );
    for (const { heading, id } of rows) {
      const bare = withoutArticle(heading);
      for (const form of bare === heading ? [heading] : [heading, bare]) {
        const letters = foldHeading(form);
        const same = units.get(letters);
        if (same) same.push(id);
        else units.set(letters, [id]);
      }
    }
    return units;
  }
}
