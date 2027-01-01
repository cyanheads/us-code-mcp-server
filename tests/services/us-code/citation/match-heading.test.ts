/**
 * @fileoverview Tests for citations with the heading of their unit behind them: which unit they lead
 * to, and what is said when the words are another heading.
 * @module tests/services/us-code/citation/match-heading.test
 */

import { describe, expect, it } from 'vitest';
import { foldHeading, headingTest } from '@/services/us-code/citation/match-heading.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';
import { countWork } from '../../../helpers/work-meter.js';

const { lookup } = buildIndex([
  ...CODE,
  {
    kind: 'title',
    identifier: '/us/usc/t12',
    heading: 'BANKS AND BANKING',
    units: [
      ['67', '2-percent floor on deductions'],
      ['67–2', 'Another section'],
      ['192', 'Default in payment of circulating notes'],
      ['397a', 'Establishment; notice in Federal Register'],
      ['1510', 'Code of Federal Regulations'],
      ['1644', 'Application of the Federal Aviation Act and section 1518(d) of title 33'],
      ['2000', 'Addition to Hawai\u{2bb}i Volcanoes and the attach\u{e9} program'],
    ].map(([num = '', heading = '']) => ({
      kind: 'section',
      identifier: `/us/usc/t12/s${num}`,
      num,
      heading,
    })),
  },
  {
    kind: 'title',
    identifier: '/us/usc/t33',
    heading: 'NAVIGATION',
    units: [{ kind: 'section', identifier: '/us/usc/t33/s1518', num: '1518', heading: 'Lights' }],
  },
]);

const said = (input: string) =>
  resolveCitations([input], lookup, 25).results.map(({ guidance, outcome, units }) => [
    [outcome, ...units.map(({ subdivision, unit }) => subdivision?.key ?? unit.key)].join(' '),
    ...(guidance === undefined ? [] : [guidance]),
  ]);

const GONE = 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714';

describe('a citation with its heading', () => {
  it.each([
    ['Rule 702. Testimony by Expert Witnesses', 'Evidence', '/us/usc/t28a/courtRules/Evid/rule702'],
    ['Rule 702. Testimony by Expert …', 'Evidence', '/us/usc/t28a/courtRules/Evid/rule702'],
    ['Rule 702', 'Evidence', '/us/usc/t28a/courtRules/Evid/rule702'],
    ['Rule 11. Pleas', 'Criminal Procedure', '/us/usc/t18a/courtRules/Crim/rule11'],
    [
      'Rule 4. Appeal as of Right—When Taken',
      'Appellate Procedure',
      '/us/usc/t28a/courtRules/App/rule4',
    ],
    [
      'Rule 1001. Scope; Title; Citations; References to a Specific Form',
      'Bankruptcy Procedure',
      '/us/usc/rule1001',
    ],
    [
      'Rule 12. Defenses and Objections: When and How Presented; Motion for Judgment on the Pleadings; Consolidating Motions; Waiving Defenses; Pretrial Hearing',
      'Civil Procedure',
      '/us/usc/t28a/courtRules/Civil/rule12',
    ],
  ])('reads a Cornell rule page title with or without its site name: %s', (rule, set, key) => {
    const page = `${rule} | Federal Rules of ${set}`;
    for (const title of [page, `${page} | US Law | LII / Legal Information Institute`]) {
      expect(said(title)).toEqual([[`found ${key}`]]);
    }
  });

  it('keeps the signals and headings of page titles in a list', () => {
    const statute =
      '42 U.S. Code § 1983 - Civil action for deprivation of rights | U.S. Code | US Law | LII';
    const rule =
      'See Rule 702. Testimony by Expert Witnesses | Federal Rules of Evidence | US Law | LII';
    const other = 'Rule 11. Pleas | Federal Rules of Criminal Procedure';
    expect(said(`${statute}; ${rule}; ${other}`)).toEqual([
      ['found /us/usc/t42/s1983'],
      [
        'found /us/usc/t28a/courtRules/Evid/rule702',
        '"See" was set aside. The text is current through the release point.',
      ],
      ['found /us/usc/t18a/courtRules/Crim/rule11'],
    ]);
  });

  it.each([
    'Rule 702',
    'Rule 702 | Local Rules',
    'former Rule 702 | Federal Rules of Evidence',
    'Rule 702 | Federal Rules of Evidence | 42 U.S.C. § 1983',
    'Rule 702 | Local Rules | Federal Rules of Evidence',
    'Rule 702. Testimony by … | Federal Rules of Evidence',
  ])('keeps the refusal of %s', (input) => {
    expect(said(input)[0]?.[0]).toBe('unparsed');
  });

  it.each([
    ['42 U.S.C. § 1983: Civil action for deprivation of rights', '/us/usc/t42/s1983'],
    ['42 U.S. Code § 1983 - Civil action for deprivation of rights', '/us/usc/t42/s1983'],
    ['42 U.S.C. § 1983. CIVIL ACTION FOR DEPRIVATION OF RIGHTS.', '/us/usc/t42/s1983'],
    ['42 U.S.C. § 1983 Civil action for deprivation of rights', '/us/usc/t42/s1983'],
    ['42 U.S.C. § 1983 - Civil action for depriv...', '/us/usc/t42/s1983'],
    ['42 U.S.C. § 1983 - Civil action for … | U.S. Code | US Law | LII', '/us/usc/t42/s1983'],
    ['section 1983 of title 42 - Civil action for deprivation of rights', '/us/usc/t42/s1983'],
    // One of two units with the number.
    ['28 U.S.C. § 1932: Revocation of earned release credit', '/us/usc/t28/s1932~2'],
    ['28 U.S.C. § 1932 - Judicial Panel on Multidistrict Litigation', '/us/usc/t28/s1932~1'],
    // The placeholder for exactly these numbers.
    [`42 U.S.C. §§ 3, 4: ${GONE}`, '/us/usc/t42/s3 /us/usc/t42/s4'],
    [`42 U.S.C. §§ 1 to 1j: ${GONE}`, '/us/usc/t42/s1...1j'],
    ['42 U.S.C. §§ 1-1j: Repealed. July 1, 1944, ...', '/us/usc/t42/s1...1j'],
    [`42 U.S.C. § 3: ${GONE}`, '/us/usc/t42/s3 /us/usc/t42/s4'],
    [
      'Fed. R. Civ. P. 5 - Serving and Filing Pleadings and Other Papers',
      '/us/usc/t28a/courtRules/Civil/rule5~1',
    ],
    [
      'Fed. R. Civ. P. Supp. Rule 5 (Social Security) - Presenting the Action for Decision',
      '/us/usc/t28a/courtRules/Civil/rule5~2',
    ],
    ['12 U.S.C. § 67 - 2-percent floor on deductions', '/us/usc/t12/s67'],
    ['12 U.S.C. § 67-2 - Another section', '/us/usc/t12/s67–2'],
    ['12 U.S.C. § 192: Default in payment of circulating notes', '/us/usc/t12/s192'],
    ['12 U.S.C. § 1510: Code of Federal Regulations', '/us/usc/t12/s1510'],
    // Accents and the marks of a letter do not count.
    [
      "12 U.S.C. § 2000: Addition to Hawai'i Volcanoes and the attache program",
      '/us/usc/t12/s2000',
    ],
    // It cites a section that is there.
    [
      '12 U.S.C. § 1644: Application of the Federal Aviation Act and section 1518(d) of title 33',
      '/us/usc/t12/s1644',
    ],
  ])('is found, with nothing to say: %s', (input, key) => {
    expect(said(input)).toEqual([[`found ${key}`]]);
  });

  it.each([
    ['26 U.S.C. ch. 38: Environmental taxes', 'found /us/usc/t26/stD/ch38~2'],
    [
      '26 U.S.C. § 501(c)(3): Exemption from tax on corporations, certain trusts, etc.',
      'found /us/usc/t26/s501/c/3',
    ],
    [
      '8 U.S.C. § 1182(t): Inadmissible aliens',
      'ambiguous /us/usc/t8/s1182/t~1 /us/usc/t8/s1182/t~2',
    ],
    [
      '10 U.S.C. § 130g(a): Oversight of sensitive activities of the Department of Defense',
      'found /us/usc/t10/s130g~1/a',
    ],
  ])('is answered as it is alone: %s', (input, expected) => {
    expect(said(input).map(([answer]) => answer)).toEqual([expected]);
  });

  it('names what else was set aside, before the heading and behind it', () => {
    const current = 'The text is current through the release point.';
    const heading = 'Civil action for deprivation of rights';
    expect(said(`See 42 U.S.C. § 1983 (2012): ${heading}`)).toEqual([
      ['found /us/usc/t42/s1983', `"See" and (2012) were set aside. ${current}`],
    ]);
    expect(said(`42 U.S.C. § 1983: ${heading} (Title IX) (2018)`)).toEqual([
      ['found /us/usc/t42/s1983', `(Title IX) and (2018) were set aside. ${current}`],
    ]);
    expect(said(`42 U.S.C. § 1983 (2012): ${heading} (2018)`)).toEqual([
      ['found /us/usc/t42/s1983', `(2012) and (2018) were set aside. ${current}`],
    ]);
    expect(said('12 U.S.C. § 192: Default in payment of circulating notes (2018)')).toEqual([
      ['found /us/usc/t12/s192', `(2018) was set aside. ${current}`],
    ]);
    // A name behind a rule can tell which rule is meant.
    expect(
      said(
        'Fed. R. Civ. P. 5: Serving and Filing Pleadings and Other Papers (Social Security)',
      )[0]?.[0],
    ).toBe('unparsed');
  });

  it('goes with lists of its parts, and stands in several citations', () => {
    const heading = 'Exemption from tax on corporations, certain trusts, etc.';
    expect(said(`26 U.S.C. § 501(c)(3), (d): ${heading}`)).toEqual([
      ['found /us/usc/t26/s501/c/3'],
      ['found /us/usc/t26/s501/d'],
    ]);
    expect(
      said(
        '12 U.S.C. § 397a: Establishment; notice in Federal Register; 42 U.S.C. § 1983 - Civil action for ...',
      ),
    ).toEqual([['found /us/usc/t12/s397a'], ['found /us/usc/t42/s1983']]);
    expect(
      said('12 U.S.C. § 397a: Something else; 42 U.S.C. § 1983').map(([answer]) => answer),
    ).toEqual(['unparsed', 'found /us/usc/t42/s1983']);
  });
});

describe('words that are not the heading', () => {
  const other = (
    words: string,
    citation: string,
    real: string,
    next = 'or send the citation alone to read it as it is now',
  ) =>
    `"${words}" after ${citation} is not its heading, which is ${real}. A different heading can mean a wrong number or an older edition. Check the number, ${next}.`;
  const CIVIL = '"Civil action for deprivation of rights"';
  const EACH = 'and send each provision as its own citation, without words behind it';

  it.each([
    ['42 U.S.C. § 1983: Lights', other('Lights', '42 U.S.C. § 1983', CIVIL)],
    ['42 U.S.C. § 1983 - Lights', other('Lights', '42 U.S.C. § 1983', CIVIL)],
    ['42 U.S.C. § 1983. Lights', other('Lights', '42 U.S.C. § 1983', CIVIL)],
    // Two words can open many headings.
    ['42 U.S.C. § 1983: Civil action ...', other('Civil action', '42 U.S.C. § 1983', CIVIL)],
    // A dash and a small letter: the number opens the words.
    ['42 U.S.C. § 1983 - 2-percent floor', other('2-percent floor', '42 U.S.C. § 1983', CIVIL)],
    [
      '28 U.S.C. § 1932: Lights',
      other(
        'Lights',
        '28 U.S.C. § 1932',
        '"Judicial Panel on Multidistrict Litigation" or "Revocation of earned release credit"',
      ),
    ],
    [
      '42 U.S.C. § 1983: Application of the Federal Aviation Act and section 1518(d) of title 33',
      other(
        'Application of the Federal Aviation Act and section 1518(d) of title 33',
        '42 U.S.C. § 1983',
        CIVIL,
        EACH,
      ),
    ],
    [
      '42 U.S.C. § 1983. See 33 U.S.C. § 1518.',
      other('See 33 U.S.C. § 1518', '42 U.S.C. § 1983', CIVIL, EACH),
    ],
  ])('are refused, and the real one is quoted: %s', (input, guidance) => {
    expect(said(input)).toEqual([['unparsed', guidance]]);
  });

  it.each([
    ['42 U.S.C. § 1983, as codified', '"as codified" after 42 U.S.C. § 1983'],
    ['42 U.S.C. § 1983 Lights', '"Lights" after 42 U.S.C. § 1983'],
    ['42 U.S.C. § 1983 note: Short title', '"note: Short title" after 42 U.S.C. § 1983'],
    // Several units have no one heading.
    [
      '42 U.S.C. §§ 1981, 1983: Civil action for deprivation of rights',
      '": Civil action for deprivation of rights" after 42 U.S.C. § 1983',
    ],
    [
      '42 U.S.C. §§ 1981-1988: Civil action for deprivation of rights',
      '": Civil action for deprivation of rights" after 42 U.S.C. § 1981–1988',
    ],
    ['42 U.S.C. § 1983(a), 1985: Lights', '": Lights" after 42 U.S.C. § 1985'],
    ['42 U.S.C. § 1983 - 33 U.S.C. § 1518', '"- 33 U.S.C. § 1518" after 42 U.S.C. § 1983'],
  ])(
    'get the general refusal where no heading is announced, or none is looked up: %s',
    (input, start) => {
      expect(said(input)).toEqual([
        ['unparsed', `${start} could not be read. Send each provision as its own citation.`],
      ]);
    },
  );

  it('say nothing of a number that does not exist', () => {
    const [[answer, guidance] = []] = said('42 U.S.C. § 99999: Anything');
    expect(answer).toBe('not_found');
    expect(guidance).toMatch(/^No § 99999 in title 42\./);
    expect(said('42 U.S.C. § 99999 anything')[0]?.[0]).toBe('unparsed');
  });
});

describe('comparing words with a heading', () => {
  it.each([
    ['Principals', false, true],
    ['PRINCIPALS.', false, true],
    ['Principal', false, false],
    ['Principal', true, false],
    ['', true, false],
    ['...', true, false],
  ])('takes letters and digits alone: %j, cut: %s', (words, isCut, expected) => {
    expect(headingTest(words, isCut)('Principals')).toBe(expected);
  });

  it.each([
    ['\u{201c}Vessel\u{201d} as including all means', 'vesselasincludingallmeans'],
    ['Attorney\u{2019}s fees', 'attorneysfees'],
    ['Caf\u{e9}, \u{a7} 1395w\u{2013}4', 'cafe1395w4'],
    ['Hawai\u{2bb}i', 'hawaii'],
    ['\u{2014} ()', ''],
  ])('keeps nothing else of one: %s', (heading, expected) => {
    expect(foldHeading(heading)).toBe(expected);
  });

  it('takes the start of a heading from three words on, when it is cut', () => {
    const heading = '2-percent floor on miscellaneous itemized deductions';
    expect(headingTest('2-percent floor', true)(heading)).toBe(true);
    expect(headingTest('2-percent floor', false)(heading)).toBe(false);
    expect(headingTest('2-percent', true)(heading)).toBe(false);
    expect(headingTest('percent floor on', true)(heading)).toBe(false);
  });
});

describe('long words behind a citation', () => {
  it.each([
    ['words', ' word'],
    ['colons', ': '],
    ['dashes', ' - '],
    ['dashes with letters', '-a'],
    ['numbers', ' 1'],
    ['numbers with periods', '1. '],
    ['closing parentheses', ') '],
    ['openings', ' ('],
    ['ellipses', ' ...'],
    ['bars', ' | '],
    ['line breaks', '\n'],
    ['headed citations', ': Lights; 42 U.S.C. § 1983'],
    ['headed citations with and', ': Lights and 42 U.S.C. § 1983'],
    ['laws of a heading', '. Pub. L. 104-127, § 873; Pub. L. 105-185'],
    ['semicolons in a heading', ': a; b'],
  ])('take work in proportion to a run of %s', (_what, repeated) => {
    const work = (length: number) => {
      const text = `42 U.S.C. § 1983${repeated.repeat(Math.ceil(length / repeated.length))}`;
      return countWork(() => resolveCitations([text], lookup, 25));
    };
    // Longer than a citation is looked for, and than what is set aside from one.
    const [short, long] = [work(1000), work(8000)];
    expect(long).toBeLessThanOrEqual(short * 8 * 1.5);
  });
});
