/**
 * @fileoverview Reads citations of public laws and of acts before 1957, with or without one of
 * their sections.
 * @module services/us-code/citation/parse-law-citation
 */

import { formatLaw } from './format-citation.js';
import { normalizeCitation } from './normalize-citation.js';
import { Scanner } from './scanner.js';
import { SECTION_NUMBER_SOURCE } from './section-number.js';

/** A law, and the section of it that was named. */
export interface LawCitation {
  /** Printed form: `Pub. L. 117\u{2013}228`, `June 6, 1934, ch. 404`. */
  readonly citation: string;
  /** Key the index stores laws under: `117-228`, or `1934-06-06/404` for an act. */
  readonly law: string;
  /** Section of the law as written, dashes as U+2013. The index stores these in lower case. */
  readonly section?: string;
  /** Parts of the law the index does not address, as written: `title IX`, `(b)`. */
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

const JOINT = '(?:, ?| of (?:the )?| )?';
const DIVISION = new RegExp(
  String.raw`${JOINT}((?:subdivision|division|div\.|subtitle|title|subpart|part|article|art\.) [0-9A-Za-z\u{2013}]{1,12})(?![0-9A-Za-z])`,
  'iuy',
);
const SECTION = new RegExp(
  String.raw`${JOINT}(?:\u{a7}|sec(?:tion|\.)?) ?(${SECTION_NUMBER_SOURCE})`,
  'iuy',
);
/** `(a)(1)`. A year that closes the citation belongs to `PUBLICATION`. */
const SUBDIVISIONS = /(?:(?! \(\d{4}\)$) ?\([0-9A-Za-z]{1,8}\)){1,12}/uy;
const OF = / of (?:the )?/iuy;
/** Date, Statutes at Large pages, and year, which say again what the law's number already says. */
const PUBLICATION = new RegExp(
  String.raw`(?:, ${MONTH} \d{1,2}, ?\d{4})?(?:, \d{1,3}A? stat\. ?\d{1,5}(?:[\u{2013},] ?\d{1,5}){0,8})?(?: \(\d{4}\))?$`,
  'iuy',
);

interface LawParts {
  section?: string;
  readonly setAside: string[];
}

/** Reads `title IX, § 901(a)` and the like, in any order, up to a second section. */
function readParts(scanner: Scanner): LawParts | undefined {
  const parts: LawParts = { setAside: [] };
  const start = scanner.position;
  while (!scanner.done) {
    const division = scanner.take(DIVISION)?.[1];
    if (division) {
      parts.setAside.push(division);
      continue;
    }
    const section = parts.section === undefined && scanner.take(SECTION)?.[1];
    if (!section) break;
    parts.section = section;
    const subdivisions = scanner.take(SUBDIVISIONS)?.[0];
    if (subdivisions) parts.setAside.push(subdivisions.replaceAll(' ', ''));
  }
  return scanner.position > start ? parts : undefined;
}

function actKey(year: string, month: number, day: number, chapter: string): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return;
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  return `${date}/${chapter}`;
}

/** Reads the law itself and gives its key. */
function readLaw(scanner: Scanner): string | undefined {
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
  return;
}

/** A law read from the front of a citation, and what follows it. */
export interface LawPrefix {
  readonly citation: LawCitation;
  readonly rest: string;
}

/** Reads a law at the start of a normalized citation and leaves the rest to the caller. */
export function readLawPrefix(text: string): LawPrefix | undefined {
  const scanner = new Scanner(text);
  scanner.take(/the /iuy);
  let parts = readParts(scanner);
  if (parts && !scanner.take(OF)) return;
  const law = readLaw(scanner);
  if (!law) return;
  parts ??= readParts(scanner);
  const { section, setAside = [] } = parts ?? {};
  return {
    citation: {
      citation: formatLaw(law),
      law,
      setAside,
      ...(section !== undefined && { section }),
    },
    rest: scanner.rest,
  };
}

/**
 * Reads a law in any form `uscode_find_references` accepts: `Pub. L. 117-228`, `Public Law
 * 117\u{2013}228`, `P.L. 117-228`, `PL 117-228`, `/us/pl/117/228`, `June 6, 1934, ch. 404`,
 * `Act of June 6, 1934, ch. 404`, `/us/act/1934-06-06/ch404`, each with `, § 504` after it or
 * `section 504 of` before it. A date, Statutes at Large pages, and a year may close the citation.
 * Undefined for anything else, a bare `117-228` included.
 */
export function parseLawCitation(input: string): LawCitation | undefined {
  const prefix = readLawPrefix(normalizeCitation(input));
  if (!prefix) return;
  const tail = new Scanner(prefix.rest);
  return tail.take(PUBLICATION) ? prefix.citation : undefined;
}
