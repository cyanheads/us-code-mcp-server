/**
 * @fileoverview Builds an index file from the all-titles zip of one release point.
 * @module services/us-code/index-builder
 */

import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { formatCitation } from './citation/format-citation.js';
import { sectionNumbers, sortKey } from './citation/section-number.js';
import { sourceUrlPath } from './citation/source-url.js';
import { subdivisionKeys } from './citation/subdivision.js';
import { firstIdentifier, type UnitAncestor } from './citation/unit-address.js';
import {
  BUILD_PRAGMAS,
  INDEXES,
  LAW_PLACE,
  REFERENCE_BASIS,
  SCHEMA_VERSION,
  TABLES,
} from './schema.js';
import type { BuildProgress, BuildResult, ReleaseInfo } from './types.js';
import { lawTarget, linkedProvision, provisionSections } from './uslm/law-links.js';
import { type LawName, readLawNames } from './uslm/law-names.js';
import { renderNotes } from './uslm/notes.js';
import { type RenderedText, renderText } from './uslm/render-text.js';
import { readSourceCredit } from './uslm/source-credit.js';
import { readTextCitations, type TextCitation } from './uslm/text-citations.js';
import { readUnitName } from './uslm/unit-heading.js';
import { detach, PROVISION_KINDS } from './uslm/uslm-node.js';
import { type UslmFileMeta, UslmReader, type UslmUnit } from './uslm/uslm-reader.js';
import { buildWordList } from './word-list.js';
import { type ZipEntry, ZipReader } from './zip-reader.js';

/** The zip is not the edition of the Code that was asked for. */
export class IndexBuildError extends Error {
  override readonly name = 'IndexBuildError';
}

export interface BuildOptions {
  /** Called after each file. */
  readonly onProgress?: (progress: BuildProgress) => void;
  /** Path of the new index. Nothing may exist there. */
  readonly outPath: string;
  readonly release: ReleaseInfo;
  readonly zipPath: string;
}

interface TitleFile {
  readonly entry: ZipEntry;
  /** `42`, `18a` */
  readonly title: string;
}

/** Title files in the order of the Code: by number, each appendix after its title. */
function listTitleFiles(entries: readonly ZipEntry[]): TitleFile[] {
  const files = entries
    .filter(({ name }) => /\.xml$/i.test(name))
    .map((entry) => {
      const [, number, appendix = ''] = /(?:^|\/)usc(\d+)(a?)\.xml$/i.exec(entry.name) ?? [];
      if (!number) throw new IndexBuildError(`The zip holds an unexpected file: ${entry.name}.`);
      return { entry, title: `${Number(number)}${appendix.toLowerCase()}` };
    });
  if (files.length === 0) throw new IndexBuildError('The zip holds no title files.');
  const order = ({ title }: TitleFile) =>
    Number.parseInt(title, 10) * 2 + Number(title.endsWith('a'));
  return files.sort((a, b) => order(a) - order(b));
}

/** Row of `units`, held until its title is complete. */
interface UnitRow extends UnitAncestor {
  readonly depth: number;
  firstNote: number | undefined;
  readonly id: number;
  key: string;
  readonly kind: string;
  readonly label: string | undefined;
  last: number;
  lastNote: number | undefined;
  noteCount: number;
  readonly parent: UnitRow | undefined;
  readonly position: number;
  sectionCount: number;
  readonly status: string | undefined;
}

/** Title 26 is not positive law, and cites its own sections by bare number all the same. */
const SELF_CITING_TITLE = '26';

/** Notes that quote the Code itself, where `of this title` keeps its meaning inside quotation marks. */
const CODE_QUOTING_TOPICS: ReadonlySet<string> = new Set(['amendments', 'priorProvisions']);
/** Notes that cite editions of the Code from before a title was re-enacted. */
const SUPERSEDED_TOPIC = 'historicalAndRevision';
const SHORT_TITLE_TOPICS: ReadonlySet<string> = new Set(['shortTitle', 'shortTitleOfAmendment']);

const PLAIN_RANGE = /^(\d+)\u{2013}(\d+)$/u;
const SECTION_LINK = /^\/us\/usc\/t(\d+a?)\/s([^/]+)(?:\/(.*))?$/;

/** What the three search indexes hold. Each has a `docsize` row for every text it was given. */
const SEARCHED_TEXTS = [
  `SELECT id, heading || ' ' || text AS words FROM texts WHERE id IN (SELECT id FROM text_fts_docsize)`,
  `SELECT id, coalesce(heading, '') || ' ' || text AS words FROM notes`,
  'SELECT id, name AS words FROM names',
];

const json = (values: readonly unknown[]): string | null =>
  values.length > 0 ? JSON.stringify(values) : null;

class IndexWriter {
  readonly counts = {
    linkedReferences: 0,
    names: 0,
    notes: 0,
    sections: 0,
    units: 0,
    wordingReferences: 0,
  };
  readonly #db: DatabaseSync;
  readonly #insert: Record<
    | 'law'
    | 'name'
    | 'nameFts'
    | 'note'
    | 'noteFts'
    | 'number'
    | 'reference'
    | 'text'
    | 'textFts'
    | 'title'
    | 'unit',
    StatementSync
  >;
  /** Rows of the current title. */
  #rows = new Map<number, UnitRow>();

  constructor(db: DatabaseSync) {
    this.#db = db;
    db.exec(BUILD_PRAGMAS);
    db.exec(TABLES);
    const insert = (table: string, columns: number | string): StatementSync =>
      db.prepare(
        typeof columns === 'number'
          ? `INSERT INTO ${table} VALUES(${Array(columns).fill('?').join(',')})`
          : `INSERT INTO ${table}(${columns}) VALUES(${columns.replace(/\w+/g, '?')})`,
      );
    this.#insert = {
      law: insert('laws', 7),
      name: insert('names', 5),
      nameFts: insert('name_fts', 'rowid,name'),
      note: insert('notes', 8),
      noteFts: insert('note_fts', 'rowid,heading,text'),
      number: insert('section_numbers', 5),
      reference: insert('refs', 8),
      text: insert('texts', 7),
      textFts: insert('text_fts', 'rowid,heading,text'),
      title: insert('titles', 4),
      unit: insert('units', 18),
    };
  }

  /** Stores everything a unit holds. Units arrive when they close, so after those inside them. */
  addUnit(unit: UslmUnit, meta: UslmFileMeta): void {
    const row = this.#rowOf(unit);
    row.last = unit.last;
    const isProvision = PROVISION_KINDS.has(unit.kind);
    this.#addText(unit, row, meta);
    this.#addHeadingLaws(unit, row);
    this.#addNotes(unit, row, meta);
    const { parent } = row;
    if (parent) {
      parent.sectionCount += isProvision ? 1 : row.sectionCount;
      parent.firstNote ??= row.firstNote;
      parent.lastNote = row.lastNote ?? parent.lastNote;
    }
    if (unit.kind === 'section') this.counts.sections++;
    this.counts.units++;
  }

  /** Row of a unit, made when the first unit inside it closes. */
  #rowOf(unit: UslmUnit): UnitRow {
    const known = this.#rows.get(unit.id);
    if (known) return known;
    const { heading, label, num } = readUnitName(unit);
    const row: UnitRow = {
      id: unit.id,
      key: '',
      kind: unit.kind,
      heading: detach(heading),
      label: label && detach(label),
      depth: unit.depth,
      position: unit.position,
      parent: unit.parent && this.#rowOf(unit.parent),
      status: unit.status,
      last: unit.last,
      firstNote: undefined,
      lastNote: undefined,
      noteCount: 0,
      sectionCount: 0,
      ...(unit.identifier && { identifier: unit.identifier }),
      ...(num && { num: detach(num) }),
    };
    this.#rows.set(unit.id, row);
    return row;
  }

  /** Stores the text, credit, and footnotes of a unit. Most hierarchy units have none of them. */
  #addText(unit: UslmUnit, row: UnitRow, meta: UslmFileMeta): void {
    const { identifier } = unit;
    // A list or a range is a placeholder, and holds no subdivisions of its own.
    const base = identifier && !/ |\.\.\./.test(identifier) ? identifier : undefined;
    const rendered = renderText(unit.body, {
      ...(base && { base }),
      footnotesFrom: [unit.number, unit.heading].filter((element) => element !== undefined),
    });
    const { footnotes, links, outline, text } = rendered;
    const credit = unit.credit && readSourceCredit(unit.credit);
    const isProvision = PROVISION_KINDS.has(unit.kind);
    if (!isProvision && !text && !credit && footnotes.length === 0) return;
    this.#insert.text.run(
      unit.id,
      row.heading,
      text,
      json(outline),
      json([...footnotes, ...(credit?.footnotes ?? [])]),
      credit?.text ?? null,
      json((credit?.entries ?? []).map(({ entry }) => entry)),
    );
    // Placeholders stay out of the text search: their headings say only that the text is gone.
    if (!unit.status && (text || isProvision)) {
      this.#insert.textFts.run(unit.id, row.heading, text);
    }
    if (text) {
      const keys = subdivisionKeys('', outline).map((key) => key.slice(1));
      this.#addLinks(rendered, unit.id, null, LAW_PLACE.text, keys);
      const citations = readTextCitations(text, {
        title: meta.number,
        links,
        bareMeansSameTitle: meta.positiveLaw || meta.number === SELF_CITING_TITLE,
        quotesOtherActs: false,
      });
      this.#addWordingReferences(citations, unit.id, null, (at) => {
        let innermost: string | null = null;
        for (const [index, [, , start, , end]] of outline.entries()) {
          if (start > at) break;
          if (at < end) innermost = keys[index] ?? null;
        }
        return innermost;
      });
    }
    if (credit) {
      const seen = new Set<string>();
      for (const { at, entry } of credit.entries) {
        const { law, provision } = entry;
        if (law) this.#addLaw(law, unit.id, LAW_PLACE.sourceCredit, null, provision, at, seen);
      }
    }
    if (text) {
      const law = credit?.entries.find(({ entry }) => entry.law)?.entry.law;
      const givesShortTitle = /short title/i.test(row.heading);
      this.#addNames(
        readLawNames(text, { givesShortTitle, source: 'section' }),
        unit.id,
        null,
        law,
      );
    }
  }

  #addHeadingLaws({ heading, id }: UslmUnit, { status }: UnitRow): void {
    if (!heading || !status) return;
    this.#addLinks(renderText(heading.children), id, null, LAW_PLACE.heading, []);
  }

  #addNotes(unit: UslmUnit, row: UnitRow, meta: UslmFileMeta): void {
    for (const note of renderNotes(unit.notes)) {
      const id = ++this.counts.notes;
      const { footnotes, group, heading, links, number, text, topic } = note;
      this.#insert.note.run(
        id,
        unit.id,
        number,
        topic ?? null,
        group ?? null,
        heading ?? null,
        text,
        json(footnotes),
      );
      this.#insert.noteFts.run(id, heading ?? '', text);
      row.firstNote ??= id;
      row.lastNote = id;
      row.noteCount++;
      this.#addLinks(note, unit.id, id, LAW_PLACE.note, []);
      if (topic !== SUPERSEDED_TOPIC) {
        const citations = readTextCitations(text, {
          title: meta.number,
          links,
          bareMeansSameTitle: false,
          quotesOtherActs: !CODE_QUOTING_TOPICS.has(topic ?? ''),
        });
        this.#addWordingReferences(citations, unit.id, id, () => null);
      }
      const givesShortTitle =
        SHORT_TITLE_TOPICS.has(topic ?? '') || (heading ?? '').startsWith('Short Title');
      this.#addNames(readLawNames(text, { givesShortTitle, source: 'note' }), unit.id, id);
    }
  }

  /** Stores OLRC's links to sections and laws. `keys` are the paths of the outline's entries. */
  #addLinks(
    { links, text }: RenderedText,
    unit: number,
    note: number | null,
    place: number,
    keys: readonly string[],
  ): void {
    const seen = new Set<string>();
    for (const link of links) {
      const section = SECTION_LINK.exec(link.href);
      if (section) {
        if (place === LAW_PLACE.heading) continue;
        const [, title = '', number = '', path = ''] = section;
        const from = link.entry === undefined ? null : (keys[link.entry] ?? null);
        this.#insert.reference.run(
          title,
          number.toLowerCase(),
          path,
          unit,
          note,
          from,
          link.start,
          REFERENCE_BASIS.link,
        );
        continue;
      }
      const target = lawTarget(link.href);
      if (target) {
        this.#addLaw(target.law, unit, place, note, linkedProvision(text, link), link.start, seen);
      }
    }
  }

  /** Stores a law once for each provision of it that a place names. */
  #addLaw(
    law: string,
    unit: number,
    place: number,
    note: number | null,
    provision: string | undefined,
    at: number,
    seen: Set<string>,
  ): void {
    const key = `${law} ${provision ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    const sections = provision && provisionSections(provision);
    this.#insert.law.run(law, unit, place, note, provision ?? null, sections ?? null, at);
  }

  #addWordingReferences(
    citations: readonly TextCitation[],
    unit: number,
    note: number | null,
    subdivisionAt: (at: number) => string | null,
  ): void {
    for (const { at, number, path, title } of citations) {
      this.#insert.reference.run(
        title,
        number.toLowerCase(),
        path,
        unit,
        note,
        subdivisionAt(at),
        at,
        REFERENCE_BASIS.wording,
      );
    }
  }

  #addNames(names: readonly LawName[], unit: number, note: number | null, law?: string): void {
    for (const { law: noteLaw = law, name } of names) {
      const id = ++this.counts.names;
      this.#insert.name.run(id, name, unit, note, noteLaw ?? null);
      this.#insert.nameFts.run(id, name);
    }
  }

  /** Writes the units of a complete title, now that its repeated identifiers are known. */
  finishTitle(meta: UslmFileMeta): void {
    const rows = [...this.#rows.values()].sort((a, b) => a.id - b.id);
    this.#rows = new Map();
    const totals = new Map<string, number>();
    for (const { identifier } of rows) {
      if (identifier) totals.set(identifier, (totals.get(identifier) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    const addresses = new Map<string, number>();
    const count = (uses: Map<string, number>, value: string): number => {
      const next = (uses.get(value) ?? 0) + 1;
      uses.set(value, next);
      return next;
    };
    for (const row of rows) {
      const { heading, identifier, kind, num, parent } = row;
      if (identifier) {
        row.key =
          totals.get(identifier) === 1 ? identifier : `${identifier}~${count(seen, identifier)}`;
      } else row.key = parent ? `${parent.key}/~${row.position}` : `/us/usc/t${meta.number}`;
      const address = {
        ancestors: ancestorsOf(row),
        heading,
        kind,
        occurrence: identifier ? count(addresses, firstIdentifier(identifier)) : 1,
        title: meta.number,
        ...(identifier && { identifier }),
        ...(num && { num }),
      };
      this.#insert.unit.run(
        row.id,
        row.key,
        identifier ?? null,
        meta.number,
        kind,
        num ?? null,
        row.label ?? null,
        formatCitation(address) ?? null,
        heading,
        row.status ?? null,
        parent?.id ?? null,
        row.depth,
        row.last,
        row.firstNote ?? null,
        row.lastNote ?? null,
        row.sectionCount,
        row.noteCount,
        sourceUrlPath(address) ?? null,
      );
      if (!parent) this.#insert.title.run(meta.number, row.id, heading, Number(meta.positiveLaw));
      if (kind === 'section' && identifier)
        this.#addSectionNumbers(identifier, meta.number, row.id);
    }
  }

  #addSectionNumbers(identifier: string, title: string, unit: number): void {
    const named = sectionNumbers(identifier);
    if (!named) return;
    const keys = named.numbers.map(sortKey);
    if (named.range) this.#insert.number.run(title, keys[0] ?? '', keys[1] ?? '', 2, unit);
    else for (const key of keys) this.#insert.number.run(title, key, key, 1, unit);
  }

  /** Creates the indexes and settles which sections the wording cites. */
  finish(release: ReleaseInfo): void {
    const db = this.#db;
    db.exec('BEGIN');
    const meta = db.prepare('INSERT INTO meta VALUES(?,?)');
    meta.run('schema_version', String(SCHEMA_VERSION));
    meta.run('release_point', release.releasePoint);
    meta.run('current_through', release.currentThrough);
    meta.run('built_at', new Date().toISOString());
    db.exec('COMMIT');
    // One at a time, so that a worker told to stop does so between two of them.
    for (const statement of INDEXES) db.exec(statement);
    this.#settleReferences();
    buildWordList(db, SEARCHED_TEXTS);
    db.exec('ANALYZE');
  }

  /**
   * Stores a range under its two ends, and drops wording citations of sections that do not exist.
   * `3114–3116` names a section or a range, and only the finished table can tell.
   */
  #settleReferences(): void {
    const db = this.#db;
    const exists = db.prepare(
      `SELECT 1 FROM section_numbers WHERE title = ? AND lo = ?
       UNION ALL
       SELECT 1 WHERE EXISTS (SELECT 1 FROM (SELECT hi FROM section_numbers WHERE title = ? AND lo <= ? AND tier = 2 ORDER BY lo DESC LIMIT 1) WHERE hi >= ?)`,
    );
    const resolves = (title: string, number: string): boolean => {
      const key = sortKey(number);
      return exists.get(title, key, title, key, key) !== undefined;
    };
    const cites = 'title = ? AND num = ? AND basis = ?';
    const drop = db.prepare(`DELETE FROM refs WHERE ${cites}`);
    const addEnd = db.prepare(
      `INSERT INTO refs SELECT title, ?, path, unit, note, from_path, at, basis FROM refs WHERE ${cites}`,
    );
    const keepStart = db.prepare(`UPDATE refs SET num = ?, path = '' WHERE ${cites}`);
    const cited = db.prepare('SELECT DISTINCT title, num, basis FROM refs').all() as unknown as {
      basis: number;
      num: string;
      title: string;
    }[];
    db.exec('BEGIN');
    for (const { basis, num, title } of cited) {
      if (resolves(title, num)) continue;
      const [, from = '', to = ''] = PLAIN_RANGE.exec(num) ?? [];
      if (Number(from) < Number(to) && resolves(title, from) && resolves(title, to)) {
        addEnd.run(to, title, num, basis);
        keepStart.run(from, title, num, basis);
      } else if (basis === REFERENCE_BASIS.wording) drop.run(title, num, basis);
    }
    db.exec('COMMIT');
    const count = db.prepare('SELECT count(*) AS total FROM refs WHERE basis = ?');
    const totalOf = (basis: number) => (count.get(basis) as { total: number }).total;
    this.counts.linkedReferences = totalOf(REFERENCE_BASIS.link);
    this.counts.wordingReferences = totalOf(REFERENCE_BASIS.wording);
  }
}

function ancestorsOf(row: UnitRow): UnitRow[] {
  const ancestors: UnitRow[] = [];
  for (let unit = row.parent; unit; unit = unit.parent) ancestors.unshift(unit);
  return ancestors;
}

/**
 * Reads every title in the zip and writes a complete index. The caller checks the result, and
 * deletes the file when this throws.
 *
 * @throws {IndexBuildError} when the zip is not the release point asked for.
 * @throws {ZipError} when the zip is damaged.
 * @throws {UslmError} when a title is not complete.
 */
export async function buildIndex(options: BuildOptions): Promise<BuildResult> {
  const { onProgress, outPath, release, zipPath } = options;
  await using zip = await ZipReader.open(zipPath);
  const files = listTitleFiles(zip.entries);
  // In defensive mode SQLite ignores `journal_mode=OFF` and keeps a journal nobody will read.
  using db = new DatabaseSync(outPath, { defensive: false });
  const writer = new IndexWriter(db);
  let lastId = 0;
  onProgress?.({ done: 0, total: files.length });
  for (const [index, { entry, title }] of files.entries()) {
    db.exec('BEGIN');
    const reader = new UslmReader((unit, meta) => writer.addUnit(unit, meta), lastId);
    for await (const chunk of zip.readText(entry)) reader.write(chunk);
    const meta = reader.end();
    if (meta.releasePoint !== release.releasePoint || meta.number !== title) {
      throw new IndexBuildError(
        `${entry.name} holds title ${meta.number} at release point ${meta.releasePoint}, not title ${title} at ${release.releasePoint}.`,
      );
    }
    writer.finishTitle(meta);
    db.exec('COMMIT');
    ({ lastId } = reader);
    onProgress?.({ done: index + 1, total: files.length });
  }
  writer.finish(release);
  return { files: files.map(({ entry }) => entry.name), ...writer.counts };
}
