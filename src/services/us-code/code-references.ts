/**
 * @fileoverview Which provisions of an index cite a section, and which places name a law.
 * @module services/us-code/code-references
 */

import { formatPath, formatRange, formatSection } from './citation/format-citation.js';
import { placeKeys } from './citation/range-key.js';
import { between, type Condition, EVERYTHING, unitRange } from './condition.js';
import type { IndexReader } from './index-reader.js';
import { noteReference } from './note-reference.js';
import { LAW_PLACE, REFERENCE_BASIS, REVISED_STATUTES } from './schema.js';
import type {
  LawReferenceTarget,
  PageRequest,
  ReferenceCounts,
  ReferenceFilter,
  ReferencePlace,
  ReferenceRow,
  SectionReferenceCounts,
  SectionTarget,
  UnitSummary,
} from './types.js';
import { lawScopes } from './uslm/law-scope.js';

interface LawMatches {
  readonly condition: Condition;
  readonly divisions: readonly string[];
  readonly omitted: number;
}

/** Longer than any text, so that adding it to a position sorts behind every other. */
const AFTER_ANY_TEXT = 1e9;

const SNIPPET_BEFORE = 120;
const SNIPPET_AFTER = 160;

/** Order of places inside one unit: the way they are printed. */
const placeOrder = (column: string): string =>
  `CASE ${column} WHEN ${LAW_PLACE.heading} THEN 0 WHEN ${LAW_PLACE.text} THEN 1 WHEN ${LAW_PLACE.sourceCredit} THEN 2 ELSE 3 END`;
const PLACE_CODES = {
  heading: LAW_PLACE.heading,
  note: LAW_PLACE.note,
  source_credit: LAW_PLACE.sourceCredit,
  text: LAW_PLACE.text,
} satisfies Record<ReferencePlace, number>;
const PLACE_NAMES = new Map<number, ReferencePlace>(
  Object.entries(PLACE_CODES).map(([name, code]) => [code, name as ReferencePlace]),
);

/** The references of one index. */
export class CodeReferences {
  readonly #reader: IndexReader;
  readonly #summaryOf: (unitId: number) => UnitSummary;

  /** @param summaryOf what a row says about the unit that cites. */
  constructor(reader: IndexReader, summaryOf: (unitId: number) => UnitSummary) {
    this.#reader = reader;
    this.#summaryOf = summaryOf;
  }

  /** Citations of a section number, a section's own and those of a number without one included. */
  countByNumber(title: string, sectionNumber: string): number {
    return this.#reader.count(
      'SELECT count(*) AS total FROM refs WHERE title = ? AND num = ?',
      title,
      sectionNumber.toLowerCase(),
    );
  }

  /**
   * Provisions that cite a section, or a range around it, in document order, without the section's
   * own.
   */
  toSection(
    target: SectionTarget,
    filter: ReferenceFilter,
    { limit, offset }: PageRequest,
  ): readonly ReferenceRow[] {
    if (!citesSections(filter.foundIn)) return [];
    const { sql, values } = citations(
      target,
      filter,
      'NOT IN',
      'r.unit AS unit, r.note AS note, r.from_path, r.at AS at, n.number, n.topic, n.heading',
      'LEFT JOIN notes n ON n.id = r.note',
    );
    const readText = this.#textReader();
    return this.#reader
      .all<{
        at: number;
        basis: number;
        first: string | null;
        from_path: string | null;
        heading: string | null;
        last: string | null;
        note: number | null;
        number: number | null;
        path: string;
        topic: string | null;
        unit: number;
      }>(`${sql} ORDER BY unit, note, at LIMIT ? OFFSET ?`, ...values, limit, offset)
      .map(({ at, basis, first, from_path, heading, last, note, number, path, topic, unit }) => ({
        unit: this.#summaryOf(unit),
        foundIn: note === null ? 'text' : 'note',
        basis: basis === REFERENCE_BASIS.link ? 'link' : 'wording',
        cites:
          first !== null && last !== null
            ? formatRange(target.title, first, last)
            : `${formatSection(target.title, target.sectionNumber)}${formatPath(path)}`,
        snippet: excerpt(readText(note === null ? 'text' : 'note', note ?? unit), at),
        ...(from_path && { subdivision: formatPath(from_path.replace(/~\d+/g, '')) }),
        ...(number !== null && { note: noteReference({ heading, number, topic }) }),
      }));
  }

  /** Counts for the rows of {@link toSection}. */
  countToSection(target: SectionTarget, filter: ReferenceFilter): SectionReferenceCounts {
    const none = { total: 0, citingUnits: 0, ranges: 0, selfReferences: 0 };
    if (!citesSections(filter.foundIn)) return none;
    const others = citations(target, filter, 'NOT IN', 'r.unit');
    const counts = this.#reader.get<Omit<SectionReferenceCounts, 'selfReferences'>>(
      `SELECT count(*) AS total, count(DISTINCT unit) AS citingUnits, count(first) AS ranges
       FROM (${others.sql})`,
      ...others.values,
    );
    const own = citations(target, filter, 'IN', 'r.unit');
    const selfReferences =
      target.ownUnits.length === 0
        ? 0
        : this.#reader.count(`SELECT count(*) AS total FROM (${own.sql})`, ...own.values);
    return { ...none, ...counts, selfReferences };
  }

  /**
   * Citations of a section, or of a range around it, that name none of its subdivisions, without
   * the section's own.
   */
  countToWholeSection(target: SectionTarget, filter: ReferenceFilter): number {
    if (!citesSections(filter.foundIn)) return 0;
    const { sql, values } = citations({ ...target, path: '' }, filter, 'NOT IN', 'r.unit');
    return this.#reader.count(`SELECT count(*) AS total FROM (${sql}) WHERE path = ''`, ...values);
  }

  /** Restrict individual mentions before grouping them by place. Keep the same selection for both reads. */
  #matches(target: LawReferenceTarget, filter: ReferenceFilter): LawMatches {
    const condition = lawCondition(target, filter);
    const { scope, section } = target;
    if (!scope) return { condition, divisions: [], omitted: 0 };
    const divisions = new Set<string>();
    const included = new Set<string>();
    const missing = new Set<string>();
    const ids = new Set<number>();
    const number = section?.toLowerCase();
    const candidates = this.#reader.all<{
      id: number;
      unit: number;
      place: number;
      note: number | null;
      provision: string | null;
    }>(
      `SELECT l.rowid AS id, l.unit, l.place, l.note, l.provision
       FROM laws l CROSS JOIN units u ON u.id = l.unit WHERE ${condition.sql}`,
      ...condition.values,
    );
    for (const row of candidates) {
      const key = `${row.unit}/${row.place}/${row.note}`;
      for (const { division, title } of lawScopes(row.provision, number)) {
        if (
          (scope.division && division && scope.division !== division) ||
          (scope.title && title && scope.title !== title)
        )
          continue;
        if ((scope.division && !division) || (scope.title && !title)) {
          missing.add(key);
          continue;
        }
        if (!scope.division && division) divisions.add(division);
        ids.add(row.id);
        included.add(key);
        if (scope.division) break;
      }
    }
    for (const key of included) missing.delete(key);
    return {
      condition: {
        sql: 'l.rowid IN (SELECT value FROM json_each(?))',
        values: [JSON.stringify([...ids])],
      },
      divisions: [...divisions].sort(),
      omitted: missing.size,
    };
  }

  /** The page and totals, including otherwise eligible places lacking an explicit level. */
  lawPage(target: LawReferenceTarget, filter: ReferenceFilter, page: PageRequest) {
    const { condition, divisions, omitted } = this.#matches(target, filter);
    const section = target.section?.toLowerCase();
    // An unscoped number can recur across divisions. Keep all places, including former numbers.
    const unscoped =
      section && !target.scope
        ? this.#reader
            .all<{ provision: string }>(
              `SELECT DISTINCT l.provision FROM laws l CROSS JOIN units u ON u.id = l.unit
           WHERE ${condition.sql} AND l.provision LIKE '%div%'`,
              ...condition.values,
            )
            .flatMap(({ provision }) =>
              lawScopes(provision, section).flatMap(({ division }) => division ?? []),
            )
        : [];
    return [
      {
        ...this.#lawCount(condition),
        divisions: unscoped.length ? [...new Set(unscoped)].sort() : divisions,
        omitted,
      },
      this.#lawRows(target, condition, page),
    ] as const;
  }

  /**
   * Places that name a law, one row for each, in document order. A row is about the first mention
   * that names a provision, or the first of all when none does.
   */
  toLaw(
    target: LawReferenceTarget,
    filter: ReferenceFilter,
    page: PageRequest,
  ): readonly ReferenceRow[] {
    return this.#lawRows(target, this.#matches(target, filter).condition, page);
  }

  #lawRows(
    target: LawReferenceTarget,
    { sql, values }: Condition,
    { limit, offset }: PageRequest,
  ): readonly ReferenceRow[] {
    const readText = this.#textReader();
    return this.#reader
      .all<{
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
           ORDER BY l.unit, ${placeOrder('l.place')}, l.note LIMIT ? OFFSET ?)
         SELECT p.*, n.number, n.topic, n.heading FROM places p LEFT JOIN notes n ON n.id = p.note
         ORDER BY p.unit, ${placeOrder('p.place')}, p.note`,
        ...values,
        limit,
        offset,
      )
      .map(({ at, heading, note, number, place, provision, topic, unit }) => {
        const foundIn = PLACE_NAMES.get(place) ?? 'text';
        const summary = this.#summaryOf(unit);
        return {
          unit: summary,
          foundIn,
          basis: target.law === REVISED_STATUTES ? 'wording' : 'link',
          snippet:
            foundIn === 'heading' ? summary.heading : excerpt(readText(foundIn, note ?? unit), at),
          ...(provision && { cites: provision }),
          ...(number !== null && { note: noteReference({ heading, number, topic }) }),
        };
      });
  }

  /** Counts for the rows of {@link toLaw}. */
  countToLaw(target: LawReferenceTarget, filter: ReferenceFilter): ReferenceCounts {
    return this.#lawCount(this.#matches(target, filter).condition);
  }

  #lawCount({ sql, values }: Condition): ReferenceCounts {
    const counts = this.#reader.get<{ total: number; units: number }>(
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
        const row =
          this.#reader.get<{ words: string | null }>(queries[place], id) ??
          this.#reader.fail(`The index refers to the ${place} ${id}, which it does not hold.`);
        text = row.words ?? '';
        last = wanted;
      }
      return text;
    };
  }
}

/** The words around an offset, moved out to word boundaries. */
function excerpt(text: string, at: number): string {
  let start = Math.max(0, at - SNIPPET_BEFORE);
  let end = Math.min(text.length, at + SNIPPET_AFTER);
  while (start > 0 && !/\s/.test(text[start - 1] ?? '')) start--;
  while (end < text.length && !/\s/.test(text[end] ?? '')) end++;
  return text.slice(start, end).trim();
}

/** Whether citations of sections are stored for a place. Headings and credits only name laws. */
function citesSections(place: ReferencePlace | undefined): boolean {
  return place === undefined || place === 'text' || place === 'note';
}

/**
 * Query for what cites a target, with `columns` and those that tell a range from a citation of the
 * target itself. `operator` keeps or leaves out what the section's own units say.
 */
function citations(
  target: SectionTarget,
  filter: ReferenceFilter,
  operator: 'IN' | 'NOT IN',
  columns: string,
  joined = '',
): Condition {
  const own = ownUnits(target, operator);
  const shared = placeCondition(filter);
  const select = (more: string, table: string, { sql, values }: Condition): Condition => ({
    sql: `SELECT ${columns}, ${more} FROM ${table} r CROSS JOIN units u ON u.id = r.unit ${joined}
          WHERE ${sql}${shared.sql}${own.sql}`,
    values: [...values, ...shared.values, ...own.values],
  });
  const direct = select(
    'r.basis, r.path, NULL AS first, NULL AS last',
    'refs',
    targetCondition(target),
  );
  const around = rangeCondition(target);
  if (!around) return direct;
  const ranges = select(`${REFERENCE_BASIS.wording}, '', r.first, r.last`, 'ref_ranges', around);
  return {
    sql: `${direct.sql} UNION ALL ${ranges.sql}`,
    values: [...direct.values, ...ranges.values],
  };
}

/** Condition on `refs r`. A subdivision stands for itself and everything below it. */
function targetCondition({ path, sectionNumber, title }: SectionTarget): Condition {
  const cited = [title, sectionNumber.toLowerCase()];
  if (path === '') return { sql: 'r.title = ? AND r.num = ?', values: cited };
  return {
    sql: 'r.title = ? AND r.num = ? AND (r.path = ? OR (r.path > ? AND r.path < ?))',
    // `0` follows `/`, so the last two bound every path below this one.
    values: [...cited, path, `${path}/`, `${path}0`],
  };
}

/**
 * Condition on `ref_ranges r` for the ranges that a target stands inside. Undefined when it can
 * stand in none.
 */
function rangeCondition(target: SectionTarget): Condition | undefined {
  const { ownUnits: units, path, sectionNumber, title } = target;
  const keys = placeKeys({ number: sectionNumber, path });
  if (units.length === 0 || keys.length === 0) return;
  return {
    sql: `r.title = ? AND (${keys.map(() => '(r.lo < ? AND r.hi > ?)').join(' OR ')})`,
    values: [title, ...keys.flatMap((key) => [key, key])],
  };
}

/** Conditions of a filter on a row `r` of either table and its unit `u`. */
function placeCondition({ currentOnly, foundIn, within }: ReferenceFilter): Condition {
  const scope = between('r.unit', within, unitRange);
  const place = foundIn && ` AND r.note IS ${foundIn === 'text' ? 'NULL' : 'NOT NULL'}`;
  return {
    sql: `${place ?? ''}${currentOnly ? ' AND u.status IS NULL' : ''}${scope.sql}`,
    values: scope.values,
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
