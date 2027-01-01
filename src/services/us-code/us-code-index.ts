/**
 * @fileoverview Read-only access to one index file: its units with their texts and notes, and the
 * way to its search, its names of laws, and its references. Every read is synchronous, so a caller that holds one
 * instance for a whole answer reads one release point.
 * @module services/us-code/us-code-index
 */

import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  CitationLookup,
  CitationUnit,
  PlaceholderTarget,
} from './citation/citation-lookup.js';
import { formatPath, formatSection, formatStoredLaw } from './citation/format-citation.js';
import { type RevisionSection, revisionQuery, revisionSource } from './citation/revision-source.js';
import { dashedRange, isSectionNumber, sortKey } from './citation/section-number.js';
import type { SectionRecord } from './citation/section-table.js';
import { sourceUrl } from './citation/source-url.js';
import { childIndices, type OutlineEntry, subdivisionKeys } from './citation/subdivision.js';
import { CodeReferences } from './code-references.js';
import { CodeSearch } from './code-search.js';
import { IndexFormatError, primaryCode } from './index-fault.js';
import { IndexReader, type OnFault } from './index-reader.js';
import { NamedLaws } from './named-laws.js';
import { REFERENCE_BASIS, SCHEMA_VERSION } from './schema.js';
import type {
  ContextLevel,
  FootnoteInfo,
  NoteContent,
  NoteInfo,
  PageRequest,
  ReleaseInfo,
  SourceCreditInfo,
  StoredCreditEntry,
  SubdivisionInfo,
  TitleInfo,
  UnitAncestorSummary,
  UnitScope,
  UnitSummary,
  UnshownChanges,
} from './types.js';
import { lawUrl, statuteUrl } from './uslm/source-credit.js';
import { dispositionDirections } from './uslm/text-citations.js';
import { PROVISION_KINDS } from './uslm/uslm-node.js';

const SQLITE_ERROR = 1;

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

const NOTE_COLUMNS = 'id, number, topic, grp, heading, length(text) AS characters';
const REVISION_TOPIC = 'historicalAndRevision';
const CHANGE_TOPIC = 'prospectiveAmendment';
/** Heading of a note about the table of sections of a chapter, which no section shows. */
const TABLE_CHANGE = 'Amendment of Analysis';
/** Notes in which OLRC says where a placeholder's text went. */
const DISPOSITION_TOPICS = `'codification', 'removalDescription'`;
const RENUMBERED = /^Renumbered \u{a7}+ (.+)$/u;
const RENUMBERED_ITEM = /(\d+[A-Za-z]*(?:\u{2013}\d+[A-Za-z]*)?)((?:\([0-9A-Za-z]+\))*)/gu;

const ELLIPSIS = '\u{2026}';

/** Takes the indentation of the first line off every line. */
function dedent(text: string): string {
  const depth = text.length - text.trimStart().length;
  return depth === 0 ? text : text.replace(new RegExp(`^ {1,${depth}}`, 'gm'), '');
}

function nameOf({ heading, label }: UnitAncestorSummary): string {
  return label && label !== heading ? `${label}\u{2014}${heading}` : heading;
}

/** One index file, open for reading. */
export class UsCodeIndex implements CitationLookup {
  readonly builtAt: string;
  readonly names: NamedLaws;
  /** Every topic that a note has, in OLRC's spelling, the most frequent first. */
  readonly noteTopics: readonly string[];
  readonly references: CodeReferences;
  #release: ReleaseInfo;

  get release(): ReleaseInfo {
    return this.#release;
  }

  /** OLRC can correct the date after publication. Never carry it to a different edition. */
  useWording({ currentThrough, releasePoint }: ReleaseInfo): void {
    if (releasePoint === this.#release.releasePoint && currentThrough.trim()) {
      this.#release = { currentThrough, releasePoint };
    }
  }
  readonly search: CodeSearch;
  /** Ancestors, themselves included, of the units that hold others. There are under 10,000. */
  readonly #chains = new Map<number, readonly UnitAncestorSummary[]>();
  /** Changes that hold for the units inside each of the same units. */
  readonly #changesInside = new Map<number, UnshownChanges | undefined>();
  readonly #linkedRefs: number | undefined;
  readonly #reader: IndexReader;
  readonly #sectionRecords = new Map<string, readonly SectionRecord[]>();
  readonly #sections: number | undefined;
  readonly #titles: ReadonlyMap<string, TitleInfo>;

  private constructor(reader: IndexReader) {
    this.#reader = reader;
    const meta = new Map(
      reader
        .all<{ key: string; value: string }>('SELECT key, value FROM meta')
        .map(({ key, value }) => [key, value]),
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
    this.noteTopics = reader.parseList<string>(required('note_topics'));
    this.#release = {
      releasePoint: required('release_point'),
      currentThrough: required('current_through'),
    };
    const optionalCount = (key: string): number | undefined => {
      const value = meta.get(key);
      return value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined;
    };
    this.#sections = optionalCount('sections');
    this.#linkedRefs = optionalCount('linked_refs');
    this.#titles = new Map(
      reader
        .all<{ name: string; number: string; positive_law: number }>(
          'SELECT number, name, positive_law FROM titles',
        )
        .map(({ name, number, positive_law }) => [
          number,
          { number, name, positiveLaw: positive_law === 1 },
        ]),
    );
    this.names = new NamedLaws(reader);
    const summaryOf = (unitId: number) => this.#summaryOf(unitId);
    this.references = new CodeReferences(reader, summaryOf);
    this.search = new CodeSearch(reader, summaryOf);
  }

  /**
   * Opens a finished index.
   *
   * @param onFault is told when a later read shows that the file is damaged or gone. The index is
   *   closed then, and that read and all after it throw what this function returns.
   * @throws {IndexFormatError} when the file lacks a table or was written with another schema
   *   version.
   * @throws {Error} from SQLite when the file is missing or not a database.
   */
  static open(path: string, onFault?: OnFault): UsCodeIndex {
    const reader = new IndexReader(new DatabaseSync(path, { readOnly: true }));
    try {
      const index = new UsCodeIndex(reader);
      if (onFault) reader.watch(onFault);
      return index;
    } catch (error) {
      reader.close();
      // The statements that open a file are fixed, so one that is wrong misses its table.
      if (primaryCode(error) === SQLITE_ERROR) {
        throw new IndexFormatError('The file has no tables of an index.', { cause: error });
      }
      throw error;
    }
  }

  /** Ends its search, its names, and its references as well. */
  close(): void {
    this.#reader.close();
  }

  /** Counts of sections and OLRC links, for restoring a lost pointer. */
  counts(): { readonly linkedRefs: number; readonly sections: number } {
    return {
      sections:
        this.#sections ??
        this.#reader.count("SELECT count(*) AS total FROM units WHERE kind = 'section'"),
      linkedRefs:
        this.#linkedRefs ??
        this.#reader.count(
          `SELECT count(*) AS total FROM refs WHERE basis = ${REFERENCE_BASIS.link}`,
        ),
    };
  }

  /* ------------------------------------ Units ------------------------------------ */

  #unit(where: string, value: SQLInputValue): UnitRow | undefined {
    return this.#reader.get<UnitRow>(`SELECT * FROM units WHERE ${where} = ?`, value);
  }

  /** The row of a unit that another row names. */
  #namedUnit(unitId: number): UnitRow {
    return (
      this.#unit('id', unitId) ??
      this.#reader.fail(`The index refers to unit ${unitId}, which it does not hold.`)
    );
  }

  /** @param unitId comes from this index. */
  unitById(unitId: number): CitationUnit {
    return toCitationUnit(this.#namedUnit(unitId));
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
    return this.#reader
      .all<UnitRow>('SELECT * FROM units WHERE identifier = ? ORDER BY id', identifier)
      .map(toCitationUnit);
  }

  children(unitId: number): readonly CitationUnit[] {
    return this.#reader
      .all<UnitRow>('SELECT * FROM units WHERE parent = ? ORDER BY id', unitId)
      .map(toCitationUnit);
  }

  /** What a list says about a unit. */
  summary(unitId: number): UnitSummary | undefined {
    const row = this.#unit('id', unitId);
    return row && this.#summarize(row);
  }

  #summaryOf(unitId: number): UnitSummary {
    return this.#summarize(this.#namedUnit(unitId));
  }

  #summarize(row: UnitRow): UnitSummary {
    const { positiveLaw } =
      this.#titles.get(row.title) ??
      this.#reader.fail(`Unit ${row.id} is in a title that the index does not hold.`);
    const ancestors = row.parent === null ? [] : this.#chain(row.parent);
    return {
      id: row.id,
      key: row.key,
      kind: row.kind,
      title: row.title,
      heading: row.heading,
      status: row.status ?? 'current',
      positiveLaw,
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
    const { heading, key, label, parent } = this.#namedUnit(unitId);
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
    return this.#reader
      .all<{ unit: number }>('SELECT unit FROM titles ORDER BY unit')
      .map(({ unit }) => this.#summaryOf(unit));
  }

  /** Units directly under a unit, in document order. */
  childPage(unitId: number, { limit, offset }: PageRequest): readonly UnitSummary[] {
    return this.#reader
      .all<UnitRow>(
        'SELECT * FROM units WHERE parent = ? ORDER BY id LIMIT ? OFFSET ?',
        unitId,
        limit,
        offset,
      )
      .map((row) => this.#summarize(row));
  }

  childCount(unitId: number): number {
    return this.#reader.count('SELECT count(*) AS total FROM units WHERE parent = ?', unitId);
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
      records = this.#reader.all<SectionRecord>(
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

  /** Columns of `texts`. A build writes a row for every provision, whether or not it has text. */
  #textRow<Row>(columns: string, unitId: number): Row | undefined {
    const row = this.#reader.get<Row>(`SELECT ${columns} FROM texts WHERE id = ?`, unitId);
    if (!row && PROVISION_KINDS.has(this.#namedUnit(unitId).kind)) {
      this.#reader.fail(`The index does not hold the text of unit ${unitId}.`);
    }
    return row;
  }

  text(unitId: number): string {
    return this.#textRow<{ text: string }>('text', unitId)?.text ?? '';
  }

  outline(unitId: number): readonly OutlineEntry[] {
    const row = this.#textRow<{ outline: string | null }>('outline', unitId);
    return this.#reader.parseList<OutlineEntry>(row?.outline);
  }

  footnotes(unitId: number): readonly FootnoteInfo[] {
    const row = this.#textRow<{ footnotes: string | null }>('footnotes', unitId);
    return this.#reader.parseList<FootnoteInfo>(row?.footnotes);
  }

  sourceCredit(unitId: number): SourceCreditInfo | undefined {
    const row = this.#textRow<{ credit: string | null; credits: string | null }>(
      'credit, credits',
      unitId,
    );
    if (!row?.credit) return;
    return {
      text: row.credit,
      entries: this.#reader
        .parseList<StoredCreditEntry>(row.credits)
        .map(({ date, law, provision, statutes }) => {
          const url = law && lawUrl(law);
          return {
            ...(law && { law: formatStoredLaw(law) }),
            ...(provision && { provision }),
            ...(date && { date }),
            ...(url && { url }),
            statutesAtLarge: statutes.map((citation) => {
              const page = statuteUrl(citation);
              return { citation, ...(page && { url: page }) };
            }),
          };
        }),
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
    return this.#reader
      .all<NoteRow>(`SELECT ${NOTE_COLUMNS} FROM notes WHERE unit = ? ORDER BY id`, unitId)
      .map(toNoteInfo);
  }

  /**
   * The notes that tell of changes to a unit which its text does not show: its own, or else those of
   * the nearest unit around it that has some. Undefined when there are none, and for a placeholder,
   * which has no text.
   */
  unshownChanges(unitId: number): UnshownChanges | undefined {
    const unit = this.#unit('id', unitId);
    if (!unit || unit.status) return;
    const notes = this.#changeNotes(unit);
    if (notes.length > 0) return { unit: toCitationUnit(unit), notes };
    return unit.parent === null ? undefined : this.#changesFrom(unit.parent);
  }

  /** What is told of the units inside one, by it or by the nearest one around it. */
  #changesFrom(unitId: number): UnshownChanges | undefined {
    if (this.#changesInside.has(unitId)) return this.#changesInside.get(unitId);
    const unit = this.#unit('id', unitId);
    if (!unit) return;
    const notes = this.#changeNotes(unit).filter(({ heading }) => heading !== TABLE_CHANGE);
    let changes: UnshownChanges | undefined;
    if (notes.length > 0) changes = { unit: toCitationUnit(unit), notes };
    else if (unit.parent !== null) changes = this.#changesFrom(unit.parent);
    this.#changesInside.set(unitId, changes);
    return changes;
  }

  #changeNotes({ id, note_count }: UnitRow): NoteInfo[] {
    if (note_count === 0) return [];
    return this.#reader
      .all<NoteRow>(
        `SELECT ${NOTE_COLUMNS} FROM notes WHERE unit = ? AND topic = ? ORDER BY id`,
        id,
        CHANGE_TOPIC,
      )
      .map(toNoteInfo);
  }

  /** Text of a listed note, by its `id`. */
  noteContent(noteId: number): NoteContent | undefined {
    const row = this.#reader.get<{ footnotes: string | null; text: string }>(
      'SELECT text, footnotes FROM notes WHERE id = ?',
      noteId,
    );
    return (
      row && {
        text: row.text,
        footnotes: this.#reader.parseList<FootnoteInfo>(row.footnotes),
      }
    );
  }

  revisionSections(title: string, sectionNumber: string): readonly RevisionSection[] {
    const sections = new Map<number, RevisionSection>();
    const rows = this.#reader.all<{ citation: string; id: number; text: string }>(
      `SELECT u.id, u.citation, n.text FROM note_fts f CROSS JOIN notes n ON n.id = f.rowid JOIN units u ON u.id = n.unit
       WHERE note_fts MATCH ? AND n.topic = ? AND u.kind = 'section' AND u.citation IS NOT NULL ORDER BY u.id`,
      revisionQuery(title, sectionNumber),
      REVISION_TOPIC,
    );
    for (const { id, citation, text } of rows) {
      const source = revisionSource(text, title, sectionNumber);
      if (source === 'section' || (source === 'note' && !sections.has(id))) {
        sections.set(id, { citation, isNote: source === 'note' });
      }
    }
    return [...sections.values()];
  }

  renumberedSections(title: string, sectionNumber: string): readonly string[] {
    const words = `renumbered section ${sectionNumber.replaceAll('"', '')} of`;
    // The search matches stems, and `renumbered section 5 of this title as section 6` is no answer.
    const said = `${words} this title as this section`.toLowerCase();
    return this.#reader
      .all<{ citation: string; text: string }>(
        `SELECT u.citation, n.text FROM note_fts f CROSS JOIN notes n ON n.id = f.rowid JOIN units u ON u.id = n.unit
         WHERE note_fts MATCH ? AND n.topic = 'amendments' AND u.title = ? AND u.status IS NULL AND u.citation IS NOT NULL
         ORDER BY u.id`,
        `"${words}"`,
        title,
      )
      .flatMap(({ citation, text }) => (text.toLowerCase().includes(said) ? [citation] : []));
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
    const links = this.#reader.all<{ num: string; path: string; title: string }>(
      `SELECT r.title, r.num, r.path FROM notes n
       JOIN refs r INDEXED BY refs_note_links ON r.note = n.id AND r.basis = ${REFERENCE_BASIS.link}
       WHERE n.unit = ? AND n.topic IN (${DISPOSITION_TOPICS}) ORDER BY n.id, r.at`,
      unitId,
    );
    for (const { num, path, title } of links) add(title, num, path, 'codification_note');
    const notes = this.#reader.all<{ text: string }>(
      `SELECT text FROM notes WHERE unit = ? AND topic IN (${DISPOSITION_TOPICS}) ORDER BY id`,
      unitId,
    );
    for (const { text } of notes) {
      for (const { number, path, title } of dispositionDirections(text, unit.title)) {
        const range = dashedRange(number);
        if (
          range &&
          !this.#reader.get(
            'SELECT 1 FROM section_numbers WHERE title = ? AND lo = ? AND tier = 1',
            title,
            sortKey(number),
          ) &&
          range.every((end) => this.#section(title, end))
        ) {
          add(title, range[0], '', 'codification_note');
          add(title, range[1], path, 'codification_note');
        } else {
          add(title, number, path, 'codification_note');
        }
      }
    }
    return [...targets.values()];
  }

  /** The one unit that carries a section number alone. Undefined when none or several do. */
  #section(title: string, sectionNumber: string): UnitRow | undefined {
    if (!isSectionNumber(sectionNumber)) return;
    const [first, second] = this.#reader.all<UnitRow>(
      `SELECT u.* FROM section_numbers s JOIN units u ON u.id = s.unit
       WHERE s.title = ? AND s.lo = ? AND s.tier = 1 ORDER BY u.id LIMIT 2`,
      title,
      sortKey(sectionNumber),
    );
    return second ? undefined : first;
  }
}

const NO_RECORDS: readonly SectionRecord[] = [];

function toNoteInfo({ characters, grp, heading, id, number, topic }: NoteRow): NoteInfo {
  return {
    id,
    number,
    characters,
    ...(topic && { topic }),
    ...(grp && { group: grp }),
    ...(heading && { heading }),
  };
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
