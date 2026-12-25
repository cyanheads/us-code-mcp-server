/**
 * @fileoverview Tells the notes in which OLRC records adjusted amounts, or an end, from the others of
 * a unit. Neither a topic nor a heading says whether the text is out of date: some of these amounts
 * equal those of the text, and some of these ends were repealed or concern a former provision.
 * @module services/us-code/change-notes
 */

import type { NoteInfo } from './types.js';

/** Topic of notes on an end, of the provision or of an amendment to it. */
export const TERMINATION_TOPIC = 'terminationDate';

/** Topic of notes that OLRC gives no topic of their own, told apart by their headings. */
const OTHER_TOPIC = 'miscellaneous';

/** Every heading that OLRC prints over adjusted amounts under the topic for other notes. */
const AMOUNT_HEADINGS: ReadonlySet<string> = new Set([
  'Adjustment Based on Consumer Price Index',
  'Adjustment of Dollar Amounts',
  'Adjustment of Registration Fee Rate',
  'Adjustment of Transaction Fee Rate',
  'Adjustments for Inflation',
]);

/** Headings over an end of the provision itself under the same topic. */
const END_HEADINGS: ReadonlySet<string> = new Set([
  'Expiration of Subsection (d)',
  'Sunset Provision',
]);

/** Heading about the end of an amendment: `Termination Date of 2006 Amendment`. */
const AMENDMENT_BY_YEAR = /of \d{4} Amendment/;

const isHeaded = ({ heading, topic }: NoteInfo, headings: ReadonlySet<string>): boolean =>
  topic === OTHER_TOPIC && heading !== undefined && headings.has(heading);

/** Notes that record amounts adjusted without a change of the text. */
export function adjustedAmounts(notes: readonly NoteInfo[]): NoteInfo[] {
  return notes.filter((note) => isHeaded(note, AMOUNT_HEADINGS));
}

/** Notes that speak of an end, but for those about an amendment. */
export function terminationDates(notes: readonly NoteInfo[]): NoteInfo[] {
  return notes.filter(
    (note) =>
      isHeaded(note, END_HEADINGS) ||
      (note.topic === TERMINATION_TOPIC && !AMENDMENT_BY_YEAR.test(note.heading ?? '')),
  );
}
