/**
 * @fileoverview The words the search indexes hold, as they are written. The indexes keep only stems
 * (`regul` for "regulation"), which a prefix such as `regulat*` cannot find.
 * @module services/us-code/word-list
 */

import type { DatabaseSync } from 'node:sqlite';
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

/** Up to this many stems, a prefix is written out as its words. FTS5 ranks slowly with hundreds. */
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

/** The `words` table of an open index. */
export class StoredWordList implements WordList {
  readonly #db: DatabaseSync;
  #statements: ReturnType<typeof prepareLookups> | undefined;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  termsForPrefix(prefix: string): readonly PrefixTerm[] {
    this.#statements ??= prepareLookups(this.#db);
    const { fold } = this.#statements;
    const terms = new Map<string, PrefixTerm>();
    this.#cover(fold(prefix), this.#statements, (term) => {
      terms.set(`${term.word}${term.isPrefix ? '*' : ''}`, term);
    });
    return [...terms.values()];
  }

  /**
   * FTS5 stems a prefix and compares it with stems, so `dis*` would look for `di`, and `mai*` would
   * find "may", whose stem is `mai`. Where that happens, each longer start is covered by itself.
   */
  #cover(
    start: string,
    lookups: ReturnType<typeof prepareLookups>,
    add: (term: PrefixTerm) => void,
  ): void {
    const { foreignStem, isWord, nextLetters, stem, stems } = lookups;
    const found = stems.all(start, `${start}${LAST}`) as { stem: string; word: string }[];
    if (found.length <= FEW_STEMS) {
      for (const { word } of found) add({ word, isPrefix: false });
      return;
    }
    if (stem(start) === start && !foreignStem.get({ start, end: `${start}${LAST}` })) {
      add({ word: start, isPrefix: true });
      for (const { stem: its, word } of found) {
        if (!its.startsWith(start)) add({ word, isPrefix: false });
      }
      return;
    }
    if (isWord.get(start)) add({ word: start, isPrefix: false });
    for (const { letter } of nextLetters.all({ start, end: `${start}${LAST}` })) {
      if (letter !== '') this.#cover(`${start}${letter}`, lookups, add);
    }
  }
}

function prepareLookups(db: DatabaseSync) {
  return {
    fold: createTokenizer(db, 'folding', WORD_TOKENIZER),
    stem: createTokenizer(db, 'stemming', STEMMING_TOKENIZER),
    stems: db.prepare(
      'SELECT min(word) AS word, stem FROM words WHERE word >= ? AND word < ? GROUP BY stem',
    ),
    isWord: db.prepare('SELECT 1 FROM words WHERE word = ?'),
    nextLetters: db.prepare(
      'SELECT DISTINCT substr(word, length($start) + 1, 1) AS letter FROM words WHERE word >= $start AND word < $end',
    ),
    /** A word that starts otherwise and whose stem starts this way. */
    foreignStem: db.prepare(
      'SELECT 1 FROM words WHERE stem >= $start AND stem < $end AND NOT (word >= $start AND word < $end) LIMIT 1',
    ),
  };
}

/**
 * Makes a function that turns a word into the term a tokenizer of FTS5 makes of it. JavaScript folds
 * some letters otherwise than SQLite, which keeps the accent of `ё`. The tables are in `temp`.
 */
function createTokenizer(
  db: DatabaseSync,
  name: string,
  tokenizer: string,
): (word: string) => string {
  db.exec(`
CREATE VIRTUAL TABLE temp.${name} USING fts5(word, tokenize='${tokenizer}');
CREATE VIRTUAL TABLE temp.${name}_terms USING fts5vocab(temp, ${name}, instance);`);
  const insert = db.prepare(`INSERT INTO temp.${name}(rowid, word) VALUES(1, ?)`);
  const select = db.prepare(`SELECT term FROM temp.${name}_terms ORDER BY offset LIMIT 1`);
  const clear = db.prepare(`DELETE FROM temp.${name}`);
  return (word) => {
    insert.run(word);
    const term = select.get()?.term;
    clear.run();
    return typeof term === 'string' ? term : word;
  };
}
