/**
 * @fileoverview Tests for the notes of the advisory committees: how a citation points to one, and
 * which notes of a rule carry it. The headings are OLRC's.
 * @module tests/services/us-code/citation/committee-note.test
 */

import { describe, expect, it } from 'vitest';
import {
  citeCommitteeNote,
  findCommitteeNote,
  printedCommitteeNotes,
} from '@/services/us-code/citation/committee-note.js';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { countWork } from '../../../helpers/work-meter.js';

/** What a citation of Evidence Rule 702 says of a note. */
function noteOf(words: string) {
  const { input: _, setAside, ...reading } = parseCitation(`Fed. R. Evid. 702${words}`);
  return reading.kind === 'rule' && reading.rule === '702' ? setAside.committeeNote : reading.kind;
}

describe('the words for a committee note', () => {
  it.each([
    " advisory committee's note to 2000 amendment",
    ' advisory committee’s note to 2000 amendment',
    " advisory committees' notes to the 2000 amendments",
    ", advisory committee's note to 2000 amend.",
    " advisory committee's note (2000)",
    " advisory committee's note (2000 amendment)",
    " (advisory committee's note to 2000 amendment)",
    " (advisory committee's note (2000))",
    " advisory committee's note, 2000",
    ' Advisory Committee Notes, 2000 Amendment',
    ' adv. comm. n. (2000)',
    ' adv. comm. nn. (2000)',
    ' committee note to 2000 amendment',
    ' Committee Notes on Rules—2000 Amendment',
    ' Notes of Advisory Committee on Rules—2000',
    ' Notes of Advisory Committee on Rules—2000 Supplementary Note Regarding Rules 43 and 44',
    ' Notes on Advisory Committee on Rules—2000',
    ' - Advisory Committee Notes 2000',
  ])('are read with their year: %s', (words) => {
    expect(noteOf(words)).toEqual({ isProposed: false, year: '2000' });
  });

  it.each([
    [" advisory committee's note", { isProposed: false }],
    [' advisory committee notes', { isProposed: false }],
    [" the advisory committee's note", { isProposed: false }],
    [" advisory committee's note to proposed rules", { isProposed: true }],
    [" advisory committee's note to 1972 proposed rules", { isProposed: true, year: '1972' }],
    [' Notes of the Advisory Committee on Proposed Rules', { isProposed: true }],
  ])('can do without one, or mean the proposed rules: %s', (words, expected) => {
    expect(noteOf(words)).toEqual(expected);
  });

  it.each([
    ' conference committee notes',
    ' Notes of Committee on the Judiciary',
    " advisory committee's note to amendment",
    " advisory committee's note to 2000 amendment and more",
    ' 2000 advisory committee note',
  ])('are not found in %s', (words) => {
    expect(noteOf(words)).toBe('unparsed');
  });

  it('leave a rule whose number looks like a year', () => {
    expect(parseCitation("Fed. R. Bankr. P. 2001 advisory committee's note (1983)")).toMatchObject({
      kind: 'rule',
      rule: '2001',
      setAside: { committeeNote: { year: '1983' } },
    });
  });

  it('stand beside an edition, in either order', () => {
    const expected = { edition: '(West 2018)', committeeNote: { year: '2000' } };
    for (const words of [
      " (West 2018) advisory committee's note to 2000 amendment",
      " advisory committee's note to 2000 amendment (West 2018)",
    ]) {
      expect(parseCitation(`Fed. R. Evid. 702${words}`)).toMatchObject({
        kind: 'rule',
        setAside: expected,
      });
    }
  });

  it.each([
    ["42 U.S.C. § 1983 advisory committee's note", 'leftover'],
    ["advisory committee's note to Fed. R. Civ. P. 26", 'unknown_form'],
    ["Rule 26 advisory committee's note", 'no_rule_set'],
    ["UCMJ art. 120 advisory committee's note", 'leftover'],
  ])('need a rule in front of them: %s', (input, reason) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'unparsed', reason });
  });

  it.each([
    { isProposed: false },
    { isProposed: false, year: '1937' },
    { isProposed: true },
    { isProposed: true, year: '1972' },
  ])('are read back from what is written for a later call: %j', (note) => {
    expect(noteOf(` ${citeCommitteeNote(note)}`)).toEqual(note);
  });

  it.each([
    ['spaces', ' '],
    ['openings', ' ('],
    ['the words again', " advisory committee's note"],
    ['years', ' (2000)'],
    ['line breaks', '\n'],
  ])('take work in proportion to a run of %s in front of them', (_what, repeated) => {
    const work = (length: number) => {
      const run = repeated.repeat(Math.ceil(length / repeated.length));
      return countWork(() => parseCitation(`Fed. R. Evid. 702${run} advisory committee's note`));
    };
    const [short, long] = [work(5000), work(40_000)];
    expect(long).toBeLessThanOrEqual(short * 8 * 1.5);
  });
});

describe('the committee notes of a rule', () => {
  const list = (...headings: readonly (string | [heading: string | undefined, topic: string])[]) =>
    headings.map((each, index) => {
      const [heading, topic] = typeof each === 'string' ? [each, 'miscellaneous'] : each;
      return { id: index, number: index + 1, topic, ...(heading !== undefined && { heading }) };
    });

  it('go on in the notes behind them that have headings of their own', () => {
    // Civil Rule 5 and Bankruptcy Rule 7004, in one list.
    const printed = printedCommitteeNotes(
      list(
        'Notes of Advisory Committee on Rules—1937',
        'Committee Notes On Rules—2001 Amendment',
        'Rule 6(e)',
        'Process',
        'Committee Notes on Rules—2006 Amendment',
      ),
    );
    expect(printed.map(({ numbers, year }) => [year, ...numbers])).toEqual([
      ['1937', 1],
      ['2001', 2, 3, 4],
      ['2006', 5],
    ]);
  });

  it.each([
    'Amendment by Public Law',
    'Notes of Committee on the Judiciary, House Report No. 93–650',
    'Notes of Conference Committee, House Report No. 93–1597',
    'Conference Committee Notes, House Report No. 94–414; 1975 Amendment',
    'Congressional Modification of Proposed 1975 Amendment',
    'Dissenting Statement of Justice O’Connor to 1993 Amendment',
    'Effective Date of Rule',
    'Legislative Statement—1983 Amendment',
    'Prior Rule',
    'Supersedure',
  ])('end where another source begins: %s', (heading) => {
    const printed = printedCommitteeNotes(
      list('Committee Notes on Rules—2002 Amendment', heading, 'Application of Rule 35(b)'),
    );
    expect(printed.map(({ numbers }) => numbers)).toEqual([[1]]);
  });

  it('end at a note with a topic of its own', () => {
    const printed = printedCommitteeNotes(
      list(
        'Committee Notes on Rules—2002 Amendment',
        ['References in Text', 'referencesInText'],
        'Style',
      ),
    );
    expect(printed.map(({ numbers }) => numbers)).toEqual([[1]]);
  });

  it('do not begin with what stands before the first', () => {
    const printed = printedCommitteeNotes(
      list([undefined, 'miscellaneous'], '(Caption)', 'Notes of Advisory Committee on Rules—1937'),
    );
    expect(printed.map(({ numbers }) => numbers)).toEqual([[3]]);
  });

  it('are picked by year, or as the one on the proposed rules', () => {
    const printed = printedCommitteeNotes(
      list(
        'Notes of Advisory Committee on Proposed Rules',
        'Committee Notes on Rules—2011 Amendment',
      ),
    );
    const pick = (year: string | undefined, isProposed = false) =>
      findCommitteeNote(printed, { isProposed, ...(year !== undefined && { year }) })?.numbers[0];
    expect(pick('2011')).toBe(2);
    expect(pick('1972', true)).toBe(1);
    // OLRC prints no year on the note of 1972.
    expect(pick('1972')).toBeUndefined();
    expect(pick(undefined)).toBeUndefined();
    expect(findCommitteeNote(printed.slice(0, 1), { isProposed: false })?.numbers).toEqual([1]);
  });
});
