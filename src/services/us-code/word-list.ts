/**
 * @fileoverview The words the search indexes hold, as they are written. The indexes keep only stems
 * (`regul` for "regulation"), which a prefix such as `regulat*` cannot find.
 * @module services/us-code/word-list
 */

import type { DatabaseSync } from 'node:sqlite';
import type { IndexReader } from './index-reader.js';
import { STEMMING_TOKENIZER, WORD_TOKENIZER } from './schema.js';

/** One term of the search that a prefix becomes. */
export interface PrefixTerm {
  /** Whether FTS5 is to match every stem that starts this way. */
  readonly isPrefix: boolean;
  readonly word: string;
}

/** Looks words up by how they start. */
export interface WordList {
  /**
   * Terms that together find each word with this start and no other, apart from words that share a
   * stem with one. Empty when no word starts that way. Case and diacritics are ignored as the search
   * indexes ignore them.
   */
  termsForPrefix(prefix: string): readonly PrefixTerm[];
}

/** Up to this many stems, a prefix is written out as its words. */
const FEW_STEMS = 20;
/** No word holds the last code point, and text compares by its UTF-8 bytes. */
const LAST = '\u{10ffff}';

/** Memory for collecting words. The default of 1 MB makes FTS5 write and merge much more often. */
const COLLECTING_BYTES = 64 * 1024 * 1024;

/**
 * Fills the `words` table. SQLite's own tokenizer splits, folds, and stems the words, so the list
 * agrees with the search indexes on every character.
 *
 * @param sources queries that select `id`, a different integer for each row, and `words`, the text.
 */
export function buildWordList(db: DatabaseSync, sources: readonly string[]): void {
  db.exec(`
CREATE VIRTUAL TABLE temp.word_texts USING fts5(words, content='', columnsize=0, detail=none, tokenize='${WORD_TOKENIZER}');
CREATE VIRTUAL TABLE temp.word_terms USING fts5vocab(temp, word_texts, row);
INSERT INTO temp.word_texts(word_texts, rank) VALUES('hashsize', ${COLLECTING_BYTES});
CREATE TEMP TABLE distinct_words(id INTEGER PRIMARY KEY, word TEXT NOT NULL);
CREATE VIRTUAL TABLE temp.word_stems USING fts5(word, tokenize='${STEMMING_TOKENIZER}');
CREATE VIRTUAL TABLE temp.stem_terms USING fts5vocab(temp, word_stems, instance);
BEGIN;`);
  for (const [position, source] of sources.entries()) {
    db.exec(
      `INSERT INTO temp.word_texts(rowid, words) SELECT id * ${sources.length} + ${position}, words FROM (${source})`,
    );
  }
  db.exec(`
INSERT INTO distinct_words(word) SELECT term FROM temp.word_terms;
INSERT INTO temp.word_stems(rowid, word) SELECT id, word FROM distinct_words;
INSERT INTO words(word, stem)
  SELECT d.word, s.term FROM distinct_words d JOIN temp.stem_terms s ON s.doc = d.id ORDER BY d.word;
COMMIT;
DROP TABLE temp.stem_terms;
DROP TABLE temp.word_stems;
DROP TABLE distinct_words;
DROP TABLE temp.word_terms;
DROP TABLE temp.word_texts;`);
}

const WORD_OF_EACH_STEM =
  'SELECT min(word) AS word, stem FROM words WHERE word >= ? AND word < ? GROUP BY stem';
const IS_WORD = 'SELECT 1 FROM words WHERE word = ?';
const STEM_OF_WORD = 'SELECT stem FROM words WHERE word = ?';
const NEXT_LETTERS =
  'SELECT DISTINCT substr(word, length(?) + 1, 1) AS letter FROM words WHERE word >= ? AND word < ?';
/** A word that starts otherwise and whose stem starts this way. */
const FOREIGN_STEM =
  'SELECT 1 FROM words WHERE stem >= ? AND stem < ? AND NOT (word >= ? AND word < ?) LIMIT 1';

/** Turns a word into the term that a tokenizer of FTS5 makes of it. */
type Tokenizer = (word: string) => string;

/** The `words` table of an open index. */
export class StoredWordList implements WordList {
  readonly #reader: IndexReader;
  #tokenizers: { readonly fold: Tokenizer; readonly stem: Tokenizer } | undefined;

  constructor(reader: IndexReader) {
    this.#reader = reader;
  }

  #tokenize(): { readonly fold: Tokenizer; readonly stem: Tokenizer } {
    this.#tokenizers ??= {
      fold: createTokenizer(this.#reader, 'folding', WORD_TOKENIZER),
      stem: createTokenizer(this.#reader, 'stemming', STEMMING_TOKENIZER),
    };
    return this.#tokenizers;
  }

  /** What the search indexes keep of a word. */
  stemOf(word: string): string {
    // The table is much faster, and holds each word in lower case and without accents.
    const row = this.#reader.get<{ stem: string }>(STEM_OF_WORD, word.toLowerCase());
    return row?.stem ?? this.#tokenize().stem(word);
  }

  termsForPrefix(prefix: string): readonly PrefixTerm[] {
    const { fold, stem } = this.#tokenize();
    const terms = new Map<string, PrefixTerm>();
    this.#cover(fold(prefix), stem, (term) => {
      terms.set(`${term.word}${term.isPrefix ? '*' : ''}`, term);
    });
    return [...terms.values()];
  }

  /**
   * FTS5 stems a prefix and compares it with stems, so `dis*` would look for `di`, and `mai*` would
   * find "may", whose stem is `mai`. Where that happens, each longer start is covered by itself.
   */
  #cover(start: string, stem: Tokenizer, add: (term: PrefixTerm) => void): void {
    const reader = this.#reader;
    const end = `${start}${LAST}`;
    const found = reader.all<{ stem: string; word: string }>(WORD_OF_EACH_STEM, start, end);
    if (found.length <= FEW_STEMS) {
      for (const { word } of found) add({ word, isPrefix: false });
      return;
    }
    if (stem(start) === start && !reader.get(FOREIGN_STEM, start, end, start, end)) {
      add({ word: start, isPrefix: true });
      for (const { stem: its, word } of found) {
        if (!its.startsWith(start)) add({ word, isPrefix: false });
      }
      return;
    }
    if (reader.get(IS_WORD, start)) add({ word: start, isPrefix: false });
    for (const { letter } of reader.all<{ letter: string }>(NEXT_LETTERS, start, start, end)) {
      if (letter !== '') this.#cover(`${start}${letter}`, stem, add);
    }
  }
}

/**
 * Makes the function out of FTS5 itself. JavaScript folds some letters otherwise than SQLite, which
 * keeps the accent of `ё`. The tables are in `temp`.
 */
function createTokenizer(reader: IndexReader, name: string, tokenizer: string): Tokenizer {
  reader.exec(`
CREATE VIRTUAL TABLE IF NOT EXISTS temp.${name} USING fts5(word, tokenize='${tokenizer}');
CREATE VIRTUAL TABLE IF NOT EXISTS temp.${name}_terms USING fts5vocab(temp, ${name}, instance);`);
  return (word) => {
    // One row, which the next word replaces, so a lookup that fails leaves nothing in its way.
    reader.run(`INSERT OR REPLACE INTO temp.${name}(rowid, word) VALUES(1, ?)`, word);
    const found = reader.get<{ term: string }>(
      `SELECT term FROM temp.${name}_terms ORDER BY offset LIMIT 1`,
    );
    return found?.term ?? word;
  };
}
