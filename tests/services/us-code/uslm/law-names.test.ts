/**
 * @fileoverview Tests for the names of laws: the words that give one, and the law it belongs to.
 * @module tests/services/us-code/uslm/law-names.test
 */

import { describe, expect, it } from 'vitest';
import { type CreditLaw, readLawNames } from '@/services/us-code/uslm/law-names.js';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import { fixtureUnit, renderUnit } from '../../../helpers/uslm.js';
import { countWork } from '../../../helpers/work-meter.js';

const inNote = (text: string, givesShortTitle = true, ...credit: CreditLaw[]) =>
  readLawNames(text, { credit, givesShortTitle, source: 'note' });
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
    [
      'Act June 30, 1948, ch. 758, title V, § 519, provided that: “This title may be cited as the ‘Federal Water Pollution Control Act’ (commonly referred to as the Clean Water Act).”',
      ['Federal Water Pollution Control Act', 'Clean Water Act'],
    ],
    // Of a law that the paragraph does not open with, so the name would get the wrong one.
    ['The 1917 act was also known as the Vocational Education Act of 1917.', []],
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

describe('the law of a name whose paragraph gives an act by its date alone', () => {
  const NATIONAL_HEART = `Act June 24, 1948, ch. 621, § 1, 62 Stat. 598, provided that: “This Act [enacting part C of subchapter III of this chapter] may be cited as the ‘National Dental Research Act’.”
Act June 16, 1948, § 1, 62 Stat. 464, provided that: “This Act [enacting sections 287 to 287c of this title] may be cited as the ‘National Heart Act’.”`;

  it.each<[name: string, law: string, text: string, ...credit: CreditLaw[]]>([
    [
      'Taylor Grazing Act',
      '1934-06-28/865',
      'Act June 28, 1934, which enacted this subchapter, is popularly known as the “Taylor Grazing Act”.',
      { law: '1934-06-28/865', date: '1934-06-28' },
      { law: '1936-06-26/842', date: '1936-06-26' },
    ],
    [
      'Defense Base Act',
      '1941-08-16/357',
      'Section 5 of act Aug. 16, 1941, as added by Pub. L. 85–608, title II, § 202, Aug. 8, 1958, 72 Stat. 538, provided that: “This Act [enacting this chapter] may be cited as the ‘Defense Base Act’.”',
      { law: '1941-08-16/357', date: '1941-08-16' },
      { law: '1942-12-02/668', date: '1942-12-02' },
    ],
    [
      'Federal National Mortgage Association Charter Act',
      '1934-06-27/847',
      `Act Aug. 2, 1954, ch. 649, § 1, 68 Stat. 590, provided that: “This Act shall take effect at once.”
Act June 27, 1934, title III, § 312, as added Aug. 2, 1954, ch. 649, § 201, 68 Stat. 622, provided that: “This title III [enacting sections 1722 to 1723c of this title and amending sections 1716 to 1721 of this title] may be referred to as the ‘Federal National Mortgage Association Charter Act’.”`,
      { law: '1934-06-27/847', date: '1934-06-27' },
    ],
  ])('is the one of the credit with that date: %s', (name, law, text, ...credit) => {
    expect(inNote(text, true, ...credit)).toEqual([{ name, law }]);
  });

  it('can be a later one of the credit', () => {
    expect(
      inNote(
        NATIONAL_HEART,
        true,
        { law: '1944-07-01/373', date: '1944-07-01' },
        { law: '1948-06-16/481', date: '1948-06-16' },
        { law: '1948-06-24/621', date: '1948-06-24' },
      ),
    ).toEqual([
      { name: 'National Dental Research Act', law: '1948-06-24/621' },
      { name: 'National Heart Act', law: '1948-06-16/481' },
    ]);
  });

  it('is the one of the paragraph above when that has the date', () => {
    const text = `Act May 8, 1914, ch. 79, provided that: “This Act may be cited as the ‘Smith-Lever Act’.”
Act May 8, 1914, as amended, is also popularly known as the “Agricultural Extension Work Act”.`;
    expect(inNote(text).map(({ law }) => law)).toEqual(['1914-05-08/79', '1914-05-08/79']);
  });

  it.each<[why: string, ...credit: CreditLaw[]]>([
    ['the credit has no law of that date', { law: '1944-07-01/373', date: '1944-07-01' }],
    [
      'the credit has two',
      { law: '1948-06-16/481', date: '1948-06-16' },
      { law: '1948-06-16/482', date: '1948-06-16' },
    ],
    ['there is no credit'],
  ])('is absent, and not the one above, when %s', (_, ...credit) => {
    expect(inNote(NATIONAL_HEART, true, ...credit)[1]).toEqual({ name: 'National Heart Act' });
  });
});

describe('the law of a name that another law gave', () => {
  /** A paragraph as OLRC prints it, with the first law of the source credit above the note. */
  it.each<[name: string, law: string, enactedBy: CreditLaw, text: string]>([
    [
      'Agricultural Adjustment Act',
      '1933-05-12/25',
      { law: '1933-05-12/25', date: '1933-05-12' },
      'Act June 16, 1933, ch. 90, title I, § 8(a), 48 Stat. 199, provided in part that title I of act May 12, 1933, which is classified to this chapter, may for all purposes be referred to as the “Agricultural Adjustment Act.”',
    ],
    [
      'Sherman Act',
      '1890-07-02/647',
      { law: '1890-07-02/647', date: '1890-07-02' },
      'Pub. L. 94–435, title III, § 305(a), Sept. 30, 1976, 90 Stat. 1397, added immediately following the enacting clause of act July 2, 1890, the following: “That this Act [this section and sections 2 to 7 of this title] may be cited as the ‘Sherman Act’.”',
    ],
    [
      'Fish and Wildlife Coordination Act',
      '1934-03-10/55',
      { law: '1934-03-10/55', date: '1934-03-10' },
      'Pub. L. 85–624, § 1, Aug. 12, 1958, 72 Stat. 563, provided: “That the Act of March 10, 1934, as amended [sections 661 to 666c–1 of this title], and as further amended by this Act may be cited as the ‘Fish and Wildlife Coordination Act’.”',
    ],
    [
      'National Wildlife Refuge System Administration Act of 1966',
      '89-669',
      { law: '89-669', date: '1966-10-15' },
      'Pub. L. 91–135, § 12(f), Dec. 5, 1969, 83 Stat. 283, provided that: “The provisions of sections 4 and 5 of the Act of October 15, 1966 (80 Stat. 929; 16 U.S.C. 668dd–668ee), as amended, shall hereinafter be cited as the ‘National Wildlife Refuge System Administration Act of 1966’.”',
    ],
    [
      'Patsy Takemoto Mink Equal Opportunity in Education Act',
      '92-318',
      { law: '92-318', date: '1972-06-23' },
      'Pub. L. 107–255, Oct. 29, 2002, 116 Stat. 1734, provided “That title IX of the Education Amendments of 1972 (20 U.S.C. 1681 et seq.; Public Law 92–318) [title IX of Pub. L. 92–318, enacting this chapter and amending sections 203 and 213 of Title 29, Labor] may be cited as the ‘Patsy Takemoto Mink Equal Opportunity in Education Act’.”',
    ],
    [
      'Filled Milk Act',
      '1923-03-04/262',
      { law: '1923-03-04/262', date: '1923-03-04' },
      'Act July 12, 1943, ch. 221, title II, 57 Stat. 499, provided in part that act Mar. 4, 1923, which enacted this chapter, may be cited as the “Filled Milk Act”.',
    ],
    [
      'Import Milk Act',
      '1927-02-15/155',
      { law: '1927-02-15/155', date: '1927-02-15' },
      'Act July 12, 1943, ch. 221, title II, 57 Stat. 499, provided in part that act Feb. 15, 1927, which is classified to this subchapter, may be cited as “Import Milk Act”.',
    ],
    [
      'Latin American Development Act',
      '86-735',
      { law: '86-735', date: '1960-09-08' },
      'Pub. L. 88–205, pt. IV, § 401(a), Dec. 16, 1963, 77 Stat. 390, amended Pub. L. 86–735 to provide: “That this Act [enacting this section and sections 1943 to 1945 of this title and amending section 1753a of this title] may be cited as the ‘Latin American Development Act’.”',
    ],
    [
      'Fishermen’s Protective Act of 1967',
      '1954-08-27/1018',
      { law: '1954-08-27/1018', date: '1954-08-27' },
      'Pub. L. 90–482, § 4, Aug. 12, 1968, 82 Stat. 730, provided that: “The Act of August 27, 1954 (68 Stat. 883; 22 U.S.C. 1971–1976), as amended by this Act [this chapter], may be cited as the ‘Fishermen’s Protective Act of 1967’.”',
    ],
    [
      'Internal Revenue Code of 1986',
      '1954-08-16/736',
      { law: '1954-08-16/736', date: '1954-08-16' },
      `Pub. L. 99–514, § 2, Oct. 22, 1986, 100 Stat. 2095, provided that:
“(a) Redesignation of 1954 Code.—
  The Internal Revenue Title enacted August 16, 1954, as heretofore, hereby, or hereafter amended, may be cited as the ‘Internal Revenue Code of 1986’.`,
    ],
  ])('is the act that the clause is about: %s', (name, law, enactedBy, text) => {
    expect(inNote(text, true, enactedBy)).toEqual([{ name, law }]);
  });

  it('is the act of each sentence that names it', () => {
    const text =
      'Act July 3, 1950, ch. 446, § 4, 64 Stat. 319, provided, in part, that the act of Mar. 2, 1917, ch. 145, 39 Stat. 951 [enacting this chapter, section 1019 of this title, section 46 of Title 2, The Congress], may be cited as the “Puerto Rican Federal Relations Act”. The act of Mar. 2, 1917, is also popularly known as the “Jones Act”.';
    expect(inNote(text, true, { law: '1917-03-02/145', date: '1917-03-02' })).toEqual([
      { name: 'Puerto Rican Federal Relations Act', law: '1917-03-02/145' },
      { name: 'Jones Act', law: '1917-03-02/145' },
    ]);
  });

  /** Each paragraph names the first law of the credit, or its date, for another reason. */
  it.each<[name: string, law: string, enactedBy: CreditLaw, text: string]>([
    [
      'Homeland Security Cybersecurity Workforce Assessment Act',
      '113-277',
      { law: '113-246', date: '2014-12-18' },
      `Pub. L. 113–277, § 4, Dec. 18, 2014, 128 Stat. 3008, provided that:
“(a) Short Title.—
  This section may be cited as the ‘Homeland Security Cybersecurity Workforce Assessment Act’.`,
    ],
    [
      'Army National Guard Combat Readiness Reform Act of 1992',
      '102-484',
      { law: '103-337', date: '1994-10-05' },
      `Pub. L. 102–484, div. A, title XI, Oct. 23, 1992, 106 Stat. 2536, as amended by Pub. L. 103–35, title II, § 202(a)(11), May 31, 1993, 107 Stat. 101; Pub. L. 103–337, div. A, title V, § 516, Oct. 5, 1994, 108 Stat. 2754, provided that:
“SEC. 1101. SHORT TITLE.
  “This title may be cited as the ‘Army National Guard Combat Readiness Reform Act of 1992’.`,
    ],
    [
      'Department of Veterans Affairs Act',
      '100-527',
      { law: '102-83', date: '1991-08-06' },
      `Pub. L. 100–527, Oct. 25, 1988, 102 Stat. 2635, as amended by Pub. L. 102–83, § 5(c)(2), Aug. 6, 1991, 105 Stat. 406, provided that:
“SECTION 1. SHORT TITLE.
  “This Act [see Tables for classification] may be cited as the ‘Department of Veterans Affairs Act’.`,
    ],
    [
      'Tariff Schedules of the United States',
      '89-241',
      { law: '1930-06-17/497', date: '1930-06-17' },
      'Pub. L. 89–241, § 1(c), Oct. 7, 1965, 79 Stat. 933, provided that: “Title I of the Tariff Act of 1930 [act June 17, 1930, subtitle I of this chapter], as in effect on or after August 31, 1963, may be cited as the ‘Tariff Schedules of the United States’.”',
    ],
    [
      'Latin American Development Act',
      '86-735',
      { law: '1954-08-26/937', date: '1954-08-26' },
      'Pub. L. 86–735, Sept. 8, 1960, 74 Stat. 869, as amended, which enacted sections 1942 to 1945 of this title and act Aug. 26, 1954, is known as the “Latin American Development Act”.',
    ],
  ])('stays the one its paragraph opens with: %s', (name, law, enactedBy, text) => {
    expect(inNote(text, true, enactedBy)).toEqual([{ name, law }]);
  });

  it('is not made up where the paragraph opens with none', () => {
    const text = 'This Act, which amended act July 2, 1890, may be cited as the “Late Act”.';
    expect(inNote(text, true, { law: '1890-07-02/647', date: '1890-07-02' })).toEqual([
      { name: 'Late Act' },
    ]);
  });

  it('is not looked for far in front of the name', () => {
    const text = (between: string) =>
      `Pub. L. 90–1, § 1, provided that act July 2, 1890, ${between} may be cited as the “Old Act”.`;
    const enactedBy = { law: '1890-07-02/647', date: '1890-07-02' };
    expect(inNote(text('x '.repeat(400)), true, enactedBy)[0]?.law).toBe('1890-07-02/647');
    expect(inNote(text('x '.repeat(600)), true, enactedBy)[0]?.law).toBe('90-1');
  });

  it.each([
    ['names in one paragraph', ' may be cited as the “A Act”,'],
    ['clauses without a name', ' provided that act July 2, 1890,'],
    ['open brackets', ' ['],
    ['open quotation marks', ' cited as the “A'],
    ['paragraphs', ' may be cited as the “A Act”.\n'],
  ])('is found in work that grows with the note: %s', (_what, repeated) => {
    const work = (length: number) => {
      const text = `Pub. L. 90–1, § 1,${repeated.repeat(Math.ceil(length / repeated.length))}`;
      return countWork(() => inNote(text, true, { law: '1890-07-02/647', date: '1890-07-02' }));
    };
    expect(work(40_000)).toBeLessThan(work(5000) * 8 * 1.5 + 1000);
  });

  it('is never the Revised Statutes, which have no date', () => {
    const text =
      'Pub. L. 90–1, § 1, provided that the Revised Statutes may be cited as the “Old Act”.';
    expect(inNote(text, true, { law: 'rs' })).toEqual([{ name: 'Old Act', law: '90-1' }]);
  });
});
