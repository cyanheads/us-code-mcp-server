/**
 * @fileoverview The notes of the advisory committees under the federal rules: how a citation points
 * to one, and which notes of a rule carry it.
 * @module services/us-code/citation/committee-note
 */

import { YEAR } from './citation-grammar.js';
import type { CitationNote } from './citation-lookup.js';
import { openingOfLast } from './normalize-citation.js';
import type { CommitteeNote } from './parsed-citation.js';

/* The words of a citation, as `normalizeCitation` leaves them: `committees` for `committee's`. */
const ADVISORY = String.raw`(?:advisory|adv\.?) `;
const COMMITTEE = String.raw`comm(?:ittees?|\.?s?)`;
/** `Committee Notes on Rules` and `Notes of Advisory Committee on Proposed Rules` are OLRC's. */
const NAME = String.raw`(?:(?:${ADVISORY})?${COMMITTEE} n(?:otes?|n?\.?)(?: on (?:proposed )?rules)?|notes? (?:of|on) (?:the )?${ADVISORY}${COMMITTEE}(?: on (?:proposed )?rules)?)`;
const KIND = String.raw`(?: (?:proposed(?: rules?)?|supplementary notes?(?: regarding rules \d{1,2} and \d{1,2})?|amend(?:ments?|s?\.?)|adoption|enactment|rules?))?`;
const TIME = String.raw`(?:(?:,? (?:(?:to|on|for|of|from) (?:the )?)?|\u{2013})${YEAR}${KIND}| \(${YEAR}${KIND}\)|,? (?:to|on) (?:the )?proposed rules?)`;
const WORDS = `(?:the )?${NAME}${TIME}?`;

const CLOSING = new RegExp(String.raw`(?:[,:.]? |\u{2013})${WORDS}$`, 'iu');
const ENCLOSED = new RegExp(String.raw`^\(${WORDS}\)$`, 'iu');
/** Longer than any of them. */
const MAX_LENGTH = 160;

const HAS_YEAR = new RegExp(YEAR);
const IS_PROPOSED = /proposed/i;

/**
 * Takes the words that point to a committee's note off the end of a normalized citation. No year is
 * read in front of them: `2001 advisory committee's note` can follow Bankruptcy Rule 2001.
 */
export function splitCommitteeNote(
  text: string,
): { readonly body: string; readonly note: CommitteeNote } | undefined {
  const open = openingOfLast(text) ?? 0;
  const enclosed = text.length - open <= MAX_LENGTH && ENCLOSED.exec(text.slice(open));
  const words = (enclosed || CLOSING.exec(text.slice(-MAX_LENGTH)))?.[0];
  if (words === undefined) return;
  const year = HAS_YEAR.exec(words)?.[0];
  return {
    body: text.slice(0, -words.length).trimEnd(),
    note: { isProposed: IS_PROPOSED.test(words), ...(year !== undefined && { year }) },
  };
}

/** The words for a note, as `splitCommitteeNote` reads them. */
export function citeCommitteeNote({ isProposed, year }: CommitteeNote): string {
  const name = "advisory committee's note";
  if (isProposed) return `${name} to ${year === undefined ? '' : `${year} `}proposed rules`;
  return year === undefined ? name : `${name} (${year})`;
}

/** One note of the committee. */
export interface PrintedCommitteeNote {
  readonly heading: string;
  /** Its own number, and those of the notes after it that go on with it under other headings. */
  readonly numbers: readonly [number, ...number[]];
  readonly year?: string;
}

const HEADING =
  /^(?:committee notes?(?: on rules)?|notes? (?:of|on) (?:the )?advisory committee)(?![a-z])/i;
/** Headings of notes that come from somewhere else, and end what the committee's note holds. */
const OTHER_SOURCE =
  /^(?:amendment by|conference committee|congressional|dissenting|effective|legislative|notes? (?:of|on)|prior rule|supersedure|termination)(?![a-z])/i;

/**
 * The committee's notes among those of a rule. OLRC divides ten of them: the 1966 note to Civil Rule
 * 19 is a heading without text, and three notes with headings of their own follow it.
 */
export function printedCommitteeNotes(notes: readonly CitationNote[]): PrintedCommitteeNote[] {
  const printed: { heading: string; numbers: [number, ...number[]]; year?: string }[] = [];
  let isOpen = false;
  for (const { heading = '', number, topic } of notes) {
    if (HEADING.test(heading)) {
      const year = HAS_YEAR.exec(heading)?.[0];
      printed.push({ heading, numbers: [number], ...(year !== undefined && { year }) });
      isOpen = true;
    } else if (topic !== 'miscellaneous' || OTHER_SOURCE.test(heading)) isOpen = false;
    else if (isOpen) printed.at(-1)?.numbers.push(number);
  }
  return printed;
}

/** The note a citation points to. A note on proposed rules is known by that, whatever its year. */
export function findCommitteeNote(
  printed: readonly PrintedCommitteeNote[],
  { isProposed, year }: CommitteeNote,
): PrintedCommitteeNote | undefined {
  if (isProposed) return printed.find(({ heading }) => IS_PROPOSED.test(heading));
  if (year !== undefined) return printed.find((note) => note.year === year);
  return printed.length === 1 ? printed[0] : undefined;
}
