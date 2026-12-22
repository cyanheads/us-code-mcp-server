/**
 * @fileoverview Tests for the notes under a unit: which there are, how they are grouped, and the
 * lines of the acts they quote.
 * @module tests/services/us-code/uslm/notes.test
 */

import { describe, expect, it } from 'vitest';
import { type RenderedNote, renderNotes } from '@/services/us-code/uslm/notes.js';
import { findUnit, fixtureUnit, readFixture, readUnits, titleFile } from '../../../helpers/uslm.js';

const notesOf = (file: string, identifier: string): RenderedNote[] => [
  ...renderNotes(fixtureUnit(file, identifier).notes),
];

/** Notes of a title written in a test. */
function writtenNotes(content: string): RenderedNote[] {
  return [...renderNotes(findUnit(readUnits(titleFile({ content })).units, '/us/usc/t10').notes)];
}

const summary = ({ group, heading, number, topic }: RenderedNote) => [
  number,
  topic,
  group,
  heading,
];

describe('the list of notes', () => {
  it('is numbered in the order printed, under the cross headings that divide it', () => {
    expect(notesOf('usc50-transfer.xml', '/us/usc/t50/s858').map(summary)).toEqual([
      [1, 'referencesInText', 'editorialNotes', 'References in Text'],
      [2, 'codification', 'editorialNotes', 'Codification'],
      [3, 'effectiveDate', 'statutoryNotes', 'Effective Date'],
    ]);
  });

  it('holds the notes of a title that stand outside its notes block, without a group', () => {
    expect(notesOf('usc01-title-notes.xml', '/us/usc/t1').map(summary)).toEqual([
      [1, 'enacting', undefined, undefined],
      [2, 'codification', 'statutoryNotes', 'Positive Law; Citation'],
      [3, 'miscellaneous', 'statutoryNotes', 'Writs of Error'],
    ]);
  });

  it.each([
    ['usc01-title-notes.xml', '119-162not155'],
    // This one has an en dash, and stands in front of a longer note.
    ['usc50a-eliminated.xml', '115\u{2013}442'],
  ])('leaves out the note that repeats the release point: %s', (file, releasePoint) => {
    const xml = readFixture(file);
    expect(new RegExp(`<p>Current\\sthrough\\s${releasePoint}</p>`, 'u').test(xml)).toBe(true);
    const notes = [...renderNotes(readUnits(xml).units.at(-1)?.notes ?? [])];
    expect(notes.length).toBeGreaterThan(0);
    expect(notes[0]?.number).toBe(1);
    expect(notes.filter(({ text }) => text.includes('Current through'))).toEqual([]);
  });

  it('keeps a note that has only a heading, and drops one that has nothing', () => {
    expect(
      writtenNotes(
        '<notes><note role="crossHeading" topic="execDoc"><heading>Executive Documents</heading></note><note topic="miscellaneous"><heading>Transfer of Functions</heading></note><note topic="miscellaneous"><p/></note><note><p>Last.</p></note></notes>',
      ),
    ).toMatchObject([
      { number: 1, group: 'execDoc', heading: 'Transfer of Functions', text: '' },
      { number: 2, group: 'execDoc', text: 'Last.' },
    ]);
  });
});

describe('the text of a note', () => {
  it('is one line for each paragraph', () => {
    const [amendments] = notesOf('usc01-title-notes.xml', '/us/usc/t1/s1');
    expect(amendments?.text).toBe(
      `2012\u{2014}Pub. L. 112\u{2013}231, in fifth clause after opening clause, struck out “and \u{2018}lunatic\u{2019} ” before “shall include every” and “lunatic,” before “insane person,”.
1951\u{2014}Act Oct. 31, 1951, substituted, in fourth clause after opening clause, “used” for “use”.
1948\u{2014}Act June 25, 1948, included “tense”, “whoever”, “signature”, “subscription”, “writing” and a broader definition of “person”.`,
    );
  });

  it('keeps quoted words in their sentence', () => {
    const severability = notesOf('usc01-title-notes.xml', '/us/usc/t1/s7')[1];
    expect(severability?.heading).toBe('Severability');
    expect(severability?.text).toMatch(
      /^Pub\. L\. 117–228, § 8, Dec\. 13, 2022, 136 Stat\. 2307, provided that: “If any provision of this Act \[see Short Title of 2022 Amendment note set out under section 1 of this title\], .*thereby\.”$/,
    );
  });

  it('lays quoted subdivisions out as subdivisions', () => {
    const [purposes] = notesOf('usc54-heading-footnote.xml', '/us/usc/t54/s308401');
    expect(purposes?.text).toBe(
      `Pub. L. 115\u{2013}104, \u{a7} 2, Jan. 8, 2018, 131 Stat. 2260, provided that: “The purposes of this Act [enacting this chapter] are\u{2014}
“(1) to recognize\u{2014}
  “(A) the importance of the African American civil rights movement; and
  “(B) the sacrifices made by the people who fought against discrimination and segregation; and
“(2) to authorize the National Park Service to coordinate and facilitate Federal and non-Federal activities to commemorate, honor, and interpret\u{2014}
  “(A) the history of the African American civil rights movement;
  “(B) the significance of the civil rights movement as a crucial element in the evolution of the Civil Rights Act of 1964 (42 U.S.C. 2000a et seq.); and
  “(C) the relevance of the African American civil rights movement in fostering the spirit of social justice and national reconciliation.”`,
    );
  });

  it('lays the sections of a quoted act out as subdivisions, too', () => {
    const [postponement] = notesOf('usc21-unquoted-name.xml', '/us/usc/t21/s301');
    const starts = postponement?.text.split('\n').map((line) => line.slice(0, 16));
    expect(starts).toEqual([
      'Act June 23, 193',
      '“[Sec. 1]',
      '  (a) The effect',
      '  “(b) The Secre',
      '“Sec. 2.',
      '  (a) The provis',
      '  “(b) The provi',
      '  “(c) Notwithst',
      '    “(1) to the ',
      '    “(2) to the ',
    ]);
  });

  it('puts the heading of a quoted subsection on the line of its label', () => {
    const conscience = notesOf('usc01-title-notes.xml', '/us/usc/t1/s7')[2];
    const lines = conscience?.text.split('\n') ?? [];
    expect(lines).toHaveLength(5);
    expect(lines[1]).toBe('“(a) In General.\u{2014}');
    expect(lines[2]).toMatch(/^ {2}Nothing in this Act \[see Short Title of 2022 Amendment note/);
    expect(lines[3]).toBe('“(b) Goods or Services.\u{2014}');
  });

  it('ends an order with the name of its signer', () => {
    const [order] = notesOf('usc03-signature.xml', '/us/usc/t3/s106');
    expect(order?.group).toBe('execDoc');
    expect(order?.heading).toBe(
      'Ex. Ord. No. 11456. Special Assistant to the President for Liaison With Former Presidents',
    );
    expect(order?.text.split('\n').at(-1)).toBe('Richard Nixon.');
  });

  it('has no outline, though the acts it quotes have subdivisions', () => {
    for (const note of notesOf('usc54-heading-footnote.xml', '/us/usc/t54/s308401')) {
      expect(note.outline).toEqual([]);
    }
  });

  it('lists a footnote on its heading without a call', () => {
    const [note] = writtenNotes(
      '<note topic="miscellaneous"><heading>Findings<ref class="footnoteRef" idref="f1">1</ref><note type="footnote" id="f1"><num>1</num> So in original.</note></heading><p>Text.</p></note>',
    );
    expect(note).toMatchObject({
      heading: 'Findings',
      text: 'Text.',
      footnotes: [{ marker: '1', text: 'So in original.' }],
    });
  });
});
