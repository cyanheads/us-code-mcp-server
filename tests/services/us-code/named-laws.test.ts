/**
 * @fileoverview Tests for the laws of an index by name: which spellings are one name, what a year
 * decides, which sections of the Code a number can mean, and which names hold some words.
 * @module tests/services/us-code/named-laws.test
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readNamedTarget } from '@/mcp-server/tools/shared/named-target.js';
import type { NamedLaws } from '@/services/us-code/named-laws.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import {
  type BuiltIndex,
  buildFrom,
  packFixtures,
  packTitles,
  section,
} from '../../helpers/uslm-index.js';

/** Names in one note, each with a law of its own number. */
const NAMES = [
  'Clean Air Act',
  'The Equal Access Act',
  'Federal Food, Drug, and Cosmetic Act',
  'Robinson-Patman Act',
  'Veterans’ Benefits Act',
  'Oil Act, 1961, as amended',
  'Oil Act of 1990',
  'Relations Act, 1947',
  'Authorization Act for Fiscal Year 2000',
  'Service Act, Fiscal Years 1998 and 1999',
  'Farm Act',
  'Farm Act of 1938',
  'this Act',
  'special court',
  'Title 18, U.S.C., § —',
  'ADA Amendments Act of 2008',
  '21st Century IDEA',
  'USA PATRIOT Act',
  'USA PATRIOT Improvement Act of 2005',
  'Credit CARD Act of 2009',
  'Democratic Solidarity (LIBERTAD) Act of 1996',
  'SAFETEA–LU',
  'Puerto Rico Act',
  'Enhanced 911 Act',
  'R.M.S. Titanic Act 2',
  'Antiterrorism and Effective Death Penalty Act of 1996',
  'Labor Management Reform Act, 1947',
  'Pre-Approval Act',
  'Preapproval Act',
] as const;

const directory = temporaryDirectory();
let built: BuiltIndex;
let names: NamedLaws;

beforeAll(async () => {
  const paragraphs = NAMES.map(
    (name, at) =>
      `<p>Pub. L. 90–${at + 1}, § 1, provided that: “This Act may be cited as the “${name}”.”</p>`,
  );
  const rest = `<notes><note topic="shortTitle"><heading>Short Title</heading>${paragraphs.join('')}</note></notes>`;
  const bare =
    '<notes><note topic="shortTitle"><heading>Short Title</heading><p>This section is known as the “Farm Act of 1933”.</p></note></notes>';
  built = await buildFrom(
    directory,
    packTitles([
      {
        number: '10',
        positiveLaw: true,
        content:
          '<note topic="enacting"><p>This title was enacted by <ref href="/us/pl/90/1">Pub. L. 90–1</ref>.</p></note>' +
          section('10', '1', 'One.', { rest }) +
          section('10', '2', 'Two.', {
            rest: `<sourceCredit>(<ref href="/us/act/1900-01-02">Jan. 2, 1900</ref>; <ref href="/us/pl/90/1">Pub. L. 90–1</ref>.)</sourceCredit>`,
          }) +
          section('10', '3', 'Three.', { rest: bare }) +
          section('10', '116A', 'Cased.', {
            heading: 'Case Sensitive',
            rest: `<sourceCredit>(<ref href="/us/pl/90/2">Pub. L. 90–2</ref>.)</sourceCredit>`,
          }) +
          `<section identifier="/us/usc/t10/s400" status="repealed"><num value="400">§ 400.</num><heading> Repealed</heading></section>` +
          section('10', '500', 'Live.', {
            heading: 'Live Section',
            rest: `<sourceCredit>(<ref href="/us/pl/90/2">Pub. L. 90–2</ref>.)</sourceCredit>`,
          }) +
          `<section identifier="/us/usc/t10/s500 /us/usc/t10/s501" status="repealed"><num value="500, 501">§§ 500, 501.</num><heading> Repealed</heading></section>` +
          section('10', '600', 'First repeated.', {
            heading: 'First Repeated',
            rest: `<sourceCredit>(<ref href="/us/pl/90/2">Pub. L. 90–2</ref>.)</sourceCredit>`,
          }) +
          section('10', '600', 'Second repeated.', {
            heading: 'Second Repeated',
            rest: `<sourceCredit>(<ref href="/us/pl/90/3">Pub. L. 90–3</ref>.)</sourceCredit>`,
          }),
      },
      {
        number: '42',
        positiveLaw: false,
        content: section('42', '1', 'Non-positive.', {
          heading: 'Non-Positive Title',
          rest: `<sourceCredit>(<ref href="/us/pl/90/1">Pub. L. 90–1</ref>.)</sourceCredit><notes><note topic="shortTitle"><heading>Short Title</heading><p>Pub. L. 90–1, § 1, provided that: “This Act may be cited as the “Non-Positive Act”.”</p><p>Pub. L. 90–2, § 1, provided that: “This Act [amending <ref href="/us/usc/t10/s500">section 500 of Title 10</ref>] may be cited as the “Linked Act”.”</p></note></notes>`,
        }),
      },
    ]),
  );
  ({ names } = built.index);
});
afterAll(() => built.index.close());

/** Printed names of the rows and of the namesakes. */
function find(...given: string[]) {
  const match = names.find(given.map((name) => ({ name, setAside: [] })));
  const printed = (rows: readonly { readonly name: string }[]) => rows.map(({ name }) => name);
  return match && [printed(match.rows), printed(match.namesakes)];
}

describe('a name', () => {
  it('offers a linked positive-law section in another title', () => {
    expect(readNamedTarget('Linked Act § 500', built.index)).toMatchObject({
      message: expect.stringContaining('10 U.S.C. § 500'),
    });
  });
  it('prefers exact names and preserves the year across hyphen variants', () => {
    expect(find('Preapproval Act')).toEqual([['Preapproval Act'], []]);
    expect(find('Anti-Terrorism and Effective Death Penalty Act')).toEqual([
      ['Antiterrorism and Effective Death Penalty Act of 1996'],
      [],
    ]);
    expect(find('Labor-Management Reform Act of 1946')).toEqual([
      [],
      ['Labor Management Reform Act, 1947'],
    ]);
    expect(find('Pre Approval Act')).toEqual([['Pre-Approval Act'], []]);
  });
  it.each([
    ['clean air act', 'Clean Air Act'],
    ['The Clean  Air Act', 'Clean Air Act'],
    ['Equal Access Act', 'The Equal Access Act'],
    ['Federal Food, Drug & Cosmetic Act', 'Federal Food, Drug, and Cosmetic Act'],
    ['Robinson–Patman Act', 'Robinson-Patman Act'],
    ["Veterans' Benefits Act", 'Veterans’ Benefits Act'],
    ['Relations Act of 1947', 'Relations Act, 1947'],
    ['Relations Act', 'Relations Act, 1947'],
    ['Authorization Act', 'Authorization Act for Fiscal Year 2000'],
    ['Service Act', 'Service Act, Fiscal Years 1998 and 1999'],
    ['Oil Act of 1961', 'Oil Act, 1961, as amended'],
  ])('is found as %j', (given, printed) => {
    expect(find(given)).toEqual([[printed], []]);
  });

  it.each([
    'Air Act',
    'Clean Air',
    'Clean Air Act Amendments',
    'this Act',
    'This Act',
    'special court',
    'Title 18, U.S.C., § —',
    '__proto__',
    '',
  ])('is not made of a part of one, or of words that are none: %j', (given) => {
    expect(find(given)).toBeUndefined();
  });

  it('with a year is no other year, and says which there are', () => {
    expect(find('Oil Act of 1990')).toEqual([['Oil Act of 1990'], []]);
    expect(find('Oil Act of 1970')).toEqual([[], ['Oil Act, 1961, as amended', 'Oil Act of 1990']]);
    expect(find('Clean Air Act of 1970')).toEqual([[], ['Clean Air Act']]);
  });

  it('without a year is the one as given, or all that add one', () => {
    expect(find('Farm Act')).toEqual([['Farm Act'], ['Farm Act of 1938', 'Farm Act of 1933']]);
    expect(find('Oil Act')).toEqual([['Oil Act, 1961, as amended', 'Oil Act of 1990'], []]);
  });

  it('is the first reading that a law has, before one with another year', () => {
    expect(find('Farm Act, title I', 'Farm Act')?.[0]).toEqual(['Farm Act']);
    expect(find('Farm Act of 1999', 'Clean Air Act')).toEqual([['Clean Air Act'], []]);
  });

  it('comes with its law and its note, and without a law where the note gives none', () => {
    const [row] = names.find([{ name: 'Farm Act of 1938', setAside: [] }])?.rows ?? [];
    expect(row).toMatchObject({ law: '90-12', note: 1, year: '1938' });
    const [bare] = names.find([{ name: 'Farm Act of 1933', setAside: [] }])?.rows ?? [];
    expect(bare).toMatchObject({ name: 'Farm Act of 1933', note: 2 });
    expect(bare).not.toHaveProperty('law');
  });
});

describe('the law that enacted a unit', () => {
  it('is absent without a credit, and when it has only a date', () => {
    const { index } = built;
    const unit = (key: string) => index.unitByKey(key)?.id ?? 0;
    expect(names.enactingLaw(unit('/us/usc/t10/s1'))).toBeUndefined();
    expect(names.enactingLaw(unit('/us/usc/t10/s2'))).toBeUndefined();
  });
});

describe('positive-law sections matching a named act', () => {
  it('matches by source credit, by title enacting note, and preserves OLRC casing', () => {
    const cleanAir = names.find([{ name: 'Clean Air Act', setAside: [] }])?.rows ?? [];
    const equalAccess = names.find([{ name: 'Equal Access Act', setAside: [] }])?.rows ?? [];
    // Clean Air Act (90-1) enacted Title 10 via the title's enacting note -> matches § 3 (no credit) and repealed § 400.
    expect(names.positiveLawSections(cleanAir, '3')).toEqual([
      {
        citation: '10 U.S.C. § 3',
        heading: 'Heading',
        key: '/us/usc/t10/s3',
        names: ['Clean Air Act'],
        repeated: false,
      },
    ]);
    expect(names.positiveLawSections(cleanAir, '400')).toEqual([
      {
        citation: '10 U.S.C. § 400',
        heading: 'Repealed',
        key: '/us/usc/t10/s400',
        names: ['Clean Air Act'],
        repeated: false,
      },
    ]);
    // When both a live section and a repealed placeholder hold § 500, only the live section is returned.
    expect(names.positiveLawSections(cleanAir, '500')).toEqual([
      {
        citation: '10 U.S.C. § 500',
        heading: 'Live Section',
        key: '/us/usc/t10/s500',
        names: ['Clean Air Act'],
        repeated: false,
      },
    ]);
    // Equal Access Act (90-2) did NOT enact Title 10 -> matches § 116A by source credit (preserving 116A case), not § 3.
    expect(names.positiveLawSections(equalAccess, '116a')).toEqual([
      {
        citation: '10 U.S.C. § 116A',
        heading: 'Case Sensitive',
        key: '/us/usc/t10/s116A',
        names: ['The Equal Access Act'],
        repeated: false,
      },
    ]);
    // When only one of two live sections with the same number matches, repeated stays true so callers get its key.
    expect(names.positiveLawSections(equalAccess, '600')).toEqual([
      {
        citation: '10 U.S.C. § 600',
        heading: 'First Repeated',
        key: '/us/usc/t10/s600~1',
        names: ['The Equal Access Act'],
        repeated: true,
      },
    ]);
    expect(names.positiveLawSections(equalAccess, '3')).toEqual([]);
  });

  it('returns empty for non-positive-law titles, invalid section numbers, and numbers outside the unit of a name without a law', () => {
    const nonPos = names.find([{ name: 'Non-Positive Act', setAside: [] }])?.rows ?? [];
    const bare = names.find([{ name: 'Farm Act of 1933', setAside: [] }])?.rows ?? [];
    const cleanAir = names.find([{ name: 'Clean Air Act', setAside: [] }])?.rows ?? [];
    expect(names.positiveLawSections(nonPos, '1')).toEqual([]);
    expect(names.positiveLawSections(bare, '1')).toEqual([]);
    expect(names.positiveLawSections([], '1')).toEqual([]);
    expect(names.positiveLawSections(cleanAir, '4.14A')).toEqual([]);
    expect(names.positiveLawSections(cleanAir, '99999')).toEqual([]);
  });
});

describe('a section of the unit that a note calls by a name without a law', () => {
  let cut: BuiltIndex;

  beforeAll(async () => {
    const files = [
      'usc05-procedure',
      'usc12-secrecy',
      'usc28-tort-claims',
      'usc31-secrecy',
      'usc41-buy-american',
      'usc44-paperwork',
    ];
    cut = await buildFrom(directory, packFixtures(files.map((name) => `named-units/${name}.xml`)));
  });
  afterAll(() => cut.index.close());

  const sectionsOf = (name: string, number: string) => {
    const rows = cut.index.names.find([{ name, setAside: [] }])?.rows ?? [];
    expect(rows.length).toBeGreaterThan(0);
    return cut.index.names.positiveLawSections(rows, number);
  };

  it.each([
    [
      'Administrative Procedure Act',
      '559',
      '5 U.S.C. § 559',
      'Effect on other laws; effect of subsequent statute',
    ],
    ['Administrative Procedure Act', '706', '5 U.S.C. § 706', 'Scope of review'],
    ['Congressional Review Act', '801', '5 U.S.C. § 801', 'Congressional review'],
    ['Congressional Review Act', '804', '5 U.S.C. § 804', 'Definitions'],
    ['Federal Tort Claims Act', '2671', '28 U.S.C. § 2671', 'Definitions'],
    ['Federal Tort Claims Act', '2680', '28 U.S.C. § 2680', 'Exceptions'],
    [
      'Bank Secrecy Act',
      '5318',
      '31 U.S.C. § 5318',
      'Compliance, exemptions, and summons authority',
    ],
    [
      'Bank Secrecy Act',
      '5328',
      '31 U.S.C. § 5328',
      'Repealed. Pub. L. 116–283, div. F, title LXIII, § 6314(b), Jan. 1, 2021, 134 Stat. 4603',
    ],
    [
      'Paperwork Reduction Act',
      '3507',
      '44 U.S.C. § 3507',
      'Public information collection activities; submission to Director; approval and delegation',
    ],
  ])('is found: %s § %s', (name, number, citation, heading) => {
    const key = `/us/usc/t${citation.replace(' U.S.C. § ', '/s')}`;
    expect(sectionsOf(name, number)).toEqual([
      { citation, heading, key, names: [name], repeated: false },
    ]);
  });

  it.each([
    // In the title, and outside the unit: before it, behind it, and in the one beside it.
    ['Administrative Procedure Act', '801'],
    ['Congressional Review Act', '706'],
    ['Federal Tort Claims Act', '2501'],
    ['Bank Secrecy Act', '5301'],
    // `Chapter 35 of this title is popularly known as` stands on § 101.
    ['Paperwork Reduction Act', '101'],
    // The law's own number for the section.
    ['Administrative Procedure Act', '10'],
    // The title 12 half has a law, and that title is no positive law.
    ['Bank Secrecy Act', '1951'],
    // The note only quotes the act: `This subtitle may be cited as`.
    ['Build America, Buy America Act', '8301'],
    ['Build America, Buy America Act', '8302'],
  ])('is not found: %s § %s', (name, number) => {
    expect(sectionsOf(name, number)).toEqual([]);
  });

  it('is the one section where the note is about that section', () => {
    const bare = names.find([{ name: 'Farm Act of 1933', setAside: [] }])?.rows ?? [];
    expect(names.positiveLawSections(bare, '3')).toEqual([
      {
        citation: '10 U.S.C. § 3',
        heading: 'Heading',
        key: '/us/usc/t10/s3',
        names: ['Farm Act of 1933'],
        repeated: false,
      },
    ]);
    expect(names.positiveLawSections(bare, '2')).toEqual([]);
  });

  it('is one with those that the credit or the title ties to a law, each with its names', () => {
    const rows = ['Clean Air Act', 'Equal Access Act', 'Farm Act of 1933'].flatMap(
      (name) => names.find([{ name, setAside: [] }])?.rows ?? [],
    );
    const namesOf = (number: string) =>
      names.positiveLawSections(rows, number).map(({ names: found }) => found);
    expect(namesOf('3')).toEqual([['Clean Air Act', 'Farm Act of 1933']]);
    expect(namesOf('116A')).toEqual([['Clean Air Act', 'The Equal Access Act']]);
  });

  it('leads on from a whole name, as a law does', () => {
    const leads = (name: string, number: string) =>
      cut.index.names.leadsOn([{ name, setAside: [] }], number);
    expect(leads('Administrative Procedure Act', '706')).toBe(true);
    expect(leads('Administrative Procedure Act of 1946', '706')).toBe(true);
    expect(leads('Bank Secrecy Act', '21')).toBe(true);
    expect(leads('Administrative Procedure Act', '10')).toBe(false);
    expect(leads('Administrative Procedure Act of 1946', '10')).toBe(false);
    expect(leads('Procedure Act', '706')).toBe(false);
  });
});

describe('names that hold some words', () => {
  const byWords = (...given: string[]) => {
    const match = names.findByWords(given.map((name) => ({ name, setAside: [] })));
    return match && [match.rows.map(({ name }) => name), match.words];
  };

  it.each([
    ['Air Act', ['Clean Air Act'], 'air act'],
    ['the AIR   ACT', ['Clean Air Act'], 'air act'],
    ['Act, Clean', ['Clean Air Act'], 'act clean'],
    ['Patman', ['Robinson-Patman Act'], 'patman'],
    ['Patman — Robinson', ['Robinson-Patman Act'], 'patman robinson'],
    ["Veteran's Act", ['Veterans’ Benefits Act'], 'veterans act'],
    ['Food & Drug Act', ['Federal Food, Drug, and Cosmetic Act'], 'food and drug act'],
    // One of them stands in another section, and has no law.
    ['Farm', ['Farm Act', 'Farm Act of 1938', 'Farm Act of 1933'], 'farm'],
  ])('are found by them, in the order of the Code: %s', (given, printed, words) => {
    expect(byWords(given)).toEqual([printed, words]);
  });

  it.each([
    ['Fiscal Act of 2000', ['Authorization Act for Fiscal Year 2000'], 'fiscal act 2000'],
    ['Fiscal Act of 1999', ['Service Act, Fiscal Years 1998 and 1999'], 'fiscal act 1999'],
    // OLRC prints this one with a comma, and has no `of` in it.
    ['1947 Relations', ['Relations Act, 1947'], '1947 relations'],
    ['Relations of 1947', ['Relations Act, 1947'], 'relations 1947'],
    // The word stands in the name, in front of its year.
    ['Act of Oil', ['Oil Act of 1990'], 'act of oil'],
    // No name with the word has this year, though others have.
    ['Drug Act of 1938', ['Federal Food, Drug, and Cosmetic Act'], 'drug act'],
    ['Drug Act (1938)', ['Federal Food, Drug, and Cosmetic Act'], 'drug act'],
    [
      'Fiscal Act for 1987',
      ['Authorization Act for Fiscal Year 2000', 'Service Act, Fiscal Years 1998 and 1999'],
      'fiscal act',
    ],
  ])('have the year where one of them has it: %s', (given, printed, words) => {
    expect(byWords(given)).toEqual([printed, words]);
  });

  it.each(['Act', 'an Act', 'the Act of 1990', '1990', 'Act for and of the', 'OR', 'NOT', '', '—'])(
    'are not looked for by small words, an act, and a year alone: %j',
    (given) => {
      expect(byWords(given)).toBeUndefined();
    },
  );

  it('are not looked for by single letters and digits, which count beside a word', () => {
    for (const given of ['R.S.', 'r+', '(2)', 'the S Act']) {
      expect(byWords(given), given).toBeUndefined();
    }
    expect(byWords('R.M.S. Titanic')).toEqual([['R.M.S. Titanic Act 2'], 'r m s titanic']);
    expect(byWords('R.M.T. Titanic')).toBeUndefined();
  });

  it.each([
    // Part of a word, and a word that no name has.
    'Clea Air Act',
    'Clean Air Quality Act',
    // Marks of a query are none here: each word has to be there.
    'Clean OR Farm Act',
    'Clean NOT Air',
    'Clean AND Air',
    'NEAR(Clean Air)',
    'name:Clean',
    // Four digits that are no year.
    'Clean Air Act 1234',
    // What is no name for a whole one is none for its words.
    'special court',
    '__proto__',
  ])('are only those with every word: %j', (given) => {
    expect(byWords(given)).toBeUndefined();
  });

  /** The same, with whether the only word of the name is an acronym in each of them. */
  const byAcronym = (name: string) => {
    const match = names.findByWords([{ name, setAside: [] }]);
    return match && [match.rows.map((row) => row.name), match.isAcronym];
  };

  it.each([
    // An acronym closes the name of the act that it stands for.
    ['PATRIOT Act', ['USA PATRIOT Act'], true],
    ['Patriot Act', ['USA PATRIOT Act'], true],
    ['patriot', ['USA PATRIOT Act'], true],
    ['CARD Act', ['Credit CARD Act of 2009'], true],
    ['CARD Act of 2009', ['Credit CARD Act of 2009'], true],
    ['LIBERTAD Act', ['Democratic Solidarity (LIBERTAD) Act of 1996'], true],
    ['SAFETEA', ['SAFETEA–LU'], true],
    ['IDEA', ['21st Century IDEA'], true],
    // Beside another word it is a word like any other.
    ['ADA Amendments', ['ADA Amendments Act of 2008'], false],
    ['PATRIOT Improvement Act', ['USA PATRIOT Improvement Act of 2005'], false],
    // Capitals throughout tell nothing, and neither does a number.
    ['CLEAN ACT', ['Clean Air Act'], false],
    ['Rico Act', ['Puerto Rico Act'], false],
    ['911 Act', ['Enhanced 911 Act'], false],
  ])('close with it where it is an acronym: %s', (given, printed, isAcronym) => {
    expect(byAcronym(given)).toEqual([printed, isAcronym]);
  });

  it.each([
    // The law is about the act, the agency, or the country that the acronym means.
    'ADA',
    'ADA Act',
    'ada act',
    'ADA of 1990',
    'USA',
    // Capitals in the name asked for, and none in the one that has the letters.
    'RICO',
    'RICO Act',
    'CLEAN Act',
  ])('are none where an acronym only stands in them: %s', (given) => {
    expect(byAcronym(given)).toBeUndefined();
  });

  it.each(['Clean*', '"Clean"', '(Clean)', '^Clean', '-Clean'])(
    'come with words that are no syntax of a search: %j',
    (given) => {
      expect(byWords(given)).toEqual([['Clean Air Act'], 'clean']);
    },
  );

  it('are those of the first reading that has some', () => {
    expect(byWords('Air Act, title I', 'Air Act')).toEqual([['Clean Air Act'], 'air act']);
    expect(byWords('Farm Act of 1938', 'Air Act')?.[1]).toBe('farm act 1938');
  });
});
