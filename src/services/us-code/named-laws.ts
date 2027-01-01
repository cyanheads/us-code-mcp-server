/**
 * @fileoverview Finds the laws that OLRC gives with a name, the names that hold some words, and the
 * sections of the Code that a section number can mean with a name.
 * @module services/us-code/named-laws
 */

import { formatSection } from './citation/format-citation.js';
import { normalizeCitation } from './citation/normalize-citation.js';
import type { NameReading } from './citation/parse-named-law.js';
import { isSectionNumber, sortKey } from './citation/section-number.js';
import type { IndexReader } from './index-reader.js';
import { LAW_PLACE } from './schema.js';
import type { StoredCreditEntry } from './types.js';

/** A section of a positive-law title that a named act's section number can refer to. */
export interface PositiveLawSection {
  /** `17 U.S.C. § 107`, using OLRC's spelling of the number when the unit carries it alone. */
  readonly citation: string;
  readonly heading: string;
  readonly key: string;
  /** The names that lead to it, as printed. */
  readonly names: readonly string[];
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

/** The names that hold every word of one that is none itself. */
export interface WordMatch {
  /** Whether the one word that tells something is an acronym in each of the names: `IDEA`. */
  readonly isAcronym: boolean;
  /** The way to read the citation that led here. */
  readonly reading: NameReading;
  /** In the order of the Code, with a law or without one. Never empty. */
  readonly rows: readonly StoredName[];
  /** The words that were looked for, in lower case: a query that finds the same names. */
  readonly words: string;
}

/**
 * What a law gives in the words that give a name, and is none: `this Act`, `special court`, and the
 * form of a citation, `Title 18, U.S.C., \u{a7} \u{2014}`.
 */
const NO_NAME = /^(?!the )[a-z]|^the [a-z]|\bU\. ?S\. ?C\.|\bUnited States Code\b/;
/** ` of 1973`, `, 1947`, ` for Fiscal Year 1987`, `, Fiscal Years 1998 and 1999`, without commas. */
const YEAR = / (?:of |for )?(?:fiscal years? )?(\d{4}(?: and \d{4})?)$/;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const WORD = /[\p{L}\p{N}]+/gu;
/** A year as a word of a name. `S. 1234` holds none. */
const YEAR_WORD = /^(?:1[789]|20)\d\d$/;
/** Words that tell nothing about an act. Alone they are no name: over 1,300 names have an `and`. */
const SMALL_WORDS: ReadonlySet<string> = new Set(
  'act acts an and as at by for from in into is it its no not of on or our over that the their this through to under up who with your'.split(
    ' ',
  ),
);

interface NameKey {
  readonly words: string;
  readonly year?: string;
}

/** Whether a word can lead to a name. A single letter or digit cannot: `R.S.`, `(2)`. */
const tellsName = (word: string) => word.length > 1 && !SMALL_WORDS.has(word);

/**
 * What the spellings of a name share: no regard to case, dashes, quotation marks, commas, `&` for
 * `and`, a leading article, and a closing `as amended`. No names of different laws in the Code differ
 * only in those.
 */
function fold(name: string): string {
  return normalizeCitation(name)
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replaceAll(',', ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/^the /, '')
    .replace(/ as amended$/, '');
}

/** Whole-name spelling and year shared by both OLRC sources. */
export function keyOf(name: string): NameKey {
  const words = fold(name);
  const [ending = '', year] = YEAR.exec(words) ?? [];
  return year === undefined ? { words } : { words: words.slice(0, -ending.length), year };
}

/** Change only a hyphen between letters, never digits, other punctuation, or a space alone. */
function variants(words: string): string[] {
  if (!words.includes('–') || /(?:^|[ –])re–[^aeiou]/.test(words)) return [];
  const dash = /(?<=\p{L})–(?=\p{L})/gu;
  return [words.replace(dash, ''), words.replace(dash, ' ')];
}

/** Whole names indexed once. Exact spellings always win over a change in hyphenation. */
export class NameSpellings<Row extends { key: string }> {
  readonly #exact: Map<string, Row[]>;
  readonly #variants = new Map<string, Row[]>();

  constructor(rows: readonly Row[]) {
    this.#exact = Map.groupBy(rows, (row) => row.key);
    for (const row of rows) {
      for (const variant of variants(row.key)) {
        const bucket = this.#variants.get(variant);
        if (bucket) bucket.push(row);
        else this.#variants.set(variant, [row]);
      }
    }
  }

  get(words: string): readonly Row[] {
    const exact = this.#exact.get(words);
    if (exact) return exact;
    const rows = new Set(this.#variants.get(words));
    for (const key of variants(words)) {
      for (const row of this.#exact.get(key) ?? []) rows.add(row);
      for (const row of this.#variants.get(key) ?? []) rows.add(row);
    }
    return [...rows];
  }
}

const splitWords = (text: string): readonly string[] => text.match(WORD) ?? [];
const wordsOf = (name: string): readonly string[] => splitWords(fold(name));

/** Whether a name prints a word in capitals. The word is given in lower case. */
function isInCapitals(word: string, name: string): boolean {
  const capitals = word.toUpperCase();
  return word.length > 1 && capitals !== word && splitWords(name).includes(capitals);
}

/** Leaves out the `of` that leads up to a year: OLRC prints `Relations Act, 1947` too. */
const withoutJoint = (words: readonly string[]): string[] =>
  words.filter(
    (word, at) => !((word === 'of' || word === 'for') && YEAR_WORD.test(words[at + 1] ?? '')),
  );

/** A row with what its name is found by. */
interface IndexedName extends StoredName {
  /** The name without its year, folded. */
  readonly key: string;
}

/**
 * Whether a name can be shortened to one of its words. An acronym closes the name of the act that it
 * stands for: `Credit CARD Act of 2009`, `Cuban Liberty and Democratic Solidarity (LIBERTAD) Act`.
 * Elsewhere it is an agency, a program, or an act that the law is about: `ADA Amendments Act`.
 */
function canShortenTo(word: string, { key, name }: IndexedName): boolean {
  if (!isInCapitals(word, name)) return true;
  const last = key.replace(/ act$/, '').split(' ').at(-1) ?? '';
  return splitWords(last).includes(word);
}

/** A unit, and what stands inside it. */
interface UnitSpan {
  readonly id: number;
  readonly kind: string;
  /** Id of the last unit inside it. */
  readonly last: number;
  readonly parent: number | null;
}

/** The names of one index. They are read once, when the first is asked for. */
export class NamedLaws {
  /** Rows by the key of their name. */
  #byKey: NameSpellings<IndexedName> | undefined;
  /** Every row with the words of its name. Read when the first shortened name is asked for. */
  #byWords: readonly (readonly [IndexedName, ReadonlySet<string>])[] | undefined;
  readonly #reader: IndexReader;
  /** In the order of the Code, as both lists above. */
  #rows: readonly IndexedName[] | undefined;

  constructor(reader: IndexReader) {
    this.#reader = reader;
  }

  #names(): readonly IndexedName[] {
    this.#rows ??= this.#reader
      .all<{ law: string | null; name: string; note: number | null; unit: number }>(
        'SELECT name, law, unit, note FROM names ORDER BY id',
      )
      .filter(({ name }) => !NO_NAME.test(name))
      .map(({ law, name, note, unit }) => {
        const { words: key, year } = keyOf(name);
        return {
          key,
          name,
          unit,
          ...(law !== null && { law }),
          ...(note !== null && { note }),
          ...(year !== undefined && { year }),
        };
      });
    return this.#rows;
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
    this.#byKey ??= new NameSpellings(this.#names());
    const { words, year } = keyOf(name);
    const all = this.#byKey.get(words);
    const exact = all.filter((row) => row.year === year);
    if (exact.length > 0) {
      const dated = all.filter((row) => row.year !== undefined);
      return { rows: exact, namesakes: year === undefined ? dated : [] };
    }
    return year === undefined ? { rows: all, namesakes: [] } : { rows: [], namesakes: all };
  }

  /**
   * The names that hold every word of a name, for the first of several readings that some hold. For
   * a name that {@link find} has nothing for: `Dodd-Frank Act`. Words are compared whole, and in any
   * order. A year counts where one of the names has it, and is left out where none does. Undefined
   * as well for small words, single letters, `act`, and a year alone, which are in names of every
   * kind.
   *
   * One word alone can be an acronym, which has to be one in the name found: `RICO` is not in `Puerto
   * Rico`. A name typed in capitals throughout says nothing of that.
   */
  findByWords(readings: readonly NameReading[]): WordMatch | undefined {
    for (const reading of readings) {
      const words = withoutJoint(wordsOf(reading.name));
      const lasting = words.filter((word) => !YEAR_WORD.test(word));
      const [only, ...others] = new Set(lasting.filter(tellsName));
      if (only === undefined) continue;
      const isAlone = others.length === 0;
      const needsCapitals =
        isAlone && isInCapitals(only, reading.name) && !isInCapitals('act', reading.name);
      this.#byWords ??= this.#names().map((row) => [row, new Set(wordsOf(row.name))]);
      const holding = this.#byWords.filter(
        ([row, own]) =>
          lasting.every((word) => own.has(word)) &&
          (!isAlone || canShortenTo(only, row)) &&
          (!needsCapitals || isInCapitals(only, row.name)),
      );
      const dated = holding.filter(([, own]) => words.every((word) => own.has(word)));
      const [found, wanted] = dated.length > 0 ? [dated, words] : [holding, lasting];
      if (found.length > 0) {
        return {
          isAcronym: isAlone && found.every(([row]) => isInCapitals(only, row.name)),
          reading,
          rows: found.map(([row]) => row),
          words: wanted.join(' '),
        };
      }
    }
    return;
  }

  /**
   * Whether a section number leads anywhere with the whole name of an act: to a law that has the name
   * in some year, or to a section of the Code.
   */
  leadsOn(readings: readonly NameReading[], section: string): boolean {
    const match = this.find(readings);
    if (!match) return false;
    const { namesakes, rows } = match;
    return (
      [...rows, ...namesakes].some(({ law }) => law !== undefined) ||
      this.positiveLawSections(rows.length > 0 ? rows : namesakes, section).length > 0
    );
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
   * Sections that a section number can mean with a name: those with the number in a positive-law
   * title where one of `rows` stands. A row with a law leads to a section that the law enacted or
   * amended, by the section's source credit, and to any section of a title that it enacted, by the
   * title's `enacting` note. A row without one leads to the sections of the unit that its note calls
   * by the name.
   */
  positiveLawSections(rows: readonly StoredName[], section: string): readonly PositiveLawSection[] {
    if (!isSectionNumber(section)) return [];
    const byTitle = Map.groupBy(
      rows.flatMap((row) => {
        const title = this.#reader.get<{ title: string; title_unit: number }>(
          'SELECT u.title, t.unit AS title_unit FROM units u JOIN titles t ON t.number = u.title WHERE u.id = ? AND t.positive_law = 1',
          row.unit,
        );
        return title ? { row, title: title.title, titleUnit: title.title_unit } : [];
      }),
      ({ title }) => title,
    );
    const lower = section.toLowerCase();
    const found: PositiveLawSection[] = [];
    for (const [title, places] of byTitle) {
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
        sortKey(section),
      );
      const enacting = new Map<string, boolean>();
      const matched = candidates.flatMap((candidate) => {
        const credited = new Set(this.#credits(candidate.id).map(({ law }) => law));
        const leading = places.filter(({ row, titleUnit }) => {
          const { law } = row;
          if (law === undefined) return this.#callsByName(row, candidate.id);
          if (credited.has(law)) return true;
          const enacts = enacting.get(law) ?? this.#enactsTitle(titleUnit, law);
          enacting.set(law, enacts);
          return enacts;
        });
        const names = [...new Set(leading.map(({ row }) => row.name))];
        return names.length > 0 ? { ...candidate, names } : [];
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
          names: candidate.names,
          repeated,
        });
      }
    }
    return found;
  }

  /** Whether the note of a name without a law calls a unit by it that holds a section, or is it. */
  #callsByName({ note, unit }: StoredName, sectionId: number): boolean {
    const called = note === undefined ? undefined : this.#calledUnit(note, unit);
    return called !== undefined && called.id <= sectionId && sectionId <= called.last;
  }

  /** A unique credit in another title counts only when OLRC links it while giving this name. */
  linkedSection(
    rows: readonly StoredName[],
    law: string,
    section: string,
  ): PositiveLawSection | undefined {
    if (!isSectionNumber(section)) return;
    const [candidate, other] = this.#reader.all<{
      title: string;
      num: string;
      heading: string;
      key: string;
    }>(
      `SELECT DISTINCT u.title, u.num, u.heading, u.key
       FROM titles t CROSS JOIN section_numbers s ON s.title=t.number
       CROSS JOIN units u ON u.id=s.unit
       WHERE t.positive_law=1 AND s.lo=? AND s.tier=1
         AND u.id IN (SELECT unit FROM laws WHERE law=? AND place=?)`,
      sortKey(section),
      law,
      LAW_PLACE.sourceCredit,
    );
    if (!candidate || other) return;
    const { title, heading, key, num } = candidate;
    const linked = rows.some(({ name, note }) => {
      if (note === undefined) return false;
      const links = this.#reader.all<{ text: string; at: number }>(
        `SELECT n.text, r.at FROM refs r JOIN notes n ON n.id=r.note
        WHERE r.note=? AND r.basis=0 AND r.title=? AND r.num=?`,
        note,
        title,
        section.toLowerCase(),
      );
      return links.some(({ text, at }) => {
        const clause = text.slice(at).split(/[;\n”]/u, 1)[0] ?? '';
        const cue = /\b(?:cited|known|referred to) as (?:the |an? )?[‘“"]?/iu.exec(clause);
        if (!cue) return false;
        const named = clause.slice(cue.index + cue[0].length);
        return named.startsWith(name) && !/[\p{L}\p{N} ]/u.test(named.charAt(name.length));
      });
    });
    if (!linked) return;
    const repeated =
      this.#reader.count(
        'SELECT count(*) AS total FROM section_numbers s JOIN units u ON s.unit=u.id WHERE s.title=? AND s.lo=? AND s.tier=1 AND u.status IS NULL',
        title,
        sortKey(section),
      ) > 1;
    return {
      citation: formatSection(title, num?.toLowerCase() === section.toLowerCase() ? num : section),
      heading,
      key,
      names: rows.map((row) => row.name),
      repeated,
    };
  }

  /**
   * The unit that a note calls by a name. It is often not the one that holds the note: `This chapter
   * is popularly known as the Federal Tort Claims Act` stands on the first section of the chapter. A
   * note on a chapter or subchapter is about that unit, in whatever words. Undefined where the name
   * is given to something else, as by `Chapter 35 of this title is popularly known as`, or by the act
   * that a note quotes.
   */
  #calledUnit(note: number, holder: number): UnitSpan | undefined {
    const given = this.#reader.get<{ text: string }>(
      "SELECT text FROM notes WHERE id = ? AND topic = 'shortTitle'",
      note,
    );
    if (!given) return;
    const kind = /^This (\w+)/.exec(given.text)?.[1];
    let unit = this.#span(holder);
    if (unit?.kind === 'chapter' || unit?.kind === 'subchapter') return unit;
    while (unit && unit.kind !== kind) {
      unit = unit.parent === null ? undefined : this.#span(unit.parent);
    }
    return unit;
  }

  #span(unitId: number): UnitSpan | undefined {
    return this.#reader.get<UnitSpan>(
      'SELECT id, kind, last, parent FROM units WHERE id = ?',
      unitId,
    );
  }

  #credits(unitId: number): readonly StoredCreditEntry[] {
    const row = this.#reader.get<{ credits: string | null }>(
      'SELECT credits FROM texts WHERE id = ?',
      unitId,
    );
    return this.#reader.parseList<StoredCreditEntry>(row?.credits);
  }

  #enactsTitle(titleUnit: number, law: string): boolean {
    const hit = this.#reader.get<{ found: number }>(
      `SELECT 1 AS found FROM notes n JOIN laws l ON l.note = n.id
       WHERE n.unit = ? AND n.topic = 'enacting' AND l.law = ? LIMIT 1`,
      titleUnit,
      law,
    );
    return hit !== undefined;
  }
}
