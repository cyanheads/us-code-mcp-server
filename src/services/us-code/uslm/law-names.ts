/**
 * @fileoverview Reads the names of laws out of the sentences that give them: `This Act may be cited
 * as the “Clean Air Act”`.
 * @module services/us-code/uslm/law-names
 */

import { MONTH_PREFIX } from './law-links.js';

/** A name and the law OLRC credits with it. */
export interface LawName {
  /**
   * Key of the law, `117-228` or `1934-06-06/404`. Only names in notes carry it: the law that opens
   * the paragraph, which is looked up in the source credit when only its date is given, or the older
   * act that it gave the name to.
   */
  readonly law?: string;
  readonly name: string;
}

/** A law in a source credit. */
export interface CreditLaw {
  /** `YYYY-MM-DD`. The Revised Statutes have none. */
  readonly date?: string;
  readonly law: string;
}

interface LawNameOptions {
  /**
   * Laws of the credit above a note, in order. The first enacted the section, and a later law can
   * have given it the name.
   */
  readonly credit?: readonly CreditLaw[];
  /** Whether the text exists to give a name, so that `known as` counts and not only `cited as`. */
  readonly givesShortTitle: boolean;
  /** Where the text is from. A paragraph of a note opens with the law it is about. */
  readonly source: 'note' | 'section';
}

/** Most characters of a name. The longest in the Code has 196. */
export const MAX_NAME_LENGTH = 220;
const CUE = /\b(cited|known|referred to)(?: \w+){0,3}? as (?:the |an? )?/g;
const OPENING_QUOTE = /[\u{201c}\u{2018}"]/uy;
const NEXT_NAME = /(?:,? (?:or|and)|,)? ?(?:as )?(?:the |an? )?(?=[\u{201c}\u{2018}"])/uy;
/** Up to `Act` or the like, with the year or the subject after it: `Federal Rules of Evidence`. */
const UNQUOTED =
  /[A-Z][^.;:\u{201c}\u{201d}\u{2018}"\n]{3,140}?\b(?:Act|Amendments|Code|Law|Rules)\b(?: of \d{4}\b| of (?:the )?[A-Z]\w*(?:(?: of| and| the){0,3} [A-Z]\w*){0,6})?/uy;
const UNQUOTED_CUE =
  /\b(?:(?:may|shall) be (?:cited|known)(?: \w+){0,3}|(?:popularly|commonly) (?:known|referred to)) as (?:the )?$/;
/** Before a further name without quotation marks: `the Weeks Law, and also as the Weeks Act`. */
const NEXT_UNQUOTED = /(?:,? (?:or|and)|,)(?: also)? as (?:the )?(?=[A-Z])/uy;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const OPENING = String.raw`^\s*[\u{201c}[(]{0,3}(?:(?:sub)?(?:title|division|section|chapter|part)s?\b.{0,80}? of (?:the )?)?`;
const DATE = String.raw`(${MONTH_PREFIX})[a-z]*\.? (\d{1,2}), (\d{4})`;
/** `Pub. L. 88–352, § 1, …`, `Act July 14, 1955, ch. 360, …`, `Section 800 of Pub. L. 90–284, …` */
const PARAGRAPH_LAW = new RegExp(
  String.raw`${OPENING}(?:pub\. l\. (\d+)\u{2013}(\d+)|(?:acts? (?:of )?)?${DATE}, ch\. (\w+))`,
  'iu',
);
/** `Act June 28, 1934, which enacted this subchapter, …`, without its chapter. */
const PARAGRAPH_ACT = new RegExp(`${OPENING}acts? (?:of )?${DATE}`, 'iu');

/** The first law that a clause names, by its number or its date. */
const NAMED_IN_CLAUSE = new RegExp(
  String.raw`(?:pub\. l\.|public law) (\d+)\u{2013}(\d+)|\b${DATE}`,
  'iu',
);
/** Characters before a name in which its clause is looked for. The longest in the Code has 404. */
const CLAUSE_LENGTH = 1000;
/** Opens what a law said about another: `provided that `, `, amended Pub. L. 86\u{2013}735 to provide: `. */
const SAID_OF_ANOTHER = /provided|, (?:added|amended)\b/g;
const BRACKETED = /\[[^[\]]*\]/g;

function isoDate(month: string, day: string, year: string): string {
  const monthNumber = String(MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
  return `${year}-${monthNumber}-${day.padStart(2, '0')}`;
}

function paragraphLaw(paragraph: string): string | undefined {
  const [, congress, number, month, day = '', year = '', chapter] =
    PARAGRAPH_LAW.exec(paragraph.slice(0, 240)) ?? [];
  if (congress) return `${Number(congress)}-${Number(number)}`;
  return month && `${isoDate(month, day, year)}/${chapter}`;
}

/**
 * The law of a date, for a paragraph that opens with an act and not its chapter: the one of the
 * paragraph above, or the only one of the credit.
 */
function lawOfDate(
  date: string,
  above: string | undefined,
  credit: readonly CreditLaw[],
): string | undefined {
  if (above?.startsWith(`${date}/`)) return above;
  const laws = new Set(credit.filter((each) => each.date === date).map(({ law }) => law));
  return laws.size === 1 ? [...laws][0] : undefined;
}

/** The law that a paragraph opens with, or else the one of the paragraph above. */
function lawAfter(
  paragraph: string,
  above: string | undefined,
  credit: readonly CreditLaw[],
): string | undefined {
  const law = paragraphLaw(paragraph);
  if (law) return law;
  const [, month, day = '', year = ''] = PARAGRAPH_ACT.exec(paragraph.slice(0, 240)) ?? [];
  return month ? lawOfDate(isoDate(month, day, year), above, credit) : above;
}

/**
 * Whether the words that give a name are about a law: `provided in part that act Mar. 4, 1923, \u{2026} may
 * be cited as`. They run from the last word that says what the paragraph's own law did, or from the
 * start of a paragraph that opens with none. What stands before them names laws for other reasons.
 *
 * @param start of the paragraph
 * @param end of the clause, where the name follows
 */
function isAbout(text: string, start: number, end: number, { date, law }: CreditLaw): boolean {
  const from = Math.max(start, end - CLAUSE_LENGTH);
  const words = text.slice(from, end);
  const said = [...words.matchAll(SAID_OF_ANOTHER)].at(-1);
  if (!said && (from > start || paragraphLaw(words))) return false;
  const clause = words.slice(said?.index ?? 0).replace(BRACKETED, '');
  const [, congress, number, month, day = '', year = ''] = NAMED_IN_CLAUSE.exec(clause) ?? [];
  if (congress) return law === `${Number(congress)}-${Number(number)}`;
  return month !== undefined && date === isoDate(month, day, year);
}

/**
 * End of the name that opens at `start`. A single closing quote is also an apostrophe, so
 * `‘Veterans’ Benefits Act of 1957’` closes at the mark that no further word of the name follows.
 */
function closingQuote(text: string, start: number, opening: string): number | undefined {
  const limit = Math.min(text.length, start + MAX_NAME_LENGTH);
  const closing = opening === '\u{2018}' ? '\u{2019}' : opening === '"' ? '"' : '\u{201d}';
  let first: number | undefined;
  for (let at = start; at < limit; at++) {
    const character = text[at] ?? '';
    if (/[\u{201c}\u{2018}\n]/u.test(character)) break;
    if (character !== closing) continue;
    if (closing !== '\u{2019}') return at;
    first ??= at;
    const after = text.slice(at + 1, at + 8);
    if (!/^(?:[A-Za-z]| (?:and |or |of |for )?[A-Z])/.test(after)) return at;
  }
  return first;
}

/**
 * Start of the paragraph around rising offsets, and its law, or that of the nearest earlier one that
 * opens with a law.
 */
function lawTracker(
  text: string,
  credit: readonly CreditLaw[],
): (at: number) => { law: string | undefined; start: number } {
  let lineStart = 0;
  let start = 0;
  let law: string | undefined;
  return (at) => {
    while (lineStart <= at) {
      const lineEnd = text.indexOf('\n', lineStart);
      const next = lineEnd === -1 ? text.length + 1 : lineEnd + 1;
      law = lawAfter(text.slice(lineStart, Math.min(next, lineStart + 240)), law, credit);
      start = lineStart;
      lineStart = next;
    }
    return { law, start };
  };
}

/** Every name a text gives, each once, in order. */
export function readLawNames(
  text: string,
  { credit = [], givesShortTitle, source }: LawNameOptions,
): LawName[] {
  const names = new Map<string, LawName>();
  const lawAt = lawTracker(text, credit);
  const [enactedBy] = credit;
  /** The act that a name in a note is for, when the paragraph gives a law. */
  const lawOfName = (at: number): string | undefined => {
    const { law, start } = lawAt(at);
    if (!law || !enactedBy || law === enactedBy.law) return law;
    return isAbout(text, start, at, enactedBy) ? enactedBy.law : law;
  };
  const add = (name: string, at: number): void => {
    const cleaned = name
      .replace(/\s+/g, ' ')
      .replace(/[\s,.;]+$/, '')
      .trim();
    if (cleaned.length < 3 || names.has(cleaned)) return;
    const law = source === 'note' ? lawOfName(at) : undefined;
    names.set(cleaned, { name: cleaned, ...(law && { law }) });
  };
  for (const cue of text.matchAll(CUE)) {
    const start = cue.index + cue[0].length;
    if (cue[1] !== 'cited' && !givesShortTitle) continue;
    let at = start;
    let found = false;
    for (;;) {
      OPENING_QUOTE.lastIndex = at;
      const opening = OPENING_QUOTE.exec(text)?.[0];
      const end = opening && closingQuote(text, at + 1, opening);
      if (!end) break;
      found = true;
      add(text.slice(at + 1, end), cue.index);
      NEXT_NAME.lastIndex = end + 1;
      const next = NEXT_NAME.exec(text);
      if (!next) break;
      at = next.index + next[0].length;
    }
    if (found || (source === 'note' && !givesShortTitle)) continue;
    if (!UNQUOTED_CUE.test(text.slice(Math.max(0, cue.index - 10), start))) continue;
    for (let next: number | undefined = start; next !== undefined; ) {
      UNQUOTED.lastIndex = next;
      const unquoted = UNQUOTED.exec(text)?.[0];
      if (!unquoted) break;
      add(unquoted, cue.index);
      NEXT_UNQUOTED.lastIndex = next + unquoted.length;
      const link = NEXT_UNQUOTED.exec(text);
      next = link ? link.index + link[0].length : undefined;
    }
  }
  return [...names.values()];
}
