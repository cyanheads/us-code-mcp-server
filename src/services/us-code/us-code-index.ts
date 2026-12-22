/**
 * @fileoverview Read-only queries on one index file. Every method is synchronous, so a caller that
 * holds one instance for a whole answer reads one release point.
 * @module services/us-code/us-code-index
 */

import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import { formatLaw, formatPath, formatSection } from './citation/format-citation.js';
import type {
  CitationLookup,
  CitationUnit,
  PlaceholderTarget,
} from './citation/resolve-citation.js';
import { isSectionNumber, sortKey } from './citation/section-number.js';
import type { SectionRecord } from './citation/section-table.js';
import { sourceUrl } from './citation/source-url.js';
import { childIndices, type OutlineEntry, subdivisionKeys } from './citation/subdivision.js';
import { LAW_PLACE, SCHEMA_VERSION } from './schema.js';
import { chooseSnippet, HIT_END, HIT_START } from './search-snippet.js';
import type {
  ContextLevel,
  FootnoteInfo,
  LawReferenceTarget,
  NoteContent,
  NoteInfo,
  NoteReference,
  PageRequest,
  ReferenceCounts,
  ReferenceFilter,
  ReferencePlace,
  ReferenceRow,
  ReleaseInfo,
  SearchCorpus,
  SearchHit,
  SearchRequest,
  SectionTarget,
  SourceCreditInfo,
  StoredCreditEntry,
  SubdivisionInfo,
  TitleInfo,
  UnitAncestorSummary,
  UnitScope,
  UnitSummary,
} from './types.js';
import { lawUrl, statuteUrl } from './uslm/source-credit.js';
import { type PrefixTerm, StoredWordList, type WordList } from './word-list.js';

/** The file is not an index this version can read. */
export class IndexFormatError extends Error {
  override readonly name = 'IndexFormatError';
}

interface UnitRow {
  readonly citation: string | null;
  readonly depth: number;
  readonly first_note: number | null;
  readonly heading: string;
  readonly id: number;
  readonly identifier: string | null;
  readonly key: string;
  readonly kind: string;
  readonly label: string | null;
  readonly last: number;
  readonly last_note: number | null;
  readonly note_count: number;
  readonly num: string | null;
  readonly parent: number | null;
  readonly section_count: number;
  readonly status: string | null;
  readonly title: string;
  readonly url_path: string | null;
}

interface NoteRow {
  readonly characters: number;
  readonly grp: string | null;
  readonly heading: string | null;
  readonly id: number;
  readonly number: number;
  readonly topic: string | null;
}

const REVISION_TOPIC = 'historicalAndRevision';
/** Notes in which OLRC says where a placeholder's text went. */
const DISPOSITION_TOPICS = `'codification', 'removalDescription'`;
const RENUMBERED = /^Renumbered \u{a7}+ (.+)$/u;
const RENUMBERED_ITEM = /(\d+[A-Za-z]*(?:\u{2013}\d+[A-Za-z]*)?)((?:\([0-9A-Za-z]+\))*)/gu;

/** Longer than any text, so that adding it to a position sorts behind every other. */
const AFTER_ANY_TEXT = 1e9;

const SNIPPET_BEFORE = 120;
const SNIPPET_AFTER = 160;

/** Order of places inside one unit: the way they are printed. */
const PLACE_ORDER = `CASE place WHEN ${LAW_PLACE.heading} THEN 0 WHEN ${LAW_PLACE.text} THEN 1 WHEN ${LAW_PLACE.sourceCredit} THEN 2 ELSE 3 END`;
const PLACE_CODES = {
  heading: LAW_PLACE.heading,
  note: LAW_PLACE.note,
  source_credit: LAW_PLACE.sourceCredit,
  text: LAW_PLACE.text,
} satisfies Record<ReferencePlace, number>;
const PLACE_NAMES = new Map<number, ReferencePlace>(
  Object.entries(PLACE_CODES).map(([name, code]) => [code, name as ReferencePlace]),
);

const ELLIPSIS = '\u{2026}';

/** A condition and the values it binds. */
interface Condition {
  readonly sql: string;
  readonly values: readonly SQLInputValue[];
}

const EVERYTHING: Condition = { sql: '', values: [] };

/** `AND (column BETWEEN ? AND ? OR …)`, or nothing when the whole Code is meant. */
function between(
  column: string,
  within: readonly UnitScope[] | undefined,
  range: (scope: UnitScope) => readonly [number, number],
): Condition {
  if (!within?.length) return EVERYTHING;
  return {
    sql: ` AND (${within.map(() => `${column} BETWEEN ? AND ?`).join(' OR ')})`,
    values: within.flatMap(range),
  };
}

const unitRange = ({ id, last }: UnitScope): readonly [number, number] => [id, last];
/** A unit without notes gets a range that holds none. */
const noteRange = ({ notes }: UnitScope): readonly [number, number] =>
  notes ? [notes.first, notes.last] : [0, -1];

/** Takes the indentation of the first line off every line. */
function dedent(text: string): string {
  const depth = text.length - text.trimStart().length;
  return depth === 0 ? text : text.replace(new RegExp(`^ {1,${depth}}`, 'gm'), '');
}

/** The words around an offset, moved out to word boundaries. */
function excerpt(text: string, at: number): string {
  let start = Math.max(0, at - SNIPPET_BEFORE);
  let end = Math.min(text.length, at + SNIPPET_AFTER);
  while (start > 0 && !/\s/.test(text[start - 1] ?? '')) start--;
  while (end < text.length && !/\s/.test(text[end] ?? '')) end++;
  return text.slice(start, end).trim();
}

/**
 * Texts of the rows in `hits` with the matches marked. The plus sign keeps FTS5 from opening the
 * whole query again for each row, which makes a page cost the product of its rows and terms.
 */
const markedTexts = (table: 'note_fts' | 'text_fts'): string =>
  `SELECT rowid AS id, highlight(${table}, 1, '${HIT_START}', '${HIT_END}') AS marked FROM ${table} WHERE ${table} MATCH ? AND +rowid IN (SELECT id FROM hits)`;

/** The snippet of a hit. Absent when the text is empty. */
function snippetOf(marked: string): { snippet?: string } {
  const snippet = chooseSnippet(marked);
  return snippet === '' ? {} : { snippet };
}

function noteReference({
  heading,
  number,
  topic,
}: Pick<NoteRow, 'heading' | 'number' | 'topic'>): NoteReference {
  return { number, ...(topic && { topic }), ...(heading && { heading }) };
}

function nameOf({ heading, label }: UnitAncestorSummary): string {
  return label && label !== heading ? `${label}\u{2014}${heading}` : heading;
}

/** One index file, open for reading. */
export class UsCodeIndex implements CitationLookup, WordList {
  readonly builtAt: string;
  readonly release: ReleaseInfo;
  /** Ancestors, themselves included, of the units that hold others. There are under 10,000. */
  readonly #chains = new Map<number, readonly UnitAncestorSummary[]>();
  readonly #db: DatabaseSync;
  readonly #sectionRecords = new Map<string, readonly SectionRecord[]>();
  readonly #statements = new Map<string, StatementSync>();
  readonly #titles: ReadonlyMap<string, TitleInfo>;
  readonly #words: StoredWordList;

  private constructor(db: DatabaseSync) {
    this.#db = db;
    const meta = new Map(
      this.#all<{ key: string; value: string }>('SELECT key, value FROM meta').map(
        ({ key, value }) => [key, value],
      ),
    );
    const required = (key: string): string => {
      const value = meta.get(key);
      if (value === undefined) throw new IndexFormatError(`The index has no ${key}.`);
      return value;
    };
    const version = required('schema_version');
    if (version !== String(SCHEMA_VERSION)) {
      throw new IndexFormatError(
        `The index has schema version ${version}. This server reads version ${SCHEMA_VERSION}.`,
      );
    }
    this.builtAt = required('built_at');
    this.release = {
      releasePoint: required('release_point'),
      currentThrough: required('current_through'),
    };
    this.#titles = new Map(
      this.#all<{ name: string; number: string; positive_law: number }>(
        'SELECT number, name, positive_law FROM titles',
      ).map(({ name, number, positive_law }) => [
        number,
        { number, name, positiveLaw: positive_law === 1 },
      ]),
    );
    this.#words = new StoredWordList(db);
  }

  /**
   * Opens a finished index.
   *
   * @throws {IndexFormatError} when the file was written with another schema version.
   * @throws {Error} from SQLite when the file is missing or not a database.
   */
  static open(path: string): UsCodeIndex {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      return new UsCodeIndex(db);
    } catch (error) {
      db.close();
      throw error;
    }
  }

  close(): void {
    this.#statements.clear();
    this.#db.close();
  }

  #statement(sql: string): StatementSync {
    let statement = this.#statements.get(sql);
    if (!statement) {
      statement = this.#db.prepare(sql);
      this.#statements.set(sql, statement);
    }
    return statement;
  }

  /** Rows of a query on tables this package wrote, so their shape is known. */
  #all<Row>(sql: string, ...values: readonly SQLInputValue[]): Row[] {
    return this.#statement(sql).all(...values) as unknown as Row[];
  }

  #get<Row>(sql: string, ...values: readonly SQLInputValue[]): Row | undefined {
    return this.#statement(sql).get(...values) as unknown as Row | undefined;
  }

  #count(sql: string, ...values: readonly SQLInputValue[]): number {
    return this.#get<{ total: number }>(sql, ...values)?.total ?? 0;
  }

  /* ------------------------------------ Units ------------------------------------ */

  #unit(where: string, value: SQLInputValue): UnitRow | undefined {
    return this.#get<UnitRow>(`SELECT * FROM units WHERE ${where} = ?`, value);
  }

  unitById(unitId: number): CitationUnit | undefined {
    const row = this.#unit('id', unitId);
    return row && toCitationUnit(row);
  }

  unitByKey(key: string): CitationUnit | undefined {
    const row = this.#unit('key', key);
    return row && toCitationUnit(row);
  }

  unitByUrlPath(path: string): CitationUnit | undefined {
    const row = this.#unit('url_path', path);
    return row && toCitationUnit(row);
  }

  unitsByIdentifier(identifier: string): readonly CitationUnit[] {
    return this.#all<UnitRow>(
      'SELECT * FROM units WHERE identifier = ? ORDER BY id',
      identifier,
    ).map(toCitationUnit);
  }

  children(unitId: number): readonly CitationUnit[] {
    return this.#all<UnitRow>('SELECT * FROM units WHERE parent = ? ORDER BY id', unitId).map(
      toCitationUnit,
    );
  }

  /** What a list says about a unit. */
  summary(unitId: number): UnitSummary | undefined {
    const row = this.#unit('id', unitId);
    return row && this.#summarize(row);
  }

  #summaryOf(unitId: number): UnitSummary {
    const summary = this.summary(unitId);
    if (!summary)
      throw new IndexFormatError(`The index refers to unit ${unitId}, which it does not hold.`);
    return summary;
  }

  #summarize(row: UnitRow): UnitSummary {
    const ancestors = row.parent === null ? [] : this.#chain(row.parent);
    return {
      id: row.id,
      key: row.key,
      kind: row.kind,
      title: row.title,
      heading: row.heading,
      status: row.status ?? 'current',
      positiveLaw: this.#titles.get(row.title)?.positiveLaw ?? false,
      ancestors,
      location: ancestors.map(nameOf).join(' \u{203a} '),
      sectionCount: row.section_count,
      noteCount: row.note_count,
      ...(row.label !== null && { label: row.label }),
      ...(row.citation !== null && { citation: row.citation }),
      ...(row.url_path !== null && { sourceUrl: sourceUrl(row.url_path) }),
    };
  }

  #chain(unitId: number): readonly UnitAncestorSummary[] {
    const known = this.#chains.get(unitId);
    if (known) return known;
    const row = this.#unit('id', unitId);
    if (!row) return [];
    const { heading, key, label, parent } = row;
    const chain = [
      ...(parent === null ? [] : this.#chain(parent)),
      { key, heading, ...(label !== null && { label }) },
    ];
    this.#chains.set(unitId, chain);
    return chain;
  }

  /** Name and standing of a title. */
  title(number: string): TitleInfo | undefined {
    return this.#titles.get(number);
  }

  /** Every title and appendix, in order. */
  titles(): readonly UnitSummary[] {
    return this.#all<{ unit: number }>('SELECT unit FROM titles ORDER BY unit').map(({ unit }) =>
      this.#summaryOf(unit),
    );
  }

  /** Units directly under a unit, in document order. */
  childPage(unitId: number, { limit, offset }: PageRequest): readonly UnitSummary[] {
    return this.#all<UnitRow>(
      'SELECT * FROM units WHERE parent = ? ORDER BY id LIMIT ? OFFSET ?',
      unitId,
      limit,
      offset,
    ).map((row) => this.#summarize(row));
  }

  childCount(unitId: number): number {
    return this.#count('SELECT count(*) AS total FROM units WHERE parent = ?', unitId);
  }

  /** The part of the Code a unit covers, for limiting a search or a list to it. */
  scope(unitId: number): UnitScope | undefined {
    const row = this.#unit('id', unitId);
    if (!row) return;
    const { first_note: first, id, last, last_note: lastNote } = row;
    return {
      id,
      last,
      ...(first !== null && lastNote !== null && { notes: { first, last: lastNote } }),
    };
  }

  sectionRecords(title: string): readonly SectionRecord[] {
    let records = this.#sectionRecords.get(title);
    if (!records) {
      records = this.#all<SectionRecord>(
        'SELECT lo, hi, tier, unit FROM section_numbers WHERE title = ? ORDER BY lo, unit',
        title,
      );
      // Titles that do not exist share one array, so no caller's input is held.
      if (records.length === 0) return NO_RECORDS;
      this.#sectionRecords.set(title, records);
    }
    return records;
  }

  /* ------------------------------------ Text ------------------------------------- */

  text(unitId: number): string {
    return this.#get<{ text: string }>('SELECT text FROM texts WHERE id = ?', unitId)?.text ?? '';
  }

  outline(unitId: number): readonly OutlineEntry[] {
    const row = this.#get<{ outline: string | null }>(
      'SELECT outline FROM texts WHERE id = ?',
      unitId,
    );
    return parseJson<OutlineEntry>(row?.outline);
  }

  footnotes(unitId: number): readonly FootnoteInfo[] {
    const row = this.#get<{ footnotes: string | null }>(
      'SELECT footnotes FROM texts WHERE id = ?',
      unitId,
    );
    return parseJson<FootnoteInfo>(row?.footnotes);
  }

  sourceCredit(unitId: number): SourceCreditInfo | undefined {
    const row = this.#get<{ credit: string | null; credits: string | null }>(
      'SELECT credit, credits FROM texts WHERE id = ?',
      unitId,
    );
    if (!row?.credit) return;
    return {
      text: row.credit,
      entries: parseJson<StoredCreditEntry>(row.credits).map(
        ({ date, law, provision, statutes }) => {
          const url = law && lawUrl(law);
          return {
            ...(law && { law: printedLaw(law) }),
            ...(provision && { provision }),
            ...(date && { date }),
            ...(url && { url }),
            statutesAtLarge: statutes.map((citation) => {
              const page = statuteUrl(citation);
              return { citation, ...(page && { url: page }) };
            }),
          };
        },
      ),
    };
  }

  /** Text of one subdivision, moved to the left margin. */
  subdivisionText(unitId: number, index: number): string {
    const entry = this.outline(unitId)[index];
    return entry ? dedent(this.text(unitId).slice(entry[2], entry[4])) : '';
  }

  /** Marked parts directly inside a subdivision, or inside the unit when none is given. */
  subdivisions(unitId: number, parent?: number): readonly SubdivisionInfo[] {
    const unit = this.#unit('id', unitId);
    const outline = this.outline(unitId);
    if (!unit || outline.length === 0) return [];
    const text = this.text(unitId);
    const keys = subdivisionKeys(unit.key, outline);
    return childIndices(outline, parent).flatMap((index) => {
      const entry = outline[index];
      const key = keys[index];
      if (!entry || key === undefined) return [];
      const [path, heading, start, , end] = entry;
      return {
        index,
        key,
        label: formatPath(path),
        characters: dedent(text.slice(start, end)).length,
        ...(heading && { heading }),
      };
    });
  }

  /**
   * What stands around a subdivision: the own words of the unit and of each level above it,
   * outermost first. A level that only holds its parts is left out.
   */
  context(unitId: number, index: number): readonly ContextLevel[] {
    const unit = this.#unit('id', unitId);
    const outline = this.outline(unitId);
    const selected = outline[index];
    if (!unit || !selected) return [];
    const text = this.text(unitId);
    const levels: ContextLevel[] = [];
    const add = (label: string, start: number, end: number, parent?: number): void => {
      const own: string[] = [];
      let from = start;
      for (const child of childIndices(outline, parent)) {
        const [, , opens, , closes] = outline[child] as OutlineEntry;
        const words = text.slice(from, opens).replace(/^\n+|\n+$/g, '');
        if (words) own.push(words);
        if (own.at(-1) !== ELLIPSIS) own.push(ELLIPSIS);
        from = closes;
      }
      const tail = text.slice(from, end).replace(/^\n+|\n+$/g, '');
      if (tail) own.push(tail);
      if (own.some((words) => words !== ELLIPSIS))
        levels.push({ label, text: dedent(own.join('\n')) });
    };
    add(unit.label ?? unit.heading, 0, text.length);
    outline.forEach(([path, , start, , end], level) => {
      if (level < index && start <= selected[2] && end >= selected[4]) {
        add(formatPath(path), start, end, level);
      }
    });
    return levels;
  }

  /* ------------------------------------ Notes ------------------------------------ */

  /** Every note directly under a unit, without its text. */
  notes(unitId: number): readonly NoteInfo[] {
    return this.#all<NoteRow>(
      'SELECT id, number, topic, grp, heading, length(text) AS characters FROM notes WHERE unit = ? ORDER BY id',
      unitId,
    ).map(({ characters, grp, heading, id, number, topic }) => ({
      id,
      number,
      characters,
      ...(topic && { topic }),
      ...(grp && { group: grp }),
      ...(heading && { heading }),
    }));
  }

  /** Text of a listed note, by its `id`. */
  noteContent(noteId: number): NoteContent | undefined {
    const row = this.#get<{ footnotes: string | null; text: string }>(
      'SELECT text, footnotes FROM notes WHERE id = ?',
      noteId,
    );
    return row && { text: row.text, footnotes: parseJson<FootnoteInfo>(row.footnotes) };
  }

  revisionNoteCount(title: string, sectionNumber: string): number {
    return this.#count(
      'SELECT count(*) AS total FROM note_fts f CROSS JOIN notes n ON n.id = f.rowid WHERE note_fts MATCH ? AND n.topic = ?',
      `"${title}:${sectionNumber.replaceAll('"', '')}"`,
      REVISION_TOPIC,
    );
  }

  /** Where OLRC's heading or disposition notes on a placeholder point, each target once. */
  pointsTo(unitId: number): readonly PlaceholderTarget[] {
    const unit = this.#unit('id', unitId);
    if (!unit?.status) return [];
    const targets = new Map<string, PlaceholderTarget>();
    const add = (
      title: string,
      sectionNumber: string,
      path: string,
      from: PlaceholderTarget['from'],
    ): void => {
      const cited = this.#section(title, sectionNumber);
      const citation = `${formatSection(title, cited?.num ?? sectionNumber)}${formatPath(path)}`;
      if (!targets.has(citation)) {
        targets.set(citation, { citation, from, ...(cited && { key: cited.key }) });
      }
    };
    const renumbered = RENUMBERED.exec(unit.heading)?.[1] ?? '';
    for (const [, number = '', path = ''] of renumbered.matchAll(RENUMBERED_ITEM)) {
      add(unit.title, number, path.replace(/^\(|\)$/g, '').replaceAll(')(', '/'), 'heading');
    }
    const links = this.#all<{ num: string; path: string; title: string }>(
      `SELECT r.title, r.num, r.path FROM notes n
       JOIN refs r INDEXED BY refs_note_links ON r.note = n.id AND r.basis = 0
       WHERE n.unit = ? AND n.topic IN (${DISPOSITION_TOPICS}) ORDER BY n.id, r.at`,
      unitId,
    );
    for (const { num, path, title } of links) add(title, num, path, 'codification_note');
    return [...targets.values()];
  }

  /** The one unit that carries a section number alone. Undefined when none or several do. */
  #section(title: string, sectionNumber: string): UnitRow | undefined {
    if (!isSectionNumber(sectionNumber)) return;
    const [first, second] = this.#all<UnitRow>(
      `SELECT u.* FROM section_numbers s JOIN units u ON u.id = s.unit
       WHERE s.title = ? AND s.lo = ? AND s.tier = 1 ORDER BY u.id LIMIT 2`,
      title,
      sortKey(sectionNumber),
    );
    return second ? undefined : first;
  }

  /* ------------------------------------ Search ----------------------------------- */

  termsForPrefix(prefix: string): readonly PrefixTerm[] {
    return this.#words.termsForPrefix(prefix);
  }

  /** One page of hits, best first by BM25 and then in document order. */
  search(corpus: SearchCorpus, request: SearchRequest, page: PageRequest): readonly SearchHit[] {
    switch (corpus) {
      case 'text':
        return this.#searchText(request, page);
      case 'notes':
        return this.#searchNotes(request, page);
      case 'names':
        return this.#searchNames(request, page);
    }
  }

  #searchText({ match, within }: SearchRequest, { limit, offset }: PageRequest): SearchHit[] {
    const scope = between('rowid', within, unitRange);
    return this.#all<{ id: number; marked: string }>(
      `WITH hits AS MATERIALIZED (
         SELECT rowid AS id, bm25(text_fts, 4.0, 1.0) AS score FROM text_fts
         WHERE text_fts MATCH ?${scope.sql} ORDER BY score, rowid LIMIT ? OFFSET ?)
       SELECT id, marked FROM hits JOIN (${markedTexts('text_fts')}) USING (id)
       ORDER BY hits.score, id`,
      match,
      ...scope.values,
      limit,
      offset,
      match,
    ).map(({ id, marked }) => ({ unit: this.#summaryOf(id), ...snippetOf(marked) }));
  }

  #searchNotes(
    { match, noteTopics, within }: SearchRequest,
    { limit, offset }: PageRequest,
  ): SearchHit[] {
    const scope = between('f.rowid', within, noteRange);
    const topics = topicCondition(noteTopics);
    return this.#all<Omit<NoteRow, 'characters' | 'grp'> & { marked: string; unit: number }>(
      `WITH hits AS MATERIALIZED (
         SELECT f.rowid AS id, bm25(note_fts, 4.0, 1.0) AS score FROM note_fts f${topics.sql && ' CROSS JOIN notes n ON n.id = f.rowid'}
         WHERE note_fts MATCH ?${scope.sql}${topics.sql} ORDER BY score, f.rowid LIMIT ? OFFSET ?)
       SELECT id, n.unit, n.number, n.topic, n.heading, marked
       FROM hits JOIN (${markedTexts('note_fts')}) USING (id) JOIN notes n USING (id)
       ORDER BY hits.score, id`,
      match,
      ...scope.values,
      ...topics.values,
      limit,
      offset,
      match,
    ).map(({ marked, unit, ...note }) => ({
      unit: this.#summaryOf(unit),
      note: noteReference(note),
      ...snippetOf(marked),
    }));
  }

  #searchNames({ match, within }: SearchRequest, { limit, offset }: PageRequest): SearchHit[] {
    const scope = between('n.unit', within, unitRange);
    return this.#all<{
      heading: string | null;
      law: string | null;
      name: string;
      number: number | null;
      topic: string | null;
      unit: number;
    }>(
      `WITH hits AS MATERIALIZED (
         SELECT f.rowid AS id, bm25(name_fts) AS score FROM name_fts f${scope.sql && ' CROSS JOIN names n ON n.id = f.rowid'}
         WHERE name_fts MATCH ?${scope.sql} ORDER BY score, f.rowid LIMIT ? OFFSET ?)
       SELECT m.name, m.law, m.unit, o.number, o.topic, o.heading
       FROM hits CROSS JOIN names m ON m.id = hits.id LEFT JOIN notes o ON o.id = m.note
       ORDER BY hits.score, hits.id`,
      match,
      ...scope.values,
      limit,
      offset,
    ).map(({ heading, law, name, number, topic, unit }) => ({
      unit: this.#summaryOf(unit),
      name,
      ...(number !== null && { note: noteReference({ heading, number, topic }) }),
      ...(law && { law: printedLaw(law) }),
    }));
  }

  /** Exact number of hits. */
  searchCount(corpus: SearchCorpus, { match, noteTopics, within }: SearchRequest): number {
    switch (corpus) {
      case 'text': {
        const scope = between('rowid', within, unitRange);
        return this.#count(
          `SELECT count(*) AS total FROM text_fts WHERE text_fts MATCH ?${scope.sql}`,
          match,
          ...scope.values,
        );
      }
      case 'notes': {
        const scope = between('f.rowid', within, noteRange);
        const topics = topicCondition(noteTopics);
        return this.#count(
          `SELECT count(*) AS total FROM note_fts f${topics.sql && ' CROSS JOIN notes n ON n.id = f.rowid'} WHERE note_fts MATCH ?${scope.sql}${topics.sql}`,
          match,
          ...scope.values,
          ...topics.values,
        );
      }
      case 'names': {
        const scope = between('n.unit', within, unitRange);
        return this.#count(
          `SELECT count(*) AS total FROM name_fts f${scope.sql && ' CROSS JOIN names n ON n.id = f.rowid'} WHERE name_fts MATCH ?${scope.sql}`,
          match,
          ...scope.values,
        );
      }
    }
  }

  /* ---------------------------------- References --------------------------------- */

  referenceCount(title: string, sectionNumber: string): number {
    return this.#count(
      'SELECT count(*) AS total FROM refs WHERE title = ? AND num = ?',
      title,
      sectionNumber.toLowerCase(),
    );
  }

  /** Provisions that cite a section, in document order, without the section's own. */
  sectionReferences(
    target: SectionTarget,
    filter: ReferenceFilter,
    { limit, offset }: PageRequest,
  ): readonly ReferenceRow[] {
    if (!citesSections(filter.foundIn)) return [];
    const { sql, values } = sectionCondition(target, filter);
    const own = ownUnits(target, 'NOT IN');
    const readText = this.#textReader();
    return this.#all<{
      at: number;
      basis: number;
      from_path: string | null;
      heading: string | null;
      note: number | null;
      number: number | null;
      path: string;
      topic: string | null;
      unit: number;
    }>(
      `SELECT r.unit, r.note, r.from_path, r.at, r.basis, r.path, n.number, n.topic, n.heading
       FROM refs r CROSS JOIN units u ON u.id = r.unit LEFT JOIN notes n ON n.id = r.note
       WHERE ${sql}${own.sql} ORDER BY r.unit, r.note, r.at LIMIT ? OFFSET ?`,
      ...values,
      ...own.values,
      limit,
      offset,
    ).map(({ at, basis, from_path, heading, note, number, path, topic, unit }) => ({
      unit: this.#summaryOf(unit),
      foundIn: note === null ? 'text' : 'note',
      basis: basis === 0 ? 'link' : 'wording',
      cites: `${formatSection(target.title, target.sectionNumber)}${formatPath(path)}`,
      snippet: excerpt(readText(note === null ? 'text' : 'note', note ?? unit), at),
      ...(from_path && { subdivision: formatPath(from_path.replace(/~\d+/g, '')) }),
      ...(number !== null && { note: noteReference({ heading, number, topic }) }),
    }));
  }

  sectionReferenceCounts(target: SectionTarget, filter: ReferenceFilter): ReferenceCounts {
    if (!citesSections(filter.foundIn)) return { total: 0, citingUnits: 0, selfReferences: 0 };
    const { sql, values } = sectionCondition(target, filter);
    const from = `FROM refs r CROSS JOIN units u ON u.id = r.unit WHERE ${sql}`;
    const others = ownUnits(target, 'NOT IN');
    const own = ownUnits(target, 'IN');
    const counts = this.#get<{ total: number; units: number }>(
      `SELECT count(*) AS total, count(DISTINCT r.unit) AS units ${from}${others.sql}`,
      ...values,
      ...others.values,
    );
    return {
      total: counts?.total ?? 0,
      citingUnits: counts?.units ?? 0,
      selfReferences: own.sql
        ? this.#count(`SELECT count(*) AS total ${from}${own.sql}`, ...values, ...own.values)
        : 0,
    };
  }

  /** Citations of a section that name none of its subdivisions, without the section's own. */
  wholeSectionReferenceCount(target: SectionTarget, filter: ReferenceFilter): number {
    if (!citesSections(filter.foundIn)) return 0;
    const { sql, values } = sectionCondition({ ...target, path: '' }, filter);
    const others = ownUnits(target, 'NOT IN');
    return this.#count(
      `SELECT count(*) AS total FROM refs r CROSS JOIN units u ON u.id = r.unit WHERE ${sql} AND r.path = ''${others.sql}`,
      ...values,
      ...others.values,
    );
  }

  /**
   * Places that name a law, one row for each, in document order. A row is about the first mention
   * that names a provision, or the first of all when none does.
   */
  lawReferences(
    target: LawReferenceTarget,
    filter: ReferenceFilter,
    { limit, offset }: PageRequest,
  ): readonly ReferenceRow[] {
    const { sql, values } = lawCondition(target, filter);
    const readText = this.#textReader();
    return this.#all<{
      at: number;
      heading: string | null;
      note: number | null;
      number: number | null;
      place: number;
      provision: string | null;
      topic: string | null;
      unit: number;
    }>(
      `WITH places AS MATERIALIZED (
         SELECT l.unit, l.place, l.note, l.provision, l.at,
           min(iif(l.provision IS NULL, ${AFTER_ANY_TEXT}, 0) + l.at)
         FROM laws l CROSS JOIN units u ON u.id = l.unit WHERE ${sql}
         GROUP BY l.unit, l.place, l.note
         ORDER BY l.unit, ${PLACE_ORDER.replace('place', 'l.place')}, l.note LIMIT ? OFFSET ?)
       SELECT p.*, n.number, n.topic, n.heading FROM places p LEFT JOIN notes n ON n.id = p.note
       ORDER BY p.unit, ${PLACE_ORDER.replace('place', 'p.place')}, p.note`,
      ...values,
      limit,
      offset,
    ).map(({ at, heading, note, number, place, provision, topic, unit }) => {
      const foundIn = PLACE_NAMES.get(place) ?? 'text';
      const summary = this.#summaryOf(unit);
      return {
        unit: summary,
        foundIn,
        basis: 'link',
        snippet:
          foundIn === 'heading' ? summary.heading : excerpt(readText(foundIn, note ?? unit), at),
        ...(provision && { cites: provision }),
        ...(number !== null && { note: noteReference({ heading, number, topic }) }),
      };
    });
  }

  lawReferenceCounts(target: LawReferenceTarget, filter: ReferenceFilter): ReferenceCounts {
    const { sql, values } = lawCondition(target, filter);
    const counts = this.#get<{ total: number; units: number }>(
      `SELECT count(*) AS total, count(DISTINCT unit) AS units FROM (
         SELECT DISTINCT l.unit, l.place, l.note FROM laws l CROSS JOIN units u ON u.id = l.unit WHERE ${sql})`,
      ...values,
    );
    return { total: counts?.total ?? 0, citingUnits: counts?.units ?? 0, selfReferences: 0 };
  }

  /** Reads texts by place and id, and keeps the last one: rows of one provision come together. */
  #textReader(): (place: Exclude<ReferencePlace, 'heading'>, id: number) => string {
    let last = '';
    let text = '';
    const queries = {
      note: 'SELECT text AS words FROM notes WHERE id = ?',
      source_credit: 'SELECT credit AS words FROM texts WHERE id = ?',
      text: 'SELECT text AS words FROM texts WHERE id = ?',
    } satisfies Record<Exclude<ReferencePlace, 'heading'>, string>;
    return (place, id) => {
      const wanted = `${place} ${id}`;
      if (wanted !== last) {
        text = this.#get<{ words: string | null }>(queries[place], id)?.words ?? '';
        last = wanted;
      }
      return text;
    };
  }
}

const NO_RECORDS: readonly SectionRecord[] = [];

/** Reads a JSON column that this package wrote. */
function parseJson<Item>(column: string | null | undefined): readonly Item[] {
  return column ? (JSON.parse(column) as Item[]) : [];
}

function toCitationUnit(row: UnitRow): CitationUnit {
  const { citation, heading, id, identifier, key, kind, num, parent, status, title } = row;
  return {
    id,
    key,
    kind,
    title,
    heading,
    status: status ?? 'current',
    ...(citation !== null && { citation }),
    ...(identifier !== null && { identifier }),
    ...(num !== null && { num }),
    ...(parent !== null && { parent }),
  };
}

/** Printed form of a law's key. A few old acts are linked by their date alone. */
function printedLaw(law: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(law)
    ? formatLaw(`${law}/`).replace(/, ch\. $/, '')
    : formatLaw(law);
}

function topicCondition(topics: readonly string[] | undefined): Condition {
  if (!topics?.length) return EVERYTHING;
  return {
    sql: ` AND lower(n.topic) IN (${topics.map(() => '?').join(', ')})`,
    values: topics.map((topic) => topic.toLowerCase()),
  };
}

/** Whether citations of sections are stored for a place. Headings and credits only name laws. */
function citesSections(place: ReferencePlace | undefined): boolean {
  return place === undefined || place === 'text' || place === 'note';
}

/** Conditions on `refs r` and `units u`. A subdivision stands for itself and everything below it. */
function sectionCondition(target: SectionTarget, filter: ReferenceFilter): Condition {
  const { path, sectionNumber, title } = target;
  const scope = between('r.unit', filter.within, unitRange);
  const place =
    filter.foundIn && ` AND r.note IS ${filter.foundIn === 'text' ? 'NULL' : 'NOT NULL'}`;
  return {
    sql: `r.title = ? AND r.num = ?${path && ' AND (r.path = ? OR (r.path > ? AND r.path < ?))'}${place ?? ''}${filter.currentOnly ? ' AND u.status IS NULL' : ''}${scope.sql}`,
    values: [
      title,
      sectionNumber.toLowerCase(),
      // `0` follows `/`, so the last two bound every path below this one.
      ...(path ? [path, `${path}/`, `${path}0`] : []),
      ...scope.values,
    ],
  };
}

function ownUnits({ ownUnits: units }: SectionTarget, operator: 'IN' | 'NOT IN'): Condition {
  if (units.length === 0) return EVERYTHING;
  return { sql: ` AND r.unit ${operator} (${units.map(() => '?').join(', ')})`, values: units };
}

/** Conditions on `laws l` and `units u`. */
function lawCondition({ law, section }: LawReferenceTarget, filter: ReferenceFilter): Condition {
  const scope = between('l.unit', filter.within, unitRange);
  return {
    sql: `l.law = ?${section === undefined ? '' : ' AND instr(l.sections, ?) > 0'}${filter.foundIn ? ' AND l.place = ?' : ''}${filter.currentOnly ? ' AND u.status IS NULL' : ''}${scope.sql}`,
    values: [
      law,
      ...(section === undefined ? [] : [`,${section.toLowerCase()},`]),
      ...(filter.foundIn ? [PLACE_CODES[filter.foundIn]] : []),
      ...scope.values,
    ],
  };
}
