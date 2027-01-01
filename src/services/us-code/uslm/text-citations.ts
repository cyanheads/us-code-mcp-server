/**
 * @fileoverview Reads section citations out of the wording, where OLRC did not link them. OLRC
 * links most citations, but nearly none within title 26 and few lists.
 *
 * Every pattern here is anchored on a word or number and runs forward from it, so the work is
 * linear in the length of the text.
 * @module services/us-code/uslm/text-citations
 */

import { continuedLevels, endOfRange } from '../citation/list-levels.js';
import type { CitedProvision } from '../citation/range-key.js';
import { sortKey } from '../citation/section-number.js';

/** A citation read from the wording. The dashes of its number are U+2013. */
export interface TextCitation extends CitedProvision {
  /** Offset of the number or label, or of the words before the first number of a list. */
  readonly at: number;
  readonly title: string;
}

/** A range of sections, or of subdivisions of one section. Its ends are citations of their own. */
export interface CitedRange {
  /** Offset of its first end, as for a citation. */
  readonly at: number;
  readonly from: CitedProvision;
  readonly title: string;
  readonly to: CitedProvision;
}

export interface TextCitations {
  readonly citations: readonly TextCitation[];
  /** Without those that can be one number: `3114–3116` is a citation. */
  readonly ranges: readonly CitedRange[];
}

/** What decides how a text's citations are read. */
export interface CitationContext {
  /** Whether a bare `section 6013` means a section of the same title. */
  readonly bareMeansSameTitle: boolean;
  /** Stretches that OLRC linked, in any order. */
  readonly links: readonly { readonly end: number; readonly start: number }[];
  /**
   * Whether `of this title` in a quotation means a title of the quoted act. It does in every note
   * but those that quote the Code itself.
   */
  readonly quotesOtherActs: boolean;
  /** Title the text is in. */
  readonly title: string;
}

/**
 * `6013`, `1395w–4`, or a range such as `3114–3116`. Of `1320f–1320f–7`, it is the part before the
 * first dash. A decimal (`section 27.952`) is a regulation, and the number in front of `U.S.C.` or
 * `Stat.` a title or a volume.
 */
const NUMBER = String.raw`\d{1,6}[A-Za-z]{0,5}(?:[\u{2013}-](?!\d{1,6}[A-Za-z]{0,5}[\u{2013}-]\d{1,6}[A-Za-z]{0,2}(?![0-9A-Za-z\u{2013}-]))\d{1,6}[A-Za-z]{0,2})?(?![0-9A-Za-z]|\.\d| ?U\. ?S\. ?C\.| Stat\.)`;
const LABEL = String.raw`\([0-9A-Za-z]{1,6}\)`;
const PATH = `(?: ?${LABEL})*`;
const LIST_START = /\b[Ss]ections? (?=\d)/g;
/** A number with its subdivision, or a further subdivision: the `(b)` of `section 401(a) and (b)`. */
const LIST_ITEM = new RegExp(`(${NUMBER})(${PATH})|(${LABEL}${PATH})`, 'uy');
/** Footnote calls stand between a number and the words that go with it. */
const CALLS = String.raw`(?: ?(?:\[\^\w+\]|\^\d+))*`;
/** What joins two items: a comma, a word such as `and`, or the word or dash of a range. */
const SEPARATOR = new RegExp(
  String.raw`${CALLS}(?:,${CALLS} (?:(?:(and|or)|(to|through)) )?| (?:(and|or|&)|(to|through)) |([\u{2013}-](?=[(\d])|\u{2014}(?=\d)))`,
  'uy',
);
/** The parts a section can be placed in before its title: the `subtitle I of` of title 41. */
const WITHIN = `(?:(?:subtitle|(?:sub)?chapter|(?:sub)?part) [0-9A-Z]{1,8} of ){0,3}`;
const TITLE = String.raw`(?:(this title\b)|[Tt]itle (\d{1,2})\b(?!,? (?:of the )?(?:Code of Federal|C\.? ?F\.? ?R|[Aa]pp(?:endix\b|\.))))`;
/** `of this title`, `of title 26`, or `of` and `in` before anything else, such as another act. */
const FOLLOWED_BY = new RegExp(
  String.raw`${CALLS}(?: ?\([^()]{0,80}\)${CALLS})?(?: (?:of|in) |, (?:respectively|inclusive),? of |, of (?=(?:such|the|this|[Tt]itle) ))(?:${WITHIN}${TITLE}|)`,
  'uy',
);
/**
 * A title or act named further on, past the end of a parenthesis or past chapters that share it:
 * `(except sections 3302 and 4711) of subtitle I of title 41`,
 * `section 1030 or chapter 119 of title 18`. Any other `of` there belongs to the words before the
 * parenthesis: `(as defined in section 61) of the taxpayer`.
 */
const FOLLOWED_LATER = new RegExp(
  String.raw`${CALLS}(?:\)|,? (?:(?:and|or) )?(?:sub)?(?:chapter|part)s? [^.;()\u{2014}]{1,80}?) of (?:${WITHIN}${TITLE}|such Act\b)`,
  'uy',
);
const CODE_CITATION = /\b(\d{1,2}) ?U\. ?S\. ?C\. ?(?:\u{a7}+ ?)?(?=\d)/gu;
/** What closes a list behind `U.S.C.`, so that all of it belongs to the citation. */
const CLOSED = new RegExp(String.raw`${CALLS}(?:[)\].;"\u{201d}|]|,? (?:et seq|note)\b|$)`, 'uy');
const QUOTE_MARKS = /["\u{201c}\u{201d}[\]]/gu;

interface ListItem extends CitedProvision {
  readonly at: number;
  readonly end: number;
}

const labelsOf = (printed: string): string[] =>
  Array.from(printed.matchAll(/[0-9A-Za-z]+/g), ([label]) => label);

/** The provisions after a citation's opening. */
interface CitedList {
  readonly end: number;
  readonly items: readonly ListItem[];
  /** How many of the items a word such as `and` holds together. */
  readonly joined: number;
  readonly ranges: readonly (readonly [from: ListItem, to: ListItem])[];
}

/**
 * Path of a further subdivision, from the one before it. The end of a range has the labels around
 * its start. Undefined when the labels fit no level or several.
 */
function continuePath(
  path: readonly string[],
  labels: readonly string[],
  endsRange: boolean,
): readonly string[] | undefined {
  const end = endsRange ? endOfRange(path, labels) : undefined;
  if (end) return end;
  const [level, other] = continuedLevels(path, labels[0] ?? '');
  return level === undefined || other !== undefined
    ? undefined
    : [...path.slice(0, level), ...labels];
}

/** Reads the list that starts with the number at `start`. Its first item opens at `opening`. */
function readList(text: string, opening: number, start: number): CitedList {
  const items: ListItem[] = [];
  const ranges: [ListItem, ListItem][] = [];
  let at = start;
  let end = start;
  let joined = 0;
  let isJoined = true;
  let endsRange = false;
  /** Labels of the item before. Undefined when they are not known. */
  let path: readonly string[] | undefined;
  for (;;) {
    LIST_ITEM.lastIndex = at;
    const match = LIST_ITEM.exec(text);
    const last = items.at(-1);
    const [, printed, below = '', further = ''] = match ?? [];
    if (!match || !(printed || last)) break;
    end = LIST_ITEM.lastIndex;
    const number = printed?.replaceAll('-', '\u{2013}') ?? last?.number ?? '';
    if (!printed) path = path && continuePath(path, labelsOf(further), endsRange);
    // The second number of `460l\u{2013}4 through 11` is not a section's own.
    else if (endsRange && last && sortKey(last.number) > sortKey(number)) path = undefined;
    else path = labelsOf(below);
    if (path) {
      const item = { at: last ? at : opening, end, number, path: path.join('/') };
      if (endsRange && last) ranges.push([last, item]);
      items.push(item);
    }
    if (isJoined) joined = items.length;
    SEPARATOR.lastIndex = end;
    const separator = SEPARATOR.exec(text);
    if (!separator) break;
    const [, afterComma, rangeAfterComma, word, rangeWord, dash] = separator;
    endsRange = (rangeAfterComma ?? rangeWord ?? dash) !== undefined;
    isJoined = endsRange || (afterComma ?? word) !== undefined;
    at = SEPARATOR.lastIndex;
  }
  return { end, items, joined, ranges };
}

/**
 * Only explicit directions in a placeholder note. One sentence can direct the reader to
 * several titles. A note about a section, or a citation in the explanation, is no direction.
 */
export function dispositionDirections(text: string, title: string): Omit<TextCitation, 'at'>[] {
  const targets: Omit<TextCitation, 'at'>[] = [];
  // A list in 45 USC 431 includes “20103 note”. The misspelling is in 42 USC 7386.
  const words = text
    .replace(/ et seq\.|, \d{1,6} note(?=,)/g, '')
    .replaceAll('repsectively', 'respectively');
  let inDirection = false;
  for (const match of words.matchAll(
    /\bsee(?:, (?:generally|now),)? sections? (?=\d)|(?:, | and )sections? (?=\d)|[.;\n]/gi,
  )) {
    const [lead] = match;
    if (lead.length === 1) {
      inDirection = false;
      continue;
    }
    if (/^see/i.test(lead)) inDirection = true;
    if (!inDirection) continue;
    const list = readList(words, match.index, match.index + lead.length);
    FOLLOWED_BY.lastIndex = list.end;
    FOLLOWED_LATER.lastIndex = list.end;
    const followed = FOLLOWED_BY.exec(words) ?? FOLLOWED_LATER.exec(words);
    const citedTitle = followed?.[1] ? title.replace(/a$/, '') : followed?.[2];
    if (!citedTitle) continue;
    for (const { number, path } of list.items) {
      targets.push({ number, path, title: citedTitle });
    }
  }
  return targets;
}

/** Says of rising offsets whether they stand in a quotation and outside square brackets. */
function quotationTracker(text: string): (at: number) => boolean {
  const marks = text.matchAll(QUOTE_MARKS);
  let next = marks.next();
  let quoted = false;
  let brackets = 0;
  return (at) => {
    for (; !next.done && next.value.index < at; next = marks.next()) {
      const [mark] = next.value;
      // Each paragraph of a long quotation opens with a mark and only the last one closes.
      if (mark === '\u{201c}') quoted = true;
      else if (mark === '\u{201d}') quoted = false;
      else if (mark === '"') quoted = !quoted;
      else if (mark === '[') brackets++;
      else if (brackets > 0) brackets--;
    }
    return quoted && brackets === 0;
  };
}

/** Says of rising stretches whether one of the links overlaps them. */
function linkTracker(links: CitationContext['links']): (start: number, end: number) => boolean {
  const ordered = links.toSorted((a, b) => a.start - b.start);
  let index = 0;
  return (start, end) => {
    while (index < ordered.length && (ordered[index]?.end ?? 0) <= start) index++;
    return (ordered[index]?.start ?? Number.POSITIVE_INFINITY) < end;
  };
}

/** Citations the wording makes and OLRC did not link, whether or not the sections exist. */
export function readTextCitations(text: string, context: CitationContext): TextCitations {
  const { bareMeansSameTitle, links, quotesOtherActs, title } = context;
  const citations: TextCitation[] = [];
  const ranges: CitedRange[] = [];
  let isLinked = linkTracker(links);
  // Without a title behind it, a tail that only commas join may not belong to the list: `under
  // section 14526, 75 percent of` cites one section.
  const cite = (citedTitle: string, list: CitedList, isWhole: boolean): void => {
    const cited = isWhole ? list.items : list.items.slice(0, list.joined);
    for (const { at, end, number, path } of cited) {
      if (!isLinked(at, end)) citations.push({ title: citedTitle, number, path, at });
    }
    const end = cited.at(-1)?.end ?? 0;
    for (const [from, to] of list.ranges) {
      if (to.end <= end) ranges.push({ title: citedTitle, from, to, at: from.at });
    }
  };

  const isQuoted = quotationTracker(text);
  for (const { 0: opening, index } of text.matchAll(LIST_START)) {
    const list = readList(text, index, index + opening.length);
    if (list.items.length === 0) continue;
    FOLLOWED_BY.lastIndex = list.end;
    FOLLOWED_LATER.lastIndex = list.end;
    const followed = FOLLOWED_BY.exec(text) ?? FOLLOWED_LATER.exec(text);
    let citedTitle: string | undefined;
    if (!followed) citedTitle = bareMeansSameTitle ? title : undefined;
    else if (followed[2]) citedTitle = String(Number(followed[2]));
    else if (followed[1] && !(quotesOtherActs && isQuoted(index))) citedTitle = title;
    if (citedTitle !== undefined) cite(citedTitle, list, followed !== null);
  }

  isLinked = linkTracker(links);
  for (const { 0: opening, 1: citedTitle, index } of text.matchAll(CODE_CITATION)) {
    const list = readList(text, index, index + opening.length);
    CLOSED.lastIndex = list.end;
    cite(String(Number(citedTitle)), list, CLOSED.test(text));
  }
  return { citations, ranges };
}
