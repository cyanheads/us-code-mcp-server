/**
 * @fileoverview Section numbers: their grammar, their order, and the numbers an OLRC section
 * identifier carries.
 * @module services/us-code/citation/section-number
 */

/**
 * `<digits><letters>`, then up to three `-<digits><letters>` suffixes. OLRC uses one suffix at
 * most. The other two let `300aa-1-300aa-34`, a range written with a dash, be read as one token.
 * Dashes are U+2013, the form OLRC's identifiers use. Compile it with the `u` flag.
 */
export const SECTION_NUMBER_SOURCE = String.raw`\d{1,20}[A-Za-z]{0,10}(?:\u{2013}\d{1,20}[A-Za-z]{0,10}){0,3}(?![0-9A-Za-z])`;

const SECTION_NUMBER = new RegExp(`^${SECTION_NUMBER_SOURCE}$`, 'u');
const NUMBER_PARTS = /(\d+)([A-Za-z]*)/g;
const SECTION_IDENTIFIER = /^\/us\/usc\/t\d+a?\/s/;

/** Whether a string is a section number and nothing else. */
export function isSectionNumber(value: string): boolean {
  return SECTION_NUMBER.test(value);
}

/** Length before content, so that longer runs sort after shorter ones when compared as text. */
function field(value: string): string {
  return String(value.length).padStart(2, '0') + value;
}

/**
 * Key that orders section numbers as the Code does when compared as plain text, in SQLite or in
 * JavaScript: digits by value, then letters by length and alphabet without case (`z` before `aa`),
 * then the suffix the same way. Numbers that differ only in case get the same key.
 *
 * @throws {RangeError} when the value is not a section number.
 */
export function sortKey(sectionNumber: string): string {
  if (!isSectionNumber(sectionNumber)) {
    throw new RangeError(`Not a section number: ${sectionNumber.slice(0, 80)}`);
  }
  let key = '';
  for (const [, digits = '', letters = ''] of sectionNumber.matchAll(NUMBER_PARTS)) {
    key += field(digits.replace(/^0+(?=\d)/, '')) + field(letters.toLowerCase());
  }
  return key;
}

/**
 * The two ends of `A–B`, when they rise: `3114–3116`, `77a–77aa`. Each may also be the number of
 * one section.
 */
export function dashedRange(number: string): readonly [string, string] | undefined {
  const [from = '', to = '', ...more] = number.split('\u{2013}');
  if (more.length > 0 || !isSectionNumber(from) || !isSectionNumber(to)) return;
  return sortKey(from) < sortKey(to) ? [from, to] : undefined;
}

/** Two plain numbers with a dash between them, which can be a range: `101\u{2013}106`. */
const PLAIN_RANGE = /^(\d+)\u{2013}(\d+)$/u;

/**
 * Whether a list as OLRC prints it names a number, alone or between two others: `203, 204`,
 * `101\u{2013}106`, `8038 to 8040`.
 */
export function listNames(list: string, sectionNumber: string): boolean {
  const key = sortKey(sectionNumber);
  return list.split(/, (?:and |or )?| and | or /).some((item) => {
    const [from = '', to = from] = item.split(' to ');
    const [, first = from, last = to] = PLAIN_RANGE.exec(item) ?? [];
    return [
      [from, to],
      [first, last],
    ].some(
      ([low = '', high = '']) =>
        isSectionNumber(low) &&
        isSectionNumber(high) &&
        sortKey(low) <= key &&
        key <= sortKey(high),
    );
  });
}

/** The numbers a section identifier names. */
export interface SectionNumbers {
  /** One number, each number of a list, or the two ends of a range. */
  readonly numbers: readonly string[];
  /** True for `s1...1j`, whose two numbers stand for everything between them. */
  readonly range: boolean;
}

/**
 * Reads the numbers out of the identifier of a section numbered within a title: `…/s1983`,
 * `…/s3 …/s4`, `…/s1...1j`. Undefined for anything else, sections of appendix acts included.
 */
export function sectionNumbers(identifier: string): SectionNumbers | undefined {
  const range = identifier.includes('...');
  const numbers: string[] = [];
  for (const part of identifier.split(range ? '...' : ' ')) {
    const number = part.replace(SECTION_IDENTIFIER, '');
    // The far end of a range repeats no path, so only the first part must carry one.
    if (number === part && !(range && numbers.length > 0)) return;
    if (!isSectionNumber(number)) return;
    numbers.push(number);
  }
  return { numbers, range };
}
