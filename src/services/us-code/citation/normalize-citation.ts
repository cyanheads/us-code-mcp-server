/**
 * @fileoverview The one spelling of spaces, dashes, and quotation marks that the citation parsers
 * read.
 * @module services/us-code/citation/normalize-citation
 */

import { composeText } from '../compose-text.js';
import { CODE_CITATION } from './citation-grammar.js';
import { SUPPLEMENTAL_SET } from './rule-set-name.js';

const DASHES = /[-\u{2010}-\u{2015}\u{2212}]/gu;
const QUOTATION_MARKS = /["'`\u{2018}-\u{201f}]/gu;
/** U+200B is not white space to JavaScript, and separates words all the same. */
const SPACES = /[\s\u{200b}]+/gu;

/** Turns every hyphen, dash, and minus into U+2013, the form OLRC's identifiers use. */
export function foldDashes(text: string): string {
  return text.replace(DASHES, '\u{2013}');
}

/** Leaves off the punctuation that closes a text, an ellipsis included. */
export function trimClosing(text: string): string {
  let end = text.length;
  while (end > 0 && ' .,;\u{2026}'.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}

/** Whether a text ends with an ellipsis, inside quotation marks or not. */
export function isCutShort(text: string): boolean {
  let end = text.length;
  while (end > 0 && ' \t\r\n"\'\u{2019}\u{201d})'.includes(text.charAt(end - 1))) end--;
  return ['...', '. . .', '\u{2026}'].some((ellipsis) => text.endsWith(ellipsis, end));
}

/**
 * What the name of a site never holds, and words that say which provision is meant do: a number, a
 * label, a section sign, `subchapter XVIII`, `App. III`, `Social Security`.
 */
const CAN_CITE = new RegExp(
  String.raw`[\d(\u{a7}]|(?<![a-z])(?:app(?:endix|\.)|art(?:icle|\.)|ch(?:apter|\.)|div(?:ision|\.)|notes?(?![a-z])|pt\.|sub(?:ch|div|part|t)|(?:part|title) (?:[ivxl]{1,7}|[a-z])(?![a-z])|${SUPPLEMENTAL_SET})`,
  'iu',
);

/**
 * Leaves off the name of the site that the title of a web page was copied from: `| U.S. Code | US
 * Law | LII`. No citation and no heading of the Code holds a bar.
 */
export function leaveOffSite(text: string): string {
  const bar = text.indexOf('|');
  return bar < 0 || CAN_CITE.test(text.slice(bar)) ? text : text.slice(0, bar);
}

/**
 * Where the parenthesis that closes a text opens, with the ones inside it passed over. Undefined
 * when the text does not end with one, or it never opens.
 */
export function openingOfLast(text: string): number | undefined {
  if (!text.endsWith(')')) return;
  let depth = 0;
  for (let at = text.length - 1; at >= 0; at--) {
    const char = text.charAt(at);
    if (char === ')') depth++;
    else if (char === '(' && --depth === 0) return at;
  }
  return;
}

/**
 * NFC, single spaces, U+2013 for every dash with no spaces around it, no quotation marks, no
 * closing punctuation, no name of a site, and no parentheses around the whole. A label such as
 * `(5a)` keeps its own.
 * Abbreviations lose their last period too (`U.S.C.` at the end of a citation), so the parsers
 * treat a closing period as optional.
 */
export function normalizeCitation(input: string): string {
  const text = foldDashes(composeText(leaveOffSite(input)))
    .replace(QUOTATION_MARKS, '')
    .replace(SPACES, ' ')
    .replace(/ ?\u{2013} ?/gu, '\u{2013}');
  let start = 0;
  while (start < text.length && ' ,;'.includes(text.charAt(start))) start++;
  const citation = trimClosing(text.slice(start));
  const inner = openingOfLast(citation) === 0 ? trimClosing(citation.slice(1, -1)).trimStart() : '';
  return inner.includes(' ') || CODE_CITATION.test(inner) ? inner : citation;
}

/** Finds words of a normalized text in the input that it was made from. */
export interface Spelling {
  /** The last place that has the words, as written there. */
  last(words: string): string;
  /** The same for the next place behind the one found before. */
  next(words: string): string;
}

const IS_DASH = new RegExp(DASHES.source, 'u');
/** Those that mark a quotation, and would end the one that a message puts the words in. */
const DOUBLE_MARKS = /["\u{201c}-\u{201f}]/gu;
const IS_QUOTATION_MARK = new RegExp(QUOTATION_MARKS.source, 'u');
const IS_SPACE = /[\s\u{200b}]/u;

/**
 * Gives words of a normalized text back with the apostrophes and dashes of the input, for a message
 * that quotes them. Words that the input does not have come back as they are.
 */
export function spellingOf(input: string): Spelling {
  const text = composeText(input);
  const places: number[] = [];
  let folded = '';
  let kept = '';
  for (let at = 0; at < text.length; at++) {
    const char = text.charAt(at);
    if (IS_QUOTATION_MARK.test(char)) continue;
    if (IS_SPACE.test(char)) {
      if (kept === ' ' || kept === '\u{2013}') continue;
      kept = ' ';
    } else if (IS_DASH.test(char)) {
      if (kept === ' ') {
        folded = folded.slice(0, -1);
        places.pop();
      }
      kept = '\u{2013}';
    } else kept = char;
    folded += kept;
    places.push(at);
  }
  const written = (at: number, words: string): string =>
    at < 0
      ? words
      : text
          .slice(places[at], (places[at + words.length - 1] ?? 0) + 1)
          .replace(DOUBLE_MARKS, '')
          .replace(SPACES, ' ');
  let from = 0;
  return {
    last: (words) => (words === '' ? words : written(folded.lastIndexOf(words), words)),
    next(words) {
      const at = words === '' ? -1 : folded.indexOf(words, from);
      if (at >= 0) from = at + words.length;
      return written(at, words);
    },
  };
}
