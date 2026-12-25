/**
 * @fileoverview Divides a text that is not one citation into several: `42 U.S.C. \u{a7} 1983 and 28
 * U.S.C. \u{a7} 1343`, `28 U.S.C. \u{a7} 1331; Clean Air Act, 42 U.S.C. \u{a7} 7401`.
 * @module services/us-code/citation/divide-citation
 */

import { BANKRUPTCY_CODE, CODE, CODE_CITATION, JOINT, MARK, TAX_CODE } from './citation-grammar.js';
import { ARTICLE_WORD, MILITARY_CODE } from './parse-article-citation.js';
import { HABEAS_RULES } from './parse-habeas-rule.js';
import type { ParsedCitation } from './parsed-citation.js';
import { OF_SET, RULE_SET_OPENING } from './rule-set-name.js';
import { namesLaw } from './set-aside.js';

const PUBLIC_LAW = String.raw`(?:pub(?:lic|\.)? ?l(?:aw|\.)?|p\. ?l\.|pl) ?(?:no\.? ?)?\d`;
const REVISED_STATUTES = String.raw`(?:r\. ?s\.|rs(?= ?[\u{a7}\d])|rev\.? ?stat|revised statutes)`;
/** `Aug. 14, 1935, ch. 531`, or `Act of August 14, 1935`. */
const ACT = String.raw`(?:act (?:of )?)?(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]{0,6}\.? \d{1,2}, ?\d{4},? ch`;
const LAW = `(?:${PUBLIC_LAW}|${REVISED_STATUTES}|${ACT})`;
const NAMED_CODE = `(?:${TAX_CODE}|${BANKRUPTCY_CODE})`;
/** Up to the words that say where a number belongs. Another mark on the way opens another item. */
const upTo = (mark: string) => `(?:(?!${mark})[^;]){0,120}?`;

/** `42 U.S.C.`, `title 42`, `I.R.C. \u{a7}`: a citation that a law's name can stand in front of. */
const CODE_OPENING = String.raw`(?:(?:title )?\d{1,3} ?${CODE}|title \d|${NAMED_CODE},? ?(?:${MARK} ?)?\d)`;
/**
 * What a whole citation opens with. `section 552`, `Rule 12`, and `Article 120` open one only when
 * the title, the set, or the Code they belong to follows, before any other section or rule.
 */
const OPENING = new RegExp(
  `(?:${[
    CODE_OPENING,
    String.raw`(?:${MARK} ?\d|(?:sub)?ch(?:apter|\.) ?[0-9ivxl]|(?:sub)?part )${upTo(MARK)} of (?:the )?(?:title \d|\d{1,3} ?${CODE}|${NAMED_CODE}|${LAW})`,
    RULE_SET_OPENING,
    String.raw`rules? [0-9a-g]${upTo('rules? ')}(?:${OF_SET}| \()(?:the )?(?:${RULE_SET_OPENING}|${HABEAS_RULES})`,
    HABEAS_RULES,
    String.raw`${MILITARY_CODE},? ?${ARTICLE_WORD}\d`,
    String.raw`${ARTICLE_WORD}\d${upTo(ARTICLE_WORD)}${MILITARY_CODE}`,
    LAW,
    'reorg(?:anization|\\.)? ?plan ',
    String.raw`\d{1,3} ?(?:c\. ?f\. ?r|cfr|fed\. ?reg)`,
  ].join('|')})`,
  'iuy',
);
const OPENS_CODE = new RegExp(CODE_OPENING, 'iuy');
/**
 * What ends the words of a heading behind a joint. Headings say `and section 1518(d) of title 33`
 * and name laws, and none has `33 U.S.C.`, a title, or a set of rules behind a joint.
 */
const ENDS_HEADING = new RegExp(`(?:${CODE_OPENING}|${RULE_SET_OPENING})`, 'iuy');
/** `Repealed. Pub. L. 104\u{2013}127, \u{a7} 873; Pub. L. 105\u{2013}185, \u{a7} 606(g)`: one heading names several laws. */
const NAMES_LAW = new RegExp(LAW, 'iu');
/** A number or a label alone goes on with the list before it: `\u{a7}\u{a7} 1981; 1983`. */
const GOES_ON = new RegExp(
  String.raw`(?:${MARK} ?|rules? |r\. ?|${ARTICLE_WORD})?(?:\([0-9a-z\u{2013}]{1,11}\)|\d)`,
  'iuy',
);
/** A regulation can be one of several citations only when it is plainly cited as one. */
const REGULATION = /^\d{1,3} ?(?:c\. ?f\. ?r|cfr|fed\. ?reg)/i;
const JOINTS = new RegExp(JOINT, 'giu');

/** How the parts of a text are read. */
export interface PartReader {
  /** Whether a refused text is a citation with words behind it that are announced as its heading. */
  isHeaded(text: string): boolean;
  /** Reads a text as one citation. */
  readWhole(text: string): ParsedCitation;
}

/** A place where one citation can end and another begin. */
interface Cut {
  /** Where the next one begins, behind the joint. */
  readonly end: number;
  readonly isBareComma: boolean;
  readonly isSemicolon: boolean;
  /** Where the one before ends. */
  readonly start: number;
}

function matchesAt(pattern: RegExp, text: string, position: number): boolean {
  pattern.lastIndex = position;
  return pattern.test(text);
}

/** Headings of the appendices and the plans, which give the number again. */
const NAMES_ITSELF = /^(?:title \d{1,2}\u{2013}appendix|reorganization plan )/iu;

/** Whether a normalized text opens with a whole citation, and is no heading that looks like one. */
export function opensCitation(text: string): boolean {
  return matchesAt(OPENING, text, 0) && !NAMES_ITSELF.test(text);
}

/** `See, e.g., Rule 26, Fed. R. Civ. P.`: the comma behind belongs to the signal. */
const ENDS_SIGNAL = /(?<![a-z])e\.g\.$/i;

/** Finds the cuts of a text. Nothing inside parentheses is one. */
function findCuts(text: string): Cut[] {
  const cuts: Cut[] = [];
  let depth = 0;
  let at = 0;
  for (const { 0: joint, index: start } of text.matchAll(JOINTS)) {
    for (; at < start; at++) {
      const char = text.charAt(at);
      if (char === '(') depth++;
      else if (char === ')') depth--;
    }
    if (depth !== 0 || ENDS_SIGNAL.test(text.slice(Math.max(0, start - 5), start))) continue;
    const end = start + joint.length;
    const opens = matchesAt(OPENING, text, end);
    const isSemicolon = joint.startsWith(';') && (opens || !matchesAt(GOES_ON, text, end));
    if (opens || isSemicolon) {
      cuts.push({ start, end, isBareComma: joint.trim() === ',', isSemicolon });
    }
  }
  return cuts;
}

/** Law of another kind. It has an answer of its own, which says where to look instead. */
function isOtherLaw(part: ParsedCitation): boolean {
  if (part.kind !== 'unparsed') return false;
  if (part.reason === 'law') return true;
  return (
    part.reason === 'regulation' && REGULATION.test(part.input) && !CODE_CITATION.test(part.input)
  );
}

const isCitation = (part: ParsedCitation) => part.kind !== 'unparsed' || isOtherLaw(part);

/** A citation refused for the heading behind it. An ellipsis at its end says that this is cut. */
const readHeadedPart = (text: string, { readWhole }: PartReader): ParsedCitation => ({
  ...readWhole(text),
  input: text,
});

/** Whether a citation before a comma only says what the Code citation behind it holds. */
const canIntroduce = (part: ParsedCitation) =>
  part.kind === 'articles' || (part.kind === 'unparsed' && part.reason === 'law');

/**
 * Splits a citation from the name of a law behind it, which belongs to the Code citation that comes
 * next: `FRAP 4 and Clean Air Act`. The longest citation counts, so the last joint goes first: `28
 * U.S.C. \u{a7}\u{a7} 1331, 1343 and Clean Air Act`.
 */
function splitBeforeName(
  piece: string,
  { readWhole }: PartReader,
): { readonly nameStart: number; readonly part: ParsedCitation } | undefined {
  for (const { 0: joint, index } of [...piece.matchAll(JOINTS)].reverse()) {
    const nameStart = index + joint.length;
    if (!namesLaw(piece.slice(nameStart))) continue;
    const part = readWhole(piece.slice(0, index));
    if (part.kind !== 'unparsed') return { nameStart, part };
  }
  return;
}

/** What a segment holds, and where the last part of it begins. */
interface Pieces {
  readonly lastStart: number;
  readonly parts: readonly ParsedCitation[];
}

/** Reads a segment piece by piece, or not at all when a piece is no citation. */
function readPieces(
  text: string,
  from: number,
  to: number,
  cuts: readonly Cut[],
  reader: PartReader,
): Pieces | undefined {
  const { isHeaded, readWhole } = reader;
  const parts: ParsedCitation[] = [];
  let start = from;
  // One name can stand in front of a citation, so a piece goes on past one cut and no more.
  let hasName = false;
  let inHeading = false;
  for (const cut of cuts) {
    const endsHeading = matchesAt(ENDS_HEADING, text, cut.end);
    if (inHeading && !endsHeading) continue;
    const piece = text.slice(start, cut.start);
    const part = readWhole(piece);
    const introducesCode = cut.isBareComma && matchesAt(OPENS_CODE, text, cut.end);
    const named =
      !inHeading && !isCitation(part) && introducesCode && splitBeforeName(piece, reader);
    if (named) {
      parts.push(named.part);
      start += named.nameStart;
      hasName = true;
      continue;
    }
    if (!inHeading && !isCitation(part)) inHeading = isHeaded(piece);
    if (inHeading) {
      if (!endsHeading) continue;
    } else if (!isCitation(part) || (introducesCode && canIntroduce(part))) {
      if (hasName) return;
      hasName = true;
      continue;
    }
    parts.push(inHeading ? readHeadedPart(piece, reader) : part);
    start = cut.end;
    hasName = false;
    inHeading = false;
  }
  const piece = text.slice(start, to);
  const last = readWhole(piece);
  if (!isCitation(last) && !isHeaded(piece)) return;
  return { lastStart: start, parts: [...parts, last] };
}

/** The last part so far, while the words of its heading can go on. */
interface OpenPart {
  readonly end: number;
  readonly namesLaw: boolean;
  readonly start: number;
}

/**
 * Divides a normalized text that does not read as one citation. What stands between semicolons is
 * read whole first, so that it can open with the name of a law, and is cut only when that fails.
 * The words of a heading go on behind a semicolon (`Establishment; notice in Federal Register`) up
 * to the next citation. Undefined unless every part is a citation, and one of them of the Code.
 */
export function divideCitation(
  text: string,
  reader: PartReader,
): readonly ParsedCitation[] | undefined {
  const parts: ParsedCitation[] = [];
  let start = 0;
  let inside: Cut[] = [];
  let open: OpenPart | undefined;
  const end: Cut = { start: text.length, end: text.length, isBareComma: false, isSemicolon: true };
  for (const cut of [...findCuts(text), end]) {
    if (!cut.isSemicolon) {
      inside.push(cut);
      continue;
    }
    const segment = text.slice(start, cut.start);
    const whole = reader.readWhole(segment);
    let read: Pieces | undefined =
      whole.kind === 'unparsed'
        ? readPieces(text, start, cut.start, inside, reader)
        : { lastStart: start, parts: [whole] };
    const [first] = read?.parts ?? [];
    const goesOn = open && (first ? open.namesLaw && isOtherLaw(first) : !opensCitation(segment));
    let isOver = !goesOn;
    if (open && goesOn) {
      const at = inside.findIndex(({ end: next }) => matchesAt(ENDS_HEADING, text, next));
      const next = inside[at];
      const namesLaw = open.namesLaw || NAMES_LAW.test(segment);
      open = { ...open, end: next?.start ?? cut.start, namesLaw };
      if (next) {
        read = readPieces(text, next.end, cut.start, inside.slice(at + 1), reader);
        isOver = true;
      }
    }
    if (isOver) {
      if (open) parts.push(readHeadedPart(text.slice(open.start, open.end), reader));
      if (!read) return;
      const last = read.parts.at(-1);
      open =
        last && !isCitation(last)
          ? { start: read.lastStart, end: cut.start, namesLaw: NAMES_LAW.test(segment) }
          : undefined;
      parts.push(...(open ? read.parts.slice(0, -1) : read.parts));
    }
    start = cut.end;
    inside = [];
  }
  if (open) parts.push(readHeadedPart(text.slice(open.start, open.end), reader));
  return parts.length > 1 && !parts.every(isOtherLaw) ? parts : undefined;
}
