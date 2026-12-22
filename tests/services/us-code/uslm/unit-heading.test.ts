/**
 * @fileoverview Tests for the printed number and heading of a unit.
 * @module tests/services/us-code/uslm/unit-heading.test
 */

import { describe, expect, it } from 'vitest';
import { readUnitName } from '@/services/us-code/uslm/unit-heading.js';
import {
  findUnit,
  fixtureUnit,
  readUnits,
  titleFile,
  WRITTEN_SECTION,
} from '../../../helpers/uslm.js';

describe('readUnitName', () => {
  it.each([
    [
      'usc42-range-placeholder.xml',
      '/us/usc/t42/s1395w–4',
      {
        heading: 'Payment for physicians\u{2019} services',
        label: '\u{a7} 1395w\u{2013}4',
        num: '1395w\u{2013}4',
      },
    ],
    [
      'usc42-range-placeholder.xml',
      '/us/usc/t42/s1...1j',
      {
        heading: 'Repealed. July 1, 1944, ch. 373, title XIII, \u{a7} 1313, 58 Stat. 714',
        label: '\u{a7}\u{a7} 1 to 1j',
        num: '1 to 1j',
      },
    ],
    [
      'usc02-list-placeholder.xml',
      '/us/usc/t2/s3 /us/usc/t2/s4',
      { heading: 'Omitted', label: '\u{a7}\u{a7} 3, 4', num: '3, 4' },
    ],
    [
      'usc01-title-notes.xml',
      '/us/usc/t1',
      { heading: 'GENERAL PROVISIONS', label: 'Title 1', num: '1' },
    ],
    [
      'usc28a-rules-and-forms.xml',
      '/us/usc/t28a/courtRules/Evid/rule702',
      { heading: 'Testimony by Expert Witnesses', label: 'Rule 702', num: '702' },
    ],
    [
      'usc05a-acts-without-identifiers.xml',
      '/us/usc/t5a/reorgPlan/1949/1',
      { heading: 'REORGANIZATION PLAN NO. 1 OF 1949' },
    ],
  ])(
    'gives the words OLRC prints, without the mark that ends a number: %s %s',
    (file, identifier, name) => {
      expect(readUnitName(fixtureUnit(file, identifier))).toEqual(name);
    },
  );

  it.each([
    [
      'usc10-placeholders.xml',
      '/us/usc/t10/s929a',
      { heading: 'Art. 129a. Omitted', label: '\u{a7} 929a', num: '929a' },
    ],
    [
      'usc10-placeholders.xml',
      '/us/usc/t10/s114a',
      { heading: 'Renumbered \u{a7} 221', label: '\u{a7} 114a', num: '114a' },
    ],
    [
      'usc26-bare-citations.xml',
      '/us/usc/t26/stD/ch38',
      { heading: 'REPEALED', label: 'CHAPTER 38', num: '38' },
    ],
    [
      // The bracket closes in the middle of this one.
      'usc28a-rules-and-forms.xml',
      '/us/usc/t28a/courtRules/App/rule5.1',
      {
        heading:
          'Appeal by Leave under 28 U.S.C. \u{a7} 636(c)(5) (Abrogated Apr. 24, 1998, eff. Dec. 1, 1998)',
        label: 'Rule 5.1',
        num: '5.1',
      },
    ],
  ])(
    'drops the bracket that opens before the number of a placeholder: %s %s',
    (file, identifier, name) => {
      expect(readUnitName(fixtureUnit(file, identifier))).toEqual(name);
    },
  );

  it('keeps a bracket that opens and closes in the heading', () => {
    const { units } = readUnits(
      titleFile({
        content: `<section identifier="${WRITTEN_SECTION}"><num value="1">[§ 1.</num><heading> Officers [and men] on duty. Repealed] [1950]</heading></section>`,
      }),
    );
    expect(readUnitName(findUnit(units, WRITTEN_SECTION)).heading).toBe(
      'Officers [and men] on duty. Repealed [1950]',
    );
  });

  it('drops the period that opens the heading of a form', () => {
    expect(
      readUnitName(fixtureUnit('usc28a-rules-and-forms.xml', '/us/usc/t28a/courtRules/App/6')),
    ).toEqual({
      heading: 'Certificate of Compliance With Type-Volume Limit',
      label: 'Form 6',
      num: '6',
    });
    expect(
      readUnitName(
        fixtureUnit(
          'usc28a-rules-and-forms.xml',
          '/us/usc/t28a/courtRules/App/Form /us/usc/t28a/courtRules/App/1',
        ),
      ),
    ).toEqual({ heading: 'Superseded by Forms 1A and 1B', label: 'Form 1', num: 'Form 1' });
  });

  it.each([
    ['usc05a-acts-without-identifiers.xml', '/us/usc/t5a', 'Title 5\u{2014}APPENDIX'],
    ['usc18a-acts-and-rules.xml', '/us/usc/t18a', 'Title 18\u{2014}APPENDIX'],
  ])(
    'names an appendix by its number, not by the first act in it: %s',
    (file, identifier, name) => {
      expect(readUnitName(fixtureUnit(file, identifier))).toMatchObject({
        heading: name,
        label: name,
      });
    },
  );

  it.each([
    ['number', 'usc28-repeated-section.xml', '/us/usc/t28/s1932', '\u{a7} 1932'],
    ['heading', 'usc54-heading-footnote.xml', '/us/usc/t54/s308401', '\u{a7} 308401'],
  ])('leaves out a footnote on the %s', (_, file, identifier, label) => {
    const name = readUnitName(fixtureUnit(file, identifier));
    expect(name.label).toBe(label);
    expect(['Judicial Panel on Multidistrict Litigation', 'Definition of network']).toContain(
      name.heading,
    );
  });
});
