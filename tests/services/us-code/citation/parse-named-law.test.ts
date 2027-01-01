/**
 * @fileoverview Tests for citations that give a law by its name: where the name starts and ends, and
 * what may stand beside it.
 * @module tests/services/us-code/citation/parse-named-law.test
 */

import { describe, expect, it } from 'vitest';
import { parseNamedLaw } from '@/services/us-code/citation/parse-named-law.js';
import { countWork } from '../../../helpers/work-meter.js';

/** Readings in short, `Clean Air Act | title I`, and the section. */
function read(input: string): string[] | undefined {
  const named = parseNamedLaw(input);
  if (!named) return;
  if (named.kind === 'with_law') {
    const { law, section = '-', setAside, scope } = named.law;
    return [
      named.name,
      law,
      section,
      ...(scope?.title ? [`title ${scope.title}`] : []),
      ...setAside,
    ];
  }
  const readings = named.readings.map(({ name, setAside, scope }) =>
    [name, ...(scope?.title ? [`title ${scope.title}`] : []), ...setAside].join(' | '),
  );
  return [...readings, named.section ?? '-'];
}

describe('the name of a law', () => {
  it.each<[input: string, readings: string[], section: string]>([
    ['Clean Air Act § 111', ['Clean Air Act'], '111'],
    ['Clean Air Act, §111(b)(1)(A)', ['Clean Air Act | (b)(1)(A)'], '111'],
    ['The Clean Air Act Section 111', ['Clean Air Act'], '111'],
    ['section 111 of title I of the Clean Air Act', ['Clean Air Act | title I'], '111'],
    ['title I, § 111 of the Clean Air Act', ['Clean Air Act | title I'], '111'],
    ['title I of the Clean Air Act, § 111', ['Clean Air Act | title I'], '111'],
    [
      'tit. VII of the Civil Rights Act of 1964, § 703',
      ['Civil Rights Act of 1964 | title VII'],
      '703',
    ],
    [
      'section 703 of tit. VII of the Civil Rights Act of 1964',
      ['Civil Rights Act of 1964 | title VII'],
      '703',
    ],
    ['Clean Air Act § 111, 69 Stat. 322 (1955)', ['Clean Air Act'], '111'],
    ['section 111 of the Clean Air Act (1955), as amended', ['Clean Air Act'], '111'],
    ['Clean Air Act', ['Clean Air Act'], '-'],
    ['title I of the Clean Air Act', ['Clean Air Act | title I'], '-'],
    [
      'Federal Food, Drug, and Cosmetic Act, § 505',
      ['Federal Food, Drug, and Cosmetic Act'],
      '505',
    ],
  ])('is told from what stands around it: %s', (input, readings, section) => {
    expect(read(input)).toEqual([...readings, section]);
  });

  it.each<[input: string, readings: string[], section: string]>([
    [
      'Extension Act of 2015, Part II, § 1001',
      ['Extension Act of 2015, Part II', 'Extension Act of 2015 | Part II'],
      '1001',
    ],
    [
      'Civil Rights Act of 1964, title VII, subtitle A, § 703',
      [
        'Civil Rights Act of 1964, title VII | subtitle A',
        'Civil Rights Act of 1964 | title VII | subtitle A',
      ],
      '703',
    ],
    [
      'Civil Rights Act of 1964, tit. VII, § 703',
      ['Civil Rights Act of 1964, tit. VII', 'Civil Rights Act of 1964 | title VII'],
      '703',
    ],
    ['Quiet Title Act § 5', ['Quiet Title Act', 'Quiet | Title Act'], '5'],
    ['section 5 of the Title to Movable Property Act', ['Title to Movable Property Act'], '5'],
    ['Section 202 Housing Act of 2010, § 3', ['Section 202 Housing Act of 2010'], '3'],
    ['section 3 of the Section 202 Housing Act', ['Section 202 Housing Act'], '3'],
    ['Bereuter Section 502 Loan Act § 2', ['Bereuter Section 502 Loan Act'], '2'],
    ['7(a) Real Estate Appraisal Act § 2', ['7(a) Real Estate Appraisal Act'], '2'],
    ['ART Act § 1', ['ART Act'], '1'],
    ['Subchapter S Revision Act of 1982 § 1', ['Subchapter S Revision Act of 1982'], '1'],
    [
      'Act to authorize the United States to participate in chapter II of the Patent Cooperation Treaty § 1',
      [
        'Act to authorize the United States to participate in chapter II of the Patent Cooperation Treaty',
      ],
      '1',
    ],
  ])('can hold words that a part has: %s', (input, readings, section) => {
    expect(read(input)).toEqual([...readings, section]);
  });

  it.each<[input: string, readings: string[], section: string]>([
    ['Clean Air Act (CAA) § 111', ['Clean Air Act (CAA)', 'Clean Air Act'], '111'],
    ['section 111 of the Clean Air Act (“CAA”)', ['Clean Air Act (CAA)', 'Clean Air Act'], '111'],
    ['Clean Air Act (the “Act”), § 111', ['Clean Air Act (the Act)', 'Clean Air Act'], '111'],
    ['Clean Air Act (CAA)', ['Clean Air Act (CAA)', 'Clean Air Act'], '-'],
    [
      'Agricultural Adjustment Act (AAA) § 8',
      ['Agricultural Adjustment Act (AAA)', 'Agricultural Adjustment Act'],
      '8',
    ],
    [
      'Employee Retirement Income Security Act of 1974 (ERISA) § 502(a)(1)(B)',
      [
        'Employee Retirement Income Security Act of 1974 (ERISA) | (a)(1)(B)',
        'Employee Retirement Income Security Act of 1974 | (a)(1)(B)',
      ],
      '502',
    ],
    [
      'Americans with Disabilities Act (ADA) of 1990 § 302',
      ['Americans with Disabilities Act (ADA) of 1990', 'Americans with Disabilities Act of 1990'],
      '302',
    ],
    [
      'Civil Rights Act of 1964 (CRA), title VII, § 703',
      [
        'Civil Rights Act of 1964 (CRA), title VII',
        'Civil Rights Act of 1964 (CRA) | title VII',
        'Civil Rights Act of 1964, title VII',
        'Civil Rights Act of 1964 | title VII',
      ],
      '703',
    ],
  ])('is also read without a short form behind it: %s', (input, readings, section) => {
    expect(read(input)).toEqual([...readings, section]);
  });

  it.each([
    // Of a country, a state, and a set of labels, and of another act.
    'Copyright Act (UK)',
    'Copyright Act (USA)',
    'Clean Air Act (Cal.)',
    'Clean Air Act (III)',
    'Clean Air Act (CWA)',
    // Here the letters are a part of the name.
    'No Electronic Theft (NET) Act',
    'Support for East European Democracy (SEED) Act of 1989',
  ])('keeps a parenthesis that is no short form of it: %s', (name) => {
    expect(read(`${name} § 2`)).toEqual([name, '2']);
  });

  it.each([
    'Clean Air Act §§ 111, 112',
    'Clean Air Act § 111 et seq',
    'Clean Air Act § 111 note',
    'Clean Air Act § 111 and more',
  ])('is all of the words when more than a part follows: %s', (input) => {
    expect(read(input)).toEqual([input, '-']);
  });

  it.each<[input: string, codeTitle: string | undefined]>([
    ['Clean Air Act, section 111(b) of title 42', '42'],
    ['Clean Air Act, title 42, § 111', '42'],
    ['section 111 of title 42, Clean Air Act', '42'],
    ['title 42, section 111, Clean Air Act', '42'],
    ['Social Security Act, tit. 42, § 402', '42'],
    ['Social Security Act, section 402 of tit. 42', '42'],
    ['section 402 of tit. 42, Social Security Act', '42'],
    ['tit. 42, section 402, Social Security Act', '42'],
    ['title 1 of the Clean Air Act, § 111', undefined],
    ['tit. 1 of the Clean Air Act, § 111', undefined],
    ['section 111 of title 1 of the Clean Air Act', undefined],
    ['section 111 of tit. 1 of the Clean Air Act', undefined],
    ['Clean Air Act, section 111 of title I', undefined],
    ['Clean Air Act, section 111 of tit. I', undefined],
    ['Clean Air Act, section 111 of title 55', undefined],
    ['Clean Air Act, section 111 of tit. 55', undefined],
    ['Clean Air Act, title 42', undefined],
    ['Clean Air Act, tit. 42', undefined],
    ['Clean Air Act, subtit. 42, § 111', undefined],
  ])(
    'can stand beside a section of the Code, whose title has a plain number: %s',
    (input, title) => {
      const named = parseNamedLaw(input);
      expect(named?.kind === 'name_only' && named.codeTitle).toBe(title);
    },
  );

  it('is absent from nothing', () => {
    expect(parseNamedLaw(' ')).toBeUndefined();
  });
});

describe('a law beside its name', () => {
  const NAME = 'Rehabilitation Act of 1973';

  it.each([
    [`${NAME}, Pub. L. No. 93-112, § 504`, []],
    [`${NAME} (Pub. L. 93-112), § 504`, []],
    [`${NAME} (Pub. L. 93-112, § 504)`, []],
    [`${NAME} § 504, Pub. L. 93-112, 87 Stat. 355, 394 (1973)`, []],
    [`section 504(a) of the ${NAME} (Public Law 93–112; 87 Stat. 394)`, ['(a)']],
    [`title V of the ${NAME}, Pub. L. 93-112, § 504, as amended`, ['title V']],
    [`Pub. L. 93-112, title V, § 504 (${NAME})`, ['title V']],
  ])('is the one that counts: %s', (input, setAside) => {
    expect(read(input)).toEqual([NAME, '93-112', '504', ...setAside]);
  });

  it('is read as an act, and beside an acronym', () => {
    expect(read('Clean Air Act, act of July 14, 1955, ch. 360, § 111')).toEqual([
      'Clean Air Act',
      '1955-07-14/360',
      '111',
    ]);
    expect(read('No Electronic Theft (NET) Act, Pub. L. 105-147, § 2')?.slice(1)).toEqual([
      '105-147',
      '2',
    ]);
  });

  it.each([
    'Pub. L. 88-352, § 703 and Rehabilitation Act, Pub. L. 93-112, § 504',
    'Pub. L. 88-352 and the Rehabilitation Act, Pub. L. 93-112, § 504',
    '42 U.S.C. ch. 21, Pub. L. 93-112, § 504',
    'Fed. R. Civ. P. 12, Pub. L. 93-112, § 504',
    'formerly, Pub. L. 93-112, § 504',
    'now, Pub. L. 93-112, § 504',
  ])('is not read behind words that can mean another provision: %s', (input) => {
    expect(parseNamedLaw(input)?.kind).not.toBe('with_law');
  });

  it.each([
    'Colorado, Rev. Stat. § 5',
    'La. (R.S. § 14)',
    'Pub. L. 93-112, § 504 (Pub. L. 88-352)',
  ])('is not taken from the code of a state, or for a name: %s', (input) => {
    expect(parseNamedLaw(input)?.kind).not.toBe('with_law');
  });
});

describe('the work on a long citation', () => {
  const SHORT = 5000;

  it.each([
    ['words', '', 'a '],
    ['commas', 'Act', ', '],
    ['parts behind a name', 'Act', ', title I'],
    ['abbreviated parts behind a name', 'Act', ', tit. I, subtit. B, subdiv. A, ch. III'],
    ['parts in front of one', '', 'title I of the '],
    ['abbreviated parts in front of one', '', 'tit. I of the '],
    ['parts that end in a word', 'Act', ' title I x'],
    ['sections', 'Act', ' § 5'],
    ['subdivisions', 'Act § 5', '(a)'],
    ['laws', 'Act', ', Pub. L. 93-112'],
    ['open parentheses with a law', 'Act', ' (Pub. L. 93-112'],
    ['nested parentheses', 'Act', ' ('],
    ['dates', 'Act', ', May 1, 1950'],
    ['pages', 'Act § 5, 87 Stat. 1', ', 2'],
    ['closing words', 'Act § 5', ', as amended'],
    ['one long word', 'Act § 5 ', 'x'],
  ])('grows with its length: %s', (_what, head, repeated) => {
    const work = (length: number) => {
      const text = head + repeated.repeat(Math.ceil(length / repeated.length));
      return countWork(() => parseNamedLaw(`${text}\n`));
    };
    expect(work(SHORT * 8)).toBeLessThan(work(SHORT) * 8 * 1.5 + 1000);
  });

  it('is done for 320,000 characters', () => {
    expect(read(`Act § 5${', title I'.repeat(35_560)}`)?.at(-1)).toBe('5');
  });

  it('stops where no name is that long', () => {
    const name = (length: number) => `${'Air '.repeat(length / 4 - 1)}Act.`.slice(0, -1);
    expect(read(`${name(216)} § 5`)?.at(-1)).toBe('5');
    expect(read(`${name(296)} § 5`)?.at(-1)).toBe('5');
    expect(parseNamedLaw(`${name(304)} § 5`)).toBeUndefined();
    expect(parseNamedLaw(name(304))).toBeUndefined();
  });
});
