/**
 * @fileoverview Reads citations that give a law by its name: `Clean Air Act § 111`, `section 504 of
 * the Rehabilitation Act of 1973`, `Rehabilitation Act of 1973, Pub. L. 93-112, § 504`.
 * @module services/us-code/citation/parse-named-law
 */

import { REVISED_STATUTES } from '../schema.js';
import type { LawScope } from '../types.js';
import { normalizeCitation, openingOfLast } from './normalize-citation.js';
import {
  citeLaw,
  citesLaw,
  type LawCitation,
  type LawParts,
  lawParts,
  OF,
  readClosing,
  readLaw,
  readPart,
  readParts,
  readPublication,
  readWholeLaw,
  THE,
} from './parse-law-citation.js';
import { Scanner } from './scanner.js';
import { isSectionNumber } from './section-number.js';
import { namesLaw, withoutShortForm } from './set-aside.js';

/** One way to tell a name from what is said around it. */
export interface NameReading {
  /** As written, without the article: `Rehabilitation Act of 1973`. */
  readonly name: string;
  readonly scope?: LawScope;
  /** Parts of the law the index does not address, as written: `subtitle A`, `(b)`. */
  readonly setAside: readonly string[];
}

/** A citation that names a law. Only an index can tell whether a law has the name. */
export type NamedLaw =
  | {
      /** The law stands beside its name, which can be left out. */
      readonly kind: 'with_law';
      readonly law: LawCitation;
      readonly name: string;
    }
  | {
      readonly kind: 'name_only';
      /**
       * Two when a part can belong to the name, as in `Surface Transportation Extension Act of 2015,
       * Part II`. The longer name comes first. Behind them stand the same without a short form, as in
       * `Clean Air Act (CAA)`: OLRC gives an `Uninterrupted Scholars Act (USA)`.
       */
      readonly readings: readonly NameReading[];
      /** Section of the law as written, dashes as U+2013. */
      readonly section?: string;
      /**
       * Title of the Code whose section can be meant instead: `42` in `Social Security Act, section
       * 402 of title 42`. The act numbers that section otherwise.
       */
      readonly codeTitle?: string;
    };

/** What an index tells about the name of a law. */
export interface NameLookup {
  /**
   * Whether a section number leads to a law or to a section of the Code with a whole name, in any of
   * the ways to read it.
   */
  leadsOn(readings: readonly NameReading[], section: string): boolean;
}

/** The Popular Name Table includes names up to 293 characters, longer than the Code's short titles. */
const MAX_NAME_LENGTH = 300;

/** Where a name can end. */
const BREAK = /[ ,]/g;
const OPENING = / \(/y;
const CLOSING = /\)/y;
const COMMA = /, ?/y;
/** `(NET)` in `No Electronic Theft (NET) Act`, which is no label of a provision. */
const ACRONYM_IN_NAME = / \([A-Z]{3,20}\)(?= [A-Z])/g;

/** Whether words beside a law are only its name. Another law among them can be the one that is meant. */
const canBeLeftOut = (words: string): boolean =>
  !citesLaw(words) && namesLaw(words.replace(ACRONYM_IN_NAME, ''));

/** A title in plain digits, unless it is said to be the act's: `title 1 of the Clean Air Act`. */
const CODE_TITLE = /\btit(?:le|\.) ([1-9]|[1-4]\d|5[0-4])(?![0-9A-Za-z])(?! of (?:the )?$)/i;

/** What follows a name up to the end of the citation, with the section that stood before it. */
interface Tail extends LawParts {
  /** End of a part that follows the name at once, and that can be its last words. */
  readonly firstPartEnd?: number;
  readonly law?: string;
}

/**
 * Reads `, Pub. L. 93-112` or ` (Pub. L. 93-112, § 504)`. The Revised Statutes are no such law:
 * `Colorado, Rev. Stat.` is the code of a state.
 */
function readLawBeside(scanner: Scanner, parts: LawParts): string | undefined {
  const start = scanner.position;
  const isEnclosed = scanner.take(OPENING) !== undefined;
  const law = isEnclosed || scanner.take(COMMA) ? readLaw(scanner) : undefined;
  if (law && law !== REVISED_STATUTES) {
    readParts(scanner, parts);
    if (!isEnclosed) return law;
    readPublication(scanner);
    if (scanner.take(CLOSING)) {
      readParts(scanner, parts);
      return law;
    }
  }
  scanner.position = start;
  return;
}

/** Reads what follows a name. Undefined when that is more than the parts of a law. */
function readTail(scanner: Scanner, section: string | undefined): Tail | undefined {
  const parts: LawParts = { setAside: [], ...(section !== undefined && { section }) };
  const startsWithPart = readPart(scanner, parts) && parts.section === section;
  const firstPartEnd = startsWithPart ? scanner.position : undefined;
  readParts(scanner, parts);
  const law = readLawBeside(scanner, parts);
  if (!readClosing(scanner)) return;
  return { ...parts, ...(firstPartEnd && { firstPartEnd }), ...(law && { law }) };
}

/**
 * Reads what stands before a name, and leaves the scanner at the name. A part counts when `of the`
 * or a comma follows it: `Section 202` also opens the name of an act.
 */
function readLead(scanner: Scanner): LawParts {
  scanner.take(THE);
  const parts: LawParts = { setAside: [] };
  let nameStart = scanner.position;
  let setAside = 0;
  let section: string | undefined;
  while (readPart(scanner, parts)) {
    const end = scanner.position;
    if (!scanner.take(OF)) continue;
    nameStart = scanner.position;
    setAside = parts.setAside.length;
    section = parts.section;
    scanner.position = end;
  }
  scanner.position = nameStart;
  return {
    setAside: parts.setAside.slice(0, setAside),
    ...(section !== undefined && { section }),
  };
}

/** Reads a name with the parts before and after it, and with a law that stands behind it. */
function readFromName(text: string): NamedLaw | undefined {
  const scanner = new Scanner(text);
  const lead = readLead(scanner);
  const start = scanner.position;
  const furthest = start + MAX_NAME_LENGTH;
  let end = text.length;
  let tail: Tail | undefined;
  BREAK.lastIndex = start + 1;
  for (let at = BREAK.exec(text); at && !tail; at = BREAK.exec(text)) {
    if (at.index > furthest) break;
    scanner.position = at.index;
    tail = readTail(scanner, lead.section);
    if (tail) end = at.index;
    // A part that did not close the citation belongs to the words around it.
    else BREAK.lastIndex = Math.max(scanner.position, at.index + 1);
  }
  const name = text.slice(start, end);
  if (!name || name.length > MAX_NAME_LENGTH) return;
  const { firstPartEnd, law, section, setAside }: Tail = tail ?? { ...lead, setAside: [] };
  const around = lawParts([...lead.setAside, ...setAside]);
  if (!around) return;
  if (law) {
    if (!canBeLeftOut(name)) return;
    const parts = { ...around, ...(section !== undefined && { section }) };
    return { kind: 'with_law', name, law: citeLaw(law, parts) };
  }
  const readings: NameReading[] = [{ name, ...around }];
  if (firstPartEnd !== undefined) {
    const rest = lawParts([...lead.setAside, ...setAside.slice(1)]);
    if (rest) readings.unshift({ name: text.slice(start, firstPartEnd), ...rest });
  }
  for (const reading of [...readings]) {
    const shorter = withoutShortForm(reading.name);
    if (shorter !== reading.name) readings.push({ ...reading, name: shorter });
  }
  if (section === undefined) return { kind: 'name_only', readings };
  const [, codeTitle] =
    CODE_TITLE.exec(text.slice(0, start)) ?? CODE_TITLE.exec(text.slice(end)) ?? [];
  const isOfCode = codeTitle !== undefined && isSectionNumber(section);
  return { kind: 'name_only', readings, section, ...(isOfCode && { codeTitle }) };
}

/** Reads `Pub. L. 93-112, § 504 (Rehabilitation Act of 1973)`. */
function readFromLaw(text: string): NamedLaw | undefined {
  const open = openingOfLast(text);
  if (!open || text.charAt(open - 1) !== ' ') return;
  const name = text.slice(open + 1, -1);
  if (!canBeLeftOut(name)) return;
  const law = readWholeLaw(text.slice(0, open - 1));
  return law && { kind: 'with_law', law, name };
}

/**
 * Reads the name of a law, with one of its sections or without, and with the law beside it or not.
 * Any words up to the length of a name can be one, so ask only for a citation that nothing else
 * reads. Undefined for a law beside words that can mean another provision.
 */
export function parseNamedLaw(input: string): NamedLaw | undefined {
  const text = normalizeCitation(input);
  return readFromLaw(text) ?? readFromName(text);
}

/**
 * Whether a citation names a section of an act that an index has a law or a section of the Code for,
 * so that `uscode_find_references` answers it or gives the targets to choose from.
 */
export function citesSectionOfAct(named: NamedLaw, names: NameLookup): boolean {
  if (named.kind === 'with_law') return named.law.section !== undefined;
  const { codeTitle, readings, section } = named;
  return section !== undefined && codeTitle === undefined && names.leadsOn(readings, section);
}
