/**
 * @fileoverview Weighs the words that a search marked by how rare they are among the texts searched:
 * `perjury` says why a provision was found, and `the` does not.
 * @module services/us-code/word-weight
 */

import type { IndexReader } from './index-reader.js';
import { TOKEN } from './query-syntax.js';
import type { Weigher, WordWeight } from './search-snippet.js';
import type { StoredWordList } from './word-list.js';

/** The search indexes whose hits come with a snippet. */
type SnippetTable = 'note_fts' | 'text_fts';

/** The weights of words in one index. */
export class WordWeights {
  readonly #reader: IndexReader;
  readonly #rowCounts = new Map<SnippetTable, number>();
  readonly #words: StoredWordList;

  constructor(reader: IndexReader, words: StoredWordList) {
    this.#reader = reader;
    this.#words = words;
  }

  /** Rows of a search index. The first call also makes the table that counts those with a stem. */
  #rowCount(table: SnippetTable): number {
    let rowCount = this.#rowCounts.get(table);
    if (rowCount === undefined) {
      this.#reader.exec(
        `CREATE VIRTUAL TABLE IF NOT EXISTS temp.${table}_stems USING fts5vocab(main, ${table}, row)`,
      );
      rowCount = this.#reader.count(`SELECT count(*) AS total FROM ${table}_docsize`);
      this.#rowCounts.set(table, rowCount);
    }
    return rowCount;
  }

  /**
   * Makes the weigher for one page of hits, which looks each word up once. The weight is
   * `ln((N + 1) / d)`, where `d` of the `N` rows have the stem in their text or heading. A phrase
   * weighs as its rarest word.
   */
  weigher(table: SnippetTable): Weigher {
    const rowCount = this.#rowCount(table);
    const known = new Map<string, WordWeight>();
    const weighStem = (stem: string): number => {
      const withStem = this.#reader.count(
        `SELECT doc AS total FROM temp.${table}_stems WHERE term = ?`,
        stem,
      );
      return Math.log((rowCount + 1) / Math.max(withStem, 1));
    };
    return (match) => {
      const text = match.toLowerCase();
      let weight = known.get(text);
      if (!weight) {
        const stems = (text.match(TOKEN) ?? []).map((word) => this.#words.stemOf(word));
        weight = { stem: stems.join(' '), weight: Math.max(0, ...stems.map(weighStem)) };
        known.set(text, weight);
      }
      return weight;
    };
  }
}
