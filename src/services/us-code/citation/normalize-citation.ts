/**
 * @fileoverview The one spelling of spaces, dashes, and quotation marks that the citation parsers
 * read.
 * @module services/us-code/citation/normalize-citation
 */

const DASHES = /[-\u{2010}-\u{2015}\u{2212}]/gu;
const QUOTATION_MARKS = /["'`\u{2018}-\u{201f}]/gu;
/** U+200B is not white space to JavaScript, and separates words all the same. */
const SPACES = /[\s\u{200b}]+/gu;

/** Turns every hyphen, dash, and minus into U+2013, the form OLRC's identifiers use. */
export function foldDashes(text: string): string {
  return text.replace(DASHES, '\u{2013}');
}

/**
 * NFC, single spaces, U+2013 for every dash with no spaces around it, no quotation marks, and no
 * closing punctuation. Abbreviations lose their last period with it (`U.S.C.` at the end of a
 * citation), so the parsers treat a closing period as optional.
 */
export function normalizeCitation(input: string): string {
  const text = foldDashes(input.normalize('NFC'))
    .replace(QUOTATION_MARKS, '')
    .replace(SPACES, ' ')
    .replace(/ ?\u{2013} ?/gu, '\u{2013}');
  let start = 0;
  let end = text.length;
  while (start < end && ' ,;'.includes(text.charAt(start))) start++;
  while (end > start && ' .,;'.includes(text.charAt(end - 1))) end--;
  return text.slice(start, end);
}
