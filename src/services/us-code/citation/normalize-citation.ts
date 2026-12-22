/**
 * @fileoverview The one spelling of spaces, dashes, and quotation marks that the citation parsers
 * read.
 * @module services/us-code/citation/normalize-citation
 */

import { composeText } from '../compose-text.js';

const DASHES = /[-\u{2010}-\u{2015}\u{2212}]/gu;
const QUOTATION_MARKS = /["'`\u{2018}-\u{201f}]/gu;
/** U+200B is not white space to JavaScript, and separates words all the same. */
const SPACES = /[\s\u{200b}]+/gu;

/** Turns every hyphen, dash, and minus into U+2013, the form OLRC's identifiers use. */
export function foldDashes(text: string): string {
  return text.replace(DASHES, '\u{2013}');
}

/** Leaves off the punctuation that closes a text. */
export function trimClosing(text: string): string {
  let end = text.length;
  while (end > 0 && ' .,;'.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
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
 * closing punctuation, and no parentheses around the whole. A label such as `(5a)` keeps its own.
 * Abbreviations lose their last period too (`U.S.C.` at the end of a citation), so the parsers
 * treat a closing period as optional.
 */
export function normalizeCitation(input: string): string {
  const text = foldDashes(composeText(input))
    .replace(QUOTATION_MARKS, '')
    .replace(SPACES, ' ')
    .replace(/ ?\u{2013} ?/gu, '\u{2013}');
  let start = 0;
  while (start < text.length && ' ,;'.includes(text.charAt(start))) start++;
  const citation = trimClosing(text.slice(start));
  const inner = openingOfLast(citation) === 0 ? trimClosing(citation.slice(1, -1)).trimStart() : '';
  return inner.includes(' ') ? inner : citation;
}
