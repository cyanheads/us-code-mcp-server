/**
 * @fileoverview Finds the laws that OLRC gives with a name.
 * @module services/us-code/named-laws
 */

import { formatSection } from './citation/format-citation.js';
import { normalizeCitation } from './citation/normalize-citation.js';
import type { NameReading } from './citation/parse-named-law.js';
import { isSectionNumber, sortKey } from './citation/section-number.js';
import type { IndexReader } from './index-reader.js';
import type { StoredCreditEntry } from './types.js';

/** A section of a positive-law title that a named act's section number can refer to. */
export interface PositiveLawSection {
  /** `17 U.S.C. § 107`, using OLRC's spelling of the number when the unit carries it alone. */
  readonly citation: string;
  readonly heading: string;
  readonly key: string;
  /** True when the title holds more than one section with this number, so callers need the key. */
  readonly repeated: boolean;
}

/** A place where OLRC gives a name. */
export interface StoredName {
  /** Key of the law. Absent where OLRC gives none with the name. */
  readonly law?: string;
  /** As printed. */
  readonly name: string;
  /** Id of the note that gives it. Absent for the text of a section. */
  readonly note?: number;
  readonly unit: number;
  /** Year at the end of the name: `1973`, `1998 and 1999`. */
  readonly year?: string;
}

/** What OLRC has under a name. One of the two lists is not empty. */
export interface NameMatch {
  /** The same name with another year, or with one where the name asked for has none. */
  readonly namesakes: readonly StoredName[];
  /** The way to read the citation that led here. */
  readonly reading: NameReading;
  /** The name itself, in the order of the Code. */
  readonly rows: readonly StoredName[];
}

/**
 * What a law gives in the words that give a name, and is none: `this Act`, `special court`, and the
 * form of a citation, `Title 18, U.S.C., \u{a7} \u{2014}`.
 */
const NO_NAME = /^(?!the )[a-z]|^the [a-z]|\bU\. ?S\. ?C\.|\bUnited States Code\b/;
/** ` of 1973`, `, 1947`, ` for Fiscal Year 1987`, `, Fiscal Years 1998 and 1999`, without commas. */
const YEAR = / (?:of |for )?(?:fiscal years? )?(\d{4}(?: and \d{4})?)$/;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

interface NameKey {
  readonly words: string;
  readonly year?: string;
}

/**
 * What the spellings of a name share: no regard to case, dashes, quotation marks, commas, `&` for
 * `and`, a leading article, and a closing `as amended`. No names of different laws in the Code differ
 * only in those.
 */
function keyOf(name: string): NameKey {
  const words = normalizeCitation(name)
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replaceAll(',', ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/^the /, '')
    .replace(/ as amended$/, '');
  const [ending = '', year] = YEAR.exec(words) ?? [];
  return year === undefined ? { words } : { words: words.slice(0, -ending.length), year };
}

/** The names of one index. They are read once, when the first is asked for. */
export class NamedLaws {
  /** Rows by the words of their name without its year, in the order of the Code. */
  #byWords: ReadonlyMap<string, readonly StoredName[]> | undefined;
  readonly #reader: IndexReader;

  constructor(reader: IndexReader) {
    this.#reader = reader;
  }

  #names() {
    this.#byWords ??= Map.groupBy(
      this.#reader
        .all<{ law: string | null; name: string; note: number | null; unit: number }>(
          'SELECT name, law, unit, note FROM names ORDER BY id',
        )
        .filter(({ name }) => !NO_NAME.test(name))
        .map(({ law, name, note, unit }) => {
          const { words, year } = keyOf(name);
          return {
            name,
            unit,
            words,
            ...(law !== null && { law }),
            ...(note !== null && { note }),
            ...(year !== undefined && { year }),
          };
        }),
      ({ words }) => words,
    );
    return this.#byWords;
  }

  /**
   * What the Code has under a name, for the first of several readings that it has something for.
   * Undefined when no law has the name in any year.
   */
  find(readings: readonly NameReading[]): NameMatch | undefined {
    const matches = readings.map((reading) => ({ reading, ...this.#match(reading.name) }));
    return (
      matches.find(({ rows }) => rows.length > 0) ??
      matches.find(({ namesakes }) => namesakes.length > 0)
    );
  }

  /**
   * Names are compared as a whole. One without its year also stands for those that add a year, when
   * none is as given.
   */
  #match(name: string): Omit<NameMatch, 'reading'> {
    const { words, year } = keyOf(name);
    const all = this.#names().get(words) ?? [];
    const exact = all.filter((row) => row.year === year);
    if (exact.length > 0) {
      const dated = all.filter((row) => row.year !== undefined);
      return { rows: exact, namesakes: year === undefined ? dated : [] };
    }
    return year === undefined ? { rows: all, namesakes: [] } : { rows: [], namesakes: all };
  }

  /**
   * The law that opens the source credit of a unit. Undefined for an old act that OLRC links by its
   * date alone, which no citation can give.
   */
  enactingLaw(unitId: number): string | undefined {
    const law = this.#credits(unitId).find((entry) => entry.law)?.law;
    return law && DATE_ONLY.test(law) ? undefined : law;
  }

  /**
   * Sections in positive-law titles where `rows` stand that carry `section` and are tied to a
   * matched law of that title — by the section's source credit or by the title's `enacting` note.
   */
  positiveLawSections(rows: readonly StoredName[], section: string): readonly PositiveLawSection[] {
    if (!isSectionNumber(section)) return [];
    const byTitle = new Map<string, { readonly laws: Set<string>; readonly titleUnit: number }>();
    for (const { law, unit } of rows) {
      if (law === undefined) continue;
      const title = this.#reader.get<{ title: string; title_unit: number }>(
        'SELECT u.title, t.unit AS title_unit FROM units u JOIN titles t ON t.number = u.title WHERE u.id = ? AND t.positive_law = 1',
        unit,
      );
      if (!title) continue;
      let entry = byTitle.get(title.title);
      if (!entry) {
        entry = { laws: new Set(), titleUnit: title.title_unit };
        byTitle.set(title.title, entry);
      }
      entry.laws.add(law);
    }
    if (byTitle.size === 0) return [];

    const key = sortKey(section);
    const lower = section.toLowerCase();
    const found: PositiveLawSection[] = [];
    for (const [title, { laws, titleUnit }] of byTitle) {
      const candidates = this.#reader.all<{
        heading: string;
        id: number;
        key: string;
        num: string | null;
        status: string | null;
      }>(
        `SELECT u.id, u.key, u.num, u.heading, u.status
         FROM section_numbers s JOIN units u ON u.id = s.unit
         WHERE s.title = ? AND s.lo = ? AND s.tier = 1
         ORDER BY u.id`,
        title,
        key,
      );
      if (candidates.length === 0) continue;
      let enacted: boolean | undefined;
      const matched = candidates.filter((candidate) => {
        if (
          this.#credits(candidate.id).some(
            (entry) => entry.law !== undefined && laws.has(entry.law),
          )
        ) {
          return true;
        }
        enacted ??= this.#enactsTitle(titleUnit, laws);
        return enacted;
      });
      if (matched.length === 0) continue;
      const live = matched.filter(({ status }) => status === null);
      const liveTotal = candidates.filter(({ status }) => status === null).length;
      const repeated = (liveTotal > 0 ? liveTotal : candidates.length) > 1;
      for (const candidate of live.length > 0 ? live : matched) {
        const printed = candidate.num?.toLowerCase() === lower ? candidate.num : section;
        found.push({
          citation: formatSection(title, printed),
          heading: candidate.heading,
          key: candidate.key,
          repeated,
        });
      }
    }
    return found;
  }

  #credits(unitId: number): readonly StoredCreditEntry[] {
    const row = this.#reader.get<{ credits: string | null }>(
      'SELECT credits FROM texts WHERE id = ?',
      unitId,
    );
    return this.#reader.parseList<StoredCreditEntry>(row?.credits);
  }

  #enactsTitle(titleUnit: number, laws: ReadonlySet<string>): boolean {
    for (const law of laws) {
      const hit = this.#reader.get<{ found: number }>(
        `SELECT 1 AS found FROM notes n JOIN laws l ON l.note = n.id
         WHERE n.unit = ? AND n.topic = 'enacting' AND l.law = ? LIMIT 1`,
        titleUnit,
        law,
      );
      if (hit !== undefined) return true;
    }
    return false;
  }
}
