/**
 * @fileoverview Tests for telling notes on adjusted amounts and on termination dates from the others,
 * by the topics and headings that OLRC prints.
 * @module tests/services/us-code/change-notes.test
 */

import { describe, expect, it } from 'vitest';
import { adjustedAmounts, terminationDates } from '@/services/us-code/change-notes.js';
import type { NoteInfo } from '@/services/us-code/types.js';

const noteOf = (topic: string | undefined, heading: string | undefined, number = 1): NoteInfo => ({
  characters: 10,
  id: number,
  number,
  ...(heading !== undefined && { heading }),
  ...(topic !== undefined && { topic }),
});

/** What each of the two says of a note alone. */
const told = (note: NoteInfo) => ({
  amounts: adjustedAmounts([note]).length === 1,
  end: terminationDates([note]).length === 1,
});

describe('a note on adjusted amounts', () => {
  it.each([
    'Adjustment of Dollar Amounts',
    'Adjustments for Inflation',
    'Adjustment of Registration Fee Rate',
    'Adjustment of Transaction Fee Rate',
    'Adjustment Based on Consumer Price Index',
  ])('is one headed %s', (heading) => {
    expect(told(noteOf('miscellaneous', heading))).toEqual({ amounts: true, end: false });
  });

  it.each([
    ['miscellaneous', 'Adjustment of Pay Rates'],
    ['miscellaneous', 'Adjustment of Status of Certain Haitian Nationals'],
    ['miscellaneous', 'Adjustment for Inflation of Right-Hand Drive Passenger Sedans'],
    ['miscellaneous', 'Adjustments for Surface Transportation Extension Act of 1997'],
    ['miscellaneous', 'Cost-of-Living Adjustments in Certain Federal Benefits'],
    // Its sections have a note on changes that the text does not show, which leads to it.
    ['miscellaneous', 'Inflation Adjusted Items for Certain Years'],
    ['prospectiveAmendment', 'Inflation Adjusted Items for Certain Years'],
    ['amendments', 'Adjustment of Dollar Amounts'],
    ['miscellaneous', undefined],
    [undefined, 'Adjustment of Dollar Amounts'],
    [undefined, undefined],
  ])('is not one with topic %s and heading %s', (topic, heading) => {
    expect(told(noteOf(topic, heading))).toEqual({ amounts: false, end: false });
  });
});

describe('a note on a termination date', () => {
  it.each([
    ['terminationDate', 'Termination Date'],
    ['terminationDate', 'Termination Date; Savings Provision'],
    ['terminationDate', 'Termination Date of Subsection (b)(3) of This Section'],
    [
      'terminationDate',
      'Termination Date for Exemption for Certain Small Issues Under Section 103(b)(6)',
    ],
    ['terminationDate', undefined],
    ['miscellaneous', 'Sunset Provision'],
    ['miscellaneous', 'Expiration of Subsection (d)'],
  ])('is one with topic %s and heading %s', (topic, heading) => {
    expect(told(noteOf(topic, heading))).toEqual({ amounts: false, end: true });
  });

  it.each([
    ['terminationDate', 'Termination Date of 2006 Amendment'],
    ['terminationDate', 'Effective and Termination Date of 1952 Amendment'],
    ['terminationDate', 'Termination Date of 2004 Amendments'],
    ['effectiveDateOfAmendment', 'Effective Date of 1998 Amendment; Sunset Provision'],
    ['effectiveDateOfAmendment', 'Effective and Termination Dates of 2009 Amendment'],
    ['miscellaneous', 'Effective and Termination Dates'],
    ['miscellaneous', 'Effective and Termination Dates of 2015 Revival'],
    ['miscellaneous', 'Termination Date'],
    ['miscellaneous', undefined],
    ['prospectiveAmendment', 'Termination of Section'],
    ['effectiveDate', 'Sunset Provision'],
  ])('is not one with topic %s and heading %s', (topic, heading) => {
    expect(told(noteOf(topic, heading))).toEqual({ amounts: false, end: false });
  });
});

it('keeps the notes of a unit in their order, and is empty without notes', () => {
  const notes = [
    noteOf('terminationDate', 'Termination Date of 2009 Amendment', 1),
    noteOf('miscellaneous', 'Sunset Provision', 2),
    noteOf('miscellaneous', 'Adjustments for Inflation', 3),
    noteOf('terminationDate', 'Termination Date', 4),
    noteOf('miscellaneous', 'Adjustment of Dollar Amounts', 5),
  ];
  expect(adjustedAmounts(notes)).toEqual([notes[2], notes[4]]);
  expect(terminationDates(notes)).toEqual([notes[1], notes[3]]);
  expect([adjustedAmounts([]), terminationDates([])]).toEqual([[], []]);
});
