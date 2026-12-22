/**
 * @fileoverview Tests for the names of laws: the words that give one, and the law it belongs to.
 * @module tests/services/us-code/uslm/law-names.test
 */

import { describe, expect, it } from 'vitest';
import { readLawNames } from '@/services/us-code/uslm/law-names.js';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import { fixtureUnit, renderUnit } from '../../../helpers/uslm.js';

const inNote = (text: string, givesShortTitle = true) =>
  readLawNames(text, { givesShortTitle, source: 'note' });
const inSection = (text: string, givesShortTitle = true) =>
  readLawNames(text, { givesShortTitle, source: 'section' });
const namesOf = (names: readonly { readonly name: string }[]) => names.map(({ name }) => name);

describe('names in the published notes', () => {
  it('come with the law that opens the paragraph', () => {
    const notes = [...renderNotes(fixtureUnit('usc01-title-notes.xml', '/us/usc/t1/s1').notes)];
    expect(
      notes
        .filter(({ topic }) => topic === 'shortTitleOfAmendment')
        .flatMap(({ text }) => inNote(text)),
    ).toEqual([
      { name: 'Respect for Marriage Act', law: '117-228' },
      { name: '21st Century Language Act of 2012', law: '112-231' },
      { name: 'Born-Alive Infants Protection Act of 2002', law: '107-207' },
      { name: 'Defense of Marriage Act', law: '104-199' },
    ]);
  });
});

describe('names in the published sections', () => {
  it.each([
    [
      'in quotation marks, with the period of the sentence inside them',
      'usc15-names-in-text.xml',
      '/us/usc/t15/s78a',
      'Securities Exchange Act of 1934',
    ],
    [
      'without quotation marks',
      'usc21-unquoted-name.xml',
      '/us/usc/t21/s301',
      'Federal Food, Drug, and Cosmetic Act',
    ],
    [
      'in an appendix',
      'usc18a-acts-and-rules.xml',
      '/us/usc/t18a/pl/91/538/s1',
      'Interstate Agreement on Detainers Act',
    ],
  ])('are read %s, and name no law of their own', (_, file, identifier, name) => {
    expect(inSection(renderUnit(fixtureUnit(file, identifier)).text)).toEqual([{ name }]);
  });
});

describe('the words before a name', () => {
  it.each([
    'This Act may be cited as the “Clean Air Act”.',
    'This Act shall be known as the “Clean Air Act”.',
    'This Act may be known and cited as the “Clean Air Act”.',
    'This Act is referred to as the “Clean Air Act”.',
    'This subchapter may be cited as “Clean Air Act”.',
  ])('in a note on a short title: %s', (text) => {
    expect(inNote(text)).toEqual([{ name: 'Clean Air Act' }]);
  });

  it('count in any other note or section only when they say cited', () => {
    const known = 'There is a program to be known as the “African American Civil Rights Network”.';
    const cited = 'This chapter may be cited as the “Fair Labor Standards Act”.';
    expect(inNote(known, false)).toEqual([]);
    expect(inSection(known, false)).toEqual([]);
    expect(inSection(known, true)).toEqual([{ name: 'African American Civil Rights Network' }]);
    expect(inNote(cited, false)).toEqual([{ name: 'Fair Labor Standards Act' }]);
    expect(inSection(cited, false)).toEqual([{ name: 'Fair Labor Standards Act' }]);
  });

  it('do not make a name of what is only described', () => {
    expect(
      inNote('The Secretary cited as authority a rule known as the Mailbox Rule in 1950.'),
    ).toEqual([]);
  });
});

describe('a popular name without quotation marks', () => {
  it.each([
    [
      'This chapter is popularly known as the Federal Tort Claims Act.',
      ['Federal Tort Claims Act'],
    ],
    [
      'Act Mar. 1, 1911, ch. 186, 36 Stat. 961, is popularly known as the Weeks Law.',
      ['Weeks Law'],
    ],
    [
      'Pub. L. 87–331 is commonly known as the Sports Broadcasting Act of 1961.',
      ['Sports Broadcasting Act of 1961'],
    ],
    [
      'Act June 19, 1936, is popularly known as the Robinson-Patman Act, as the Robinson-Patman Antidiscrimination Act, and also as the Robinson-Patman Price Discrimination Act.',
      [
        'Robinson-Patman Act',
        'Robinson-Patman Antidiscrimination Act',
        'Robinson-Patman Price Discrimination Act',
      ],
    ],
    ['This section is popularly known as the swampbuster provisions.', []],
  ])('is read in a note on a short title: %s', (text, names) => {
    expect(namesOf(inNote(text))).toEqual(names);
  });

  it('is left alone in any other note, which only mentions the law', () => {
    expect(
      inNote('Section 25A of act Dec. 24, 1919, popularly known as the Edge Act.', false),
    ).toEqual([]);
  });
});

describe('several names', () => {
  it('in one sentence are all read', () => {
    expect(
      namesOf(
        inNote(
          'This title may be cited as the “Public Health Service Act Amendments of 1974” or the “Health Act”, and as the “PHSA”.',
        ),
      ),
    ).toEqual(['Public Health Service Act Amendments of 1974', 'Health Act', 'PHSA']);
  });

  it('in several sentences keep their order, each once', () => {
    expect(
      namesOf(
        inNote(
          'This title may be cited as the “B Act”. This part may be cited as the “A Act”. Such part may be cited as the “B Act”.',
        ),
      ),
    ).toEqual(['B Act', 'A Act']);
  });

  it('do not run on into quoted words that are not a name', () => {
    expect(
      namesOf(
        inNote('This Act may be cited as the “A Act”. The term “Secretary” and “State” mean both.'),
      ),
    ).toEqual(['A Act']);
  });
});

describe('the end of a name', () => {
  it.each([
    [
      'a single quotation mark that is an apostrophe does not close it',
      'may be cited as the \u{2018}Veterans\u{2019} Benefits Act of 1957\u{2019}.',
      'Veterans\u{2019} Benefits Act of 1957',
    ],
    [
      'a single quotation mark before a letter does not close it',
      'may be cited as the \u{2018}Children\u{2019}s Health Act of 2000\u{2019}.',
      'Children\u{2019}s Health Act of 2000',
    ],
    ['straight quotation marks close it', 'may be cited as the "Clean Air Act".', 'Clean Air Act'],
    [
      'an unquoted name takes its year',
      'may be cited as the Small Reclamation Projects Act of 1956.',
      'Small Reclamation Projects Act of 1956',
    ],
    [
      'an unquoted name ends at the word that closes a name',
      'may be cited as the National Institute of Standards and Technology Act and applies.',
      'National Institute of Standards and Technology Act',
    ],
    [
      'an unquoted name takes the subject after that word',
      'may be cited as the Federal Rules of Civil Procedure.',
      'Federal Rules of Civil Procedure',
    ],
    [
      'an unquoted name takes a subject of several parts',
      'may be cited as the Organic Act of the Virgin Islands of the United States.',
      'Organic Act of the Virgin Islands of the United States',
    ],
  ])('%s', (_, sentence, name) => {
    expect(namesOf(inNote(`This Act ${sentence}`))).toEqual([name]);
  });

  it('is not looked for past the end of a paragraph', () => {
    expect(inNote('This Act may be cited as the “Clean\nAir Act”.')).toEqual([]);
  });
});

describe('the law of a name', () => {
  it.each([
    ['Pub. L. 88\u{2013}352, \u{a7} 1, July 2, 1964, 78 Stat. 241, provided that: ', '88-352'],
    [
      'Act July 14, 1955, ch. 360, title I, \u{a7} 317, as added, provided that: ',
      '1955-07-14/360',
    ],
    ['Section 800 of Pub. L. 90\u{2013}284, title VIII, provided that: ', '90-284'],
    ['Section 1 of act Sept. 2, 1937, ch. 899, provided that: ', '1937-09-02/899'],
    ['June 6, 1934, ch. 404, title I, \u{a7} 1, provided: ', '1934-06-06/404'],
  ])('is the one its paragraph opens with: %s', (opening, law) => {
    expect(inNote(`${opening}“This Act may be cited as the \u{2018}A Act\u{2019}.”`)).toEqual([
      { name: 'A Act', law },
    ]);
  });

  it('is the one of the nearest paragraph above when its own opens with none', () => {
    expect(
      inNote(
        `Pub. L. 100\u{2013}1, \u{a7} 1, provided that: “This Act may be cited as the \u{2018}First Act\u{2019}.”
Pub. L. 101\u{2013}2, \u{a7} 1, provided that:
“(a) This Act may be cited as the \u{2018}Second Act\u{2019}.
“(b) Title II may be cited as the \u{2018}Third Act\u{2019}.”`,
      ),
    ).toEqual([
      { name: 'First Act', law: '100-1' },
      { name: 'Second Act', law: '101-2' },
      { name: 'Third Act', law: '101-2' },
    ]);
  });

  it('is absent when no paragraph up to the name opens with one', () => {
    expect(
      inNote(
        `This Act may be cited as the “A Act”, see Pub. L. 100\u{2013}1.
Pub. L. 101\u{2013}2 amended it.`,
      ),
    ).toEqual([{ name: 'A Act' }]);
  });
});
