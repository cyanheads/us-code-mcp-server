/**
 * @fileoverview Reads citations of public laws, of acts before 1957, and of the Revised Statutes,
 * with or without one of their sections.
 * @module services/us-code/citation/parse-law-citation
 */

import { REVISED_STATUTES } from '../schema.js';
import type { LawReferenceTarget, LawScope } from '../types.js';
import { formatLaw, formatLawSection } from './format-citation.js';
import { normalizeCitation } from './normalize-citation.js';
import { Scanner } from './scanner.js';
import { SECTION_NUMBER_SOURCE } from './section-number.js';

/** A law, and the section of it that was named. */
export interface LawCitation extends LawReferenceTarget {
  /** Printed form: `Pub. L. 117\u{2013}228`, `June 6, 1934, ch. 404`, `R.S.`. */
  readonly citation: string;
  /** Parts the index does not address, as written: `subtitle B`, `(b)`. */
  readonly setAside: readonly string[];
}

const MONTH_NUMBERS = new Map(
  ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].map(
    (month, index) => [month, index + 1],
  ),
);
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;

const PUBLIC_LAW =
  /(?:pub(?:lic|\.)? ?l(?:aw|\.)?|p\. ?l\.?|pl) ?(?:no\.? ?)?(\d{1,3})\u{2013}(\d{1,4})(?![0-9A-Za-z\u{2013}])/iuy;
const ACT = new RegExp(
  String.raw`(?:act )?(?:of )?(${MONTH}) (\d{1,2}), ?(\d{4}),? ch(?:apter|\.)? ?(\d{1,4}[A-Za-z]?)(?![0-9A-Za-z])`,
  'iuy',
);
const PUBLIC_LAW_PATH = /\/us\/pl\/(\d{1,3})\/(\d{1,4})(?![0-9A-Za-z])/iuy;
const ACT_PATH =
  /\/us\/act\/(\d{4})\u{2013}(\d{2})\u{2013}(\d{2})\/ch(\d{1,4}[A-Za-z]?)(?![0-9A-Za-z])/iuy;

/** `RS` is written before a number only. The years are those of the two editions. */
const REVISED_STATUTES_NAME =
  /(?:r\. ?s\.?|rs(?= ?[\u{a7}\d])|rev\.? ?stat\.?|revised statutes?)(?: of (?:the united states|18\d\d))?(?![a-z])/iuy;
/** The number of `R.S. 1979`, which no other law has without a mark. */
const BARE_SECTION = / (\d{1,4}[a-z]{0,2})(?![0-9a-z.:\u{2013}])/iuy;
/** Sections of state codes look like `18\u{2013}1\u{2013}101`. */
const REVISED_STATUTES_SECTION = /^\d{1,4}[a-z]{0,2}$/i;

const JOINT = '(?:, ?| of (?:the )?| )?';
const DIVISION = new RegExp(
  String.raw`${JOINT}((?:subdivision|subdiv\.|division|div\.|subtitle|subtit\.|title|tit\.|subchapter|subchap\.|subch\.|chapter|chap\.|ch\.|subpart|subpt\.|part|pt\.|article|art\.) [0-9A-Za-z\u{2013}]{1,12})(?![0-9A-Za-z])`,
  'iuy',
);
/** The Farm Credit Act numbers its sections by title: `4.14A`. */
const POINTED_NUMBER = String.raw`\d{1,3}\.\d{1,3}[A-Za-z]{0,2}(?![0-9A-Za-z.\u{2013}])`;
const SECTION = new RegExp(
  String.raw`${JOINT}(?:\u{a7}|sec(?:tion|\.)?) ?(${POINTED_NUMBER}|${SECTION_NUMBER_SOURCE})`,
  'iuy',
);
/** `(a)(1)`, `(par.)`. A year that closes the citation belongs to `CLOSING`. */
const SUBDIVISIONS =
  /(?:(?! \(\d{4}\)(?:,? as amended)?$) ?\((?:[0-9A-Za-z]{1,8}|pars?\.)\)){1,12}/uy;
/** Date and Statutes at Large pages, which say again what the law's number already says. */
const PUBLICATION = new RegExp(
  String.raw`(?:, ${MONTH} \d{1,2}, ?\d{4})?(?:[,;] \d{1,3}A? stat\. ?\d{1,5}(?:[\u{2013},] ?\d{1,5}){0,8})?`,
  'iuy',
);
const CLOSING = /(?: \(\d{4}\))?(?:,? as amended)?$/iuy;

/** A law or a section of one, anywhere in a text. */
const LAW_OR_SECTION = new RegExp(
  String.raw`${PUBLIC_LAW.source}|${ACT.source}|(?:\u{a7}|sec(?:tion|\.)?) ?\d`,
  'iu',
);

/** Whether words cite a law of their own, or a section. */
export const citesLaw = (words: string): boolean => LAW_OR_SECTION.test(words);

/** Before a law or its name. */
export const THE = /the /iuy;
/** Before the same behind a part: `section 504 of the`, and `section 3709,` as OLRC prints it too. */
export const OF = /(?: of (?:the )?|, ?)/iuy;

/** Parts read before settling where the law's name ends. */
export interface LawParts {
  section?: string;
  readonly setAside: string[];
}

/** Adds one part, `title IX` or `§ 901(a)`, to what was read before. A second section stays unread. */
export function readPart(scanner: Scanner, parts: LawParts, sectionForm = SECTION): boolean {
  const division = scanner.take(DIVISION)?.[1];
  if (division) {
    parts.setAside.push(division);
    return true;
  }
  const section = parts.section === undefined && scanner.take(sectionForm)?.[1];
  if (!section) return false;
  parts.section = section;
  const subdivisions = scanner.take(SUBDIVISIONS)?.[0];
  if (subdivisions) parts.setAside.push(subdivisions.replaceAll(' ', ''));
  return true;
}

/** Adds every part up to a second section. Whether there was one. */
export function readParts(scanner: Scanner, parts: LawParts, sectionForm = SECTION): boolean {
  const start = scanner.position;
  while (readPart(scanner, parts, sectionForm));
  return scanner.position > start;
}

/** Reads where the law was published, if the citation says it here. */
export function readPublication(scanner: Scanner): void {
  scanner.take(PUBLICATION);
}

/** Whether the citation ends here, or with where the law was published. */
export function readClosing(scanner: Scanner): boolean {
  readPublication(scanner);
  return scanner.take(CLOSING) !== undefined;
}

function actKey(year: string, month: number, day: number, chapter: string): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return;
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  return `${date}/${chapter}`;
}

/** Reads the law itself and gives its key. */
export function readLaw(scanner: Scanner): string | undefined {
  const law = scanner.take(PUBLIC_LAW) ?? scanner.take(PUBLIC_LAW_PATH);
  if (law) return `${Number(law[1])}-${Number(law[2])}`;
  const act = scanner.take(ACT);
  if (act) {
    const [, month = '', day, year = '', chapter = ''] = act;
    const monthNumber = MONTH_NUMBERS.get(month.slice(0, 3).toLowerCase()) ?? 0;
    return actKey(year, monthNumber, Number(day), chapter);
  }
  const path = scanner.take(ACT_PATH);
  if (path) {
    const [, year = '', month, day, chapter = ''] = path;
    return actKey(year, Number(month), Number(day), chapter);
  }
  return scanner.take(REVISED_STATUTES_NAME) && REVISED_STATUTES;
}

/** A law read from the front of a citation, and what follows it. */
export interface LawPrefix {
  readonly citation: LawCitation;
  readonly rest: string;
}

/** Resolve parts after deciding which ones belong to a name. Conflicting levels name two targets. */
export function lawParts(
  words: readonly string[],
): { scope?: LawScope; setAside: string[] } | undefined {
  const setAside: string[] = [];
  let scope: LawScope | undefined;
  for (const part of words) {
    const level = /^(?:div\.|division) [A-Z]+$/i.test(part)
      ? 'division'
      : /^(?:tit\.|title) [IVXLCDM]+$/i.test(part)
        ? 'title'
        : undefined;
    if (!level) {
      setAside.push(part);
      continue;
    }
    const value = part.slice(part.indexOf(' ') + 1).toUpperCase();
    if (scope?.[level] && scope[level] !== value) return;
    scope = { ...scope, [level]: value };
  }
  return { setAside, ...(scope && { scope }) };
}

/** The law and what the citation says around it. */
export function citeLaw(
  law: string,
  { section, setAside, scope }: LawParts & { scope?: LawScope },
): LawCitation {
  return {
    citation: formatLaw(law),
    law,
    setAside,
    ...(section !== undefined && { section }),
    ...(scope && { scope }),
  };
}

/** A target that can be copied back into the reference lookup. */
export function formatScopedLaw({ law, scope, section }: LawReferenceTarget): string {
  if (!scope) return section === undefined ? formatLaw(law) : formatLawSection(law, section);
  return [
    formatLaw(law),
    scope.division && `div. ${scope.division}`,
    scope.title && `title ${scope.title}`,
    section && `§ ${section}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * Reads a law at the start of a normalized citation, with its parts before it, after it, or both,
 * and leaves the rest to the caller.
 */
export function readLawPrefix(text: string): LawPrefix | undefined {
  const scanner = new Scanner(text);
  scanner.take(THE);
  const parts: LawParts = { setAside: [] };
  if (readParts(scanner, parts) && !scanner.take(OF)) return;
  const law = readLaw(scanner);
  if (!law) return;
  readParts(scanner, parts);
  if (law === REVISED_STATUTES) {
    if (parts.section === undefined) readParts(scanner, parts, BARE_SECTION);
    if (parts.section !== undefined && !REVISED_STATUTES_SECTION.test(parts.section)) return;
  }
  const settled = lawParts(parts.setAside);
  if (!settled) return;
  return { citation: citeLaw(law, { ...parts, ...settled }), rest: scanner.rest };
}

/** As {@link parseLawCitation}, for a citation that is normalized. */
export function readWholeLaw(text: string): LawCitation | undefined {
  const prefix = readLawPrefix(text);
  return prefix && readClosing(new Scanner(prefix.rest)) ? prefix.citation : undefined;
}

/**
 * Reads a law in any form `uscode_find_references` accepts: `Pub. L. 117-228`, `Public Law
 * 117\u{2013}228`, `P.L. 117-228`, `PL 117-228`, `/us/pl/117/228`, `June 6, 1934, ch. 404`,
 * `Act of June 6, 1934, ch. 404`, `/us/act/1934-06-06/ch404`, `R.S.`, `Rev. Stat.`, `Revised
 * Statutes`, each with `, § 504` after it or `section 504 of` before it, and `R.S. 1979`. A date,
 * Statutes at Large pages, a year, and `as amended` may close the citation.
 * Undefined for anything else, a bare `117-228` included.
 */
export function parseLawCitation(input: string): LawCitation | undefined {
  return readWholeLaw(normalizeCitation(input));
}
