/**
 * @fileoverview An FTS5 table in memory, with the columns and the tokenizer of the index, and the
 * list of its words.
 * @module tests/helpers/text-index
 */

import { DatabaseSync } from 'node:sqlite';
import { IndexReader } from '@/services/us-code/index-reader.js';
import { buildWordList, StoredWordList, type WordList } from '@/services/us-code/word-list.js';

/** Runs a `MATCH` expression and returns the names of the documents it finds, in insertion order. */
export interface Search {
  readonly words: WordList;
  (match: string): string[];
}

/** Indexes documents by name. A document with a heading is given as `[heading, text]`. */
export function indexTexts(
  documents: Readonly<Record<string, string | readonly [heading: string, text: string]>>,
): Search {
  const database = new DatabaseSync(':memory:');
  database.exec(`
CREATE TABLE words(word TEXT PRIMARY KEY, stem TEXT NOT NULL) WITHOUT ROWID;
CREATE VIRTUAL TABLE text_fts USING fts5(heading, text, tokenize='porter unicode61 remove_diacritics 2');`);
  const insert = database.prepare('INSERT INTO text_fts(rowid, heading, text) VALUES (?, ?, ?)');
  const names = Object.keys(documents);
  for (const [position, document] of Object.values(documents).entries()) {
    const [heading, text] = typeof document === 'string' ? ['', document] : document;
    insert.run(position + 1, heading, text);
  }
  buildWordList(database, ["SELECT rowid AS id, heading || ' ' || text AS words FROM text_fts"]);
  const select = database.prepare(
    'SELECT rowid FROM text_fts WHERE text_fts MATCH ? ORDER BY rowid',
  );
  const search = (match: string): string[] =>
    select.all(match).map(({ rowid }) => names[Number(rowid) - 1] as string);
  return Object.assign(search, { words: new StoredWordList(new IndexReader(database)) });
}
