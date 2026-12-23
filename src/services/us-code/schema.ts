/**
 * @fileoverview Tables and indexes of the index file. The file is a rebuildable cache: a change
 * here means a rebuild, never a migration.
 * @module services/us-code/schema
 */

/**
 * Version of what a build writes. Raise it for any change to the rows, parser fixes included: an
 * installed server otherwise keeps serving the old ones until the next release point.
 */
export const SCHEMA_VERSION = 2;

/** Where a law is named. The value of `laws.place`. */
export const LAW_PLACE = { text: 0, sourceCredit: 1, note: 2, heading: 3 } as const;

/**
 * Stands for the Revised Statutes in `laws.law` and in a credit, where a public law has its number
 * and an act its date. OLRC links none of their citations, so each one is read from the wording.
 */
export const REVISED_STATUTES = 'rs';

/** Who made a reference. The value of `refs.basis`. */
export const REFERENCE_BASIS = { link: 0, wording: 1 } as const;

/** Splits text into words, in lower case and without diacritics. */
export const WORD_TOKENIZER = 'unicode61 remove_diacritics 2';
/** Does the same, and keeps the stem of each word. */
export const STEMMING_TOKENIZER = `porter ${WORD_TOKENIZER}`;
const TOKENIZER = `tokenize='${STEMMING_TOKENIZER}'`;

/** Settings of the connection that writes a new file. A failed build is deleted, not recovered. */
export const BUILD_PRAGMAS = `
PRAGMA page_size=8192;
PRAGMA journal_mode=OFF;
PRAGMA synchronous=OFF;
PRAGMA cache_size=-65536;
PRAGMA temp_store=MEMORY;
PRAGMA locking_mode=EXCLUSIVE;
`;

/** Tables, created before loading. */
export const TABLES = `
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE titles(number TEXT PRIMARY KEY, unit INTEGER NOT NULL, name TEXT NOT NULL, positive_law INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE units(
  id INTEGER PRIMARY KEY,          -- document order across the Code
  key TEXT NOT NULL, identifier TEXT, title TEXT NOT NULL, kind TEXT NOT NULL,
  num TEXT, label TEXT, citation TEXT, heading TEXT NOT NULL, status TEXT,
  parent INTEGER, depth INTEGER NOT NULL, last INTEGER NOT NULL,   -- id of the last descendant
  first_note INTEGER, last_note INTEGER,                          -- notes of the whole subtree
  section_count INTEGER NOT NULL, note_count INTEGER NOT NULL, url_path TEXT);
CREATE TABLE section_numbers(title TEXT NOT NULL, lo TEXT NOT NULL, hi TEXT NOT NULL, tier INTEGER NOT NULL, unit INTEGER NOT NULL);
CREATE TABLE texts(id INTEGER PRIMARY KEY, heading TEXT NOT NULL, text TEXT NOT NULL,
  outline TEXT, footnotes TEXT, credit TEXT, credits TEXT);        -- id = units.id; JSON columns
CREATE TABLE notes(id INTEGER PRIMARY KEY, unit INTEGER NOT NULL, number INTEGER NOT NULL,
  topic TEXT, grp TEXT, heading TEXT, text TEXT NOT NULL, footnotes TEXT);
CREATE TABLE refs(title TEXT NOT NULL, num TEXT NOT NULL, path TEXT NOT NULL,
  unit INTEGER NOT NULL, note INTEGER, from_path TEXT, at INTEGER NOT NULL, basis INTEGER NOT NULL);
CREATE TABLE ref_ranges(title TEXT NOT NULL, lo TEXT NOT NULL, hi TEXT NOT NULL,   -- keys of the ends, which refs holds too
  first TEXT NOT NULL, last TEXT NOT NULL,                        -- as printed: 551, 559, or 552(b)(1), (b)(9)
  unit INTEGER NOT NULL, note INTEGER, from_path TEXT, at INTEGER NOT NULL);
CREATE TABLE laws(law TEXT NOT NULL, unit INTEGER NOT NULL, place INTEGER NOT NULL,   -- 0 text, 1 source credit, 2 note, 3 heading
  note INTEGER, provision TEXT, sections TEXT, at INTEGER NOT NULL);
CREATE TABLE names(id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit INTEGER NOT NULL, note INTEGER, law TEXT);
CREATE TABLE words(word TEXT PRIMARY KEY, stem TEXT NOT NULL) WITHOUT ROWID;   -- every word of the three below
CREATE VIRTUAL TABLE text_fts USING fts5(heading, text, content='texts', content_rowid='id', ${TOKENIZER});
CREATE VIRTUAL TABLE note_fts USING fts5(heading, text, content='notes', content_rowid='id', ${TOKENIZER});
CREATE VIRTUAL TABLE name_fts USING fts5(name, content='names', content_rowid='id', ${TOKENIZER});
`;

/**
 * Indexes, created after loading. `refs_note_links` holds only OLRC's links in notes, which is what
 * a placeholder's pointers are read from.
 */
export const INDEXES = [
  'CREATE UNIQUE INDEX units_key ON units(key)',
  'CREATE INDEX units_identifier ON units(identifier)',
  'CREATE INDEX units_parent ON units(parent)',
  'CREATE INDEX units_url_path ON units(url_path)',
  'CREATE INDEX section_numbers_lo ON section_numbers(title, lo)',
  'CREATE INDEX notes_unit ON notes(unit)',
  'CREATE INDEX refs_target ON refs(title, num, path)',
  'CREATE INDEX refs_note_links ON refs(note) WHERE basis = 0 AND note IS NOT NULL',
  'CREATE INDEX ref_ranges_lo ON ref_ranges(title, lo)',
  'CREATE INDEX laws_law ON laws(law)',
  'CREATE INDEX words_stem ON words(stem)',
] as const;
