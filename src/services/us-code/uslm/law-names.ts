/**
 * @fileoverview Reads the names of laws out of the sentences that give them: `This Act may be cited
 * as the “Clean Air Act”`.
 * @module services/us-code/uslm/law-names
 */

import { MONTH_PREFIX } from './law-links.js';

/** A name and the law OLRC credits with it. */
export interface LawName {
  /** Key of the law. Only names in notes carry it: `117-228`, `1934-06-06/404`. */
  readonly law?: string;
  readonly name: string;
}

interface LawNameOptions {
  /** Whether the text exists to give a name, so that `known as` counts and not only `cited as`. */
  readonly givesShortTitle: boolean;
  /** Where the text is from. A paragraph of a note opens with the law it is about. */
  readonly source: 'note' | 'section';
}

const MAX_NAME_LENGTH = 220;
const CUE = /\b(cited|known|referred to)(?: \w+){0,3}? as (?:the |an? )?/g;
const OPENING_QUOTE = /[\u{201c}\u{2018}"]/uy;
const NEXT_NAME = /(?:,? (?:or|and)|,)? ?(?:as )?(?:the |an? )?(?=[\u{201c}\u{2018}"])/uy;
/** Up to `Act` or the like, with the year or the subject after it: `Federal Rules of Evidence`. */
const UNQUOTED =
  /[A-Z][^.;:\u{201c}\u{201d}\u{2018}"\n]{3,140}?\b(?:Act|Amendments|Code|Law|Rules)\b(?: of \d{4}\b| of (?:the )?[A-Z]\w*(?:(?: of| and| the){0,3} [A-Z]\w*){0,6})?/uy;
const UNQUOTED_CUE =
  /\b(?:(?:may|shall) be (?:cited|known)(?: \w+){0,3}|(?:popularly|commonly) known) as (?:the )?$/;
/** Before a further name without quotation marks: `the Weeks Law, and also as the Weeks Act`. */
const NEXT_UNQUOTED = /(?:,? (?:or|and)|,)(?: also)? as (?:the )?(?=[A-Z])/uy;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** `Pub. L. 88–352, § 1, …`, `Act July 14, 1955, ch. 360, …`, `Section 800 of Pub. L. 90–284, …` */
const PARAGRAPH_LAW = new RegExp(
  String.raw`^\s*[\u{201c}[(]{0,3}(?:(?:sub)?(?:title|division|section|chapter|part)s?\b.{0,80}? of (?:the )?)?(?:pub\. l\. (\d+)\u{2013}(\d+)|(?:acts? (?:of )?)?(${MONTH_PREFIX})[a-z]*\.? (\d{1,2}), (\d{4}), ch\. (\w+))`,
  'iu',
);

function paragraphLaw(paragraph: string): string | undefined {
  const [, congress, number, month, day = '', year, chapter] =
    PARAGRAPH_LAW.exec(paragraph.slice(0, 240)) ?? [];
  if (congress) return `${Number(congress)}-${Number(number)}`;
  if (!month) return;
  const monthNumber = String(MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
  return `${year}-${monthNumber}-${day.padStart(2, '0')}/${chapter}`;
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
 * Law of the paragraph around rising offsets, or of the nearest earlier one that opens with a law.
 */
function lawTracker(text: string): (at: number) => string | undefined {
  let lineStart = 0;
  let law: string | undefined;
  return (at) => {
    while (lineStart <= at) {
      const lineEnd = text.indexOf('\n', lineStart);
      const next = lineEnd === -1 ? text.length + 1 : lineEnd + 1;
      law = paragraphLaw(text.slice(lineStart, Math.min(next, lineStart + 240))) ?? law;
      lineStart = next;
    }
    return law;
  };
}

/** Every name a text gives, each once, in order. */
export function readLawNames(text: string, { givesShortTitle, source }: LawNameOptions): LawName[] {
  const names = new Map<string, LawName>();
  const lawAt = lawTracker(text);
  const add = (name: string, at: number): void => {
    const cleaned = name
      .replace(/\s+/g, ' ')
      .replace(/[\s,.;]+$/, '')
      .trim();
    if (cleaned.length < 3 || names.has(cleaned)) return;
    const law = source === 'note' ? lawAt(at) : undefined;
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
