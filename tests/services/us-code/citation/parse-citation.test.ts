/**
 * @fileoverview Tests for what a citation is read as, before any data is looked at.
 * @module tests/services/us-code/citation/parse-citation.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation, parseHeaded } from '@/services/us-code/citation/parse-citation.js';

const NOTHING = { etSeq: false, note: false };

/** What a citation names, without the input and the parts set aside. */
function reading(input: string) {
  const { input: given, setAside: _setAside, ...rest } = parseCitation(input);
  expect(given).toBe(input);
  return rest;
}

function sections(title: string, plural: boolean, ...items: (string | [string, ...string[]])[]) {
  return {
    kind: 'sections',
    title,
    plural,
    items: items.map((item) => {
      const [number, ...path] = typeof item === 'string' ? [item] : item;
      return { kind: 'section', number, path };
    }),
  };
}

describe('one section', () => {
  it.each([
    '42 U.S.C. § 1983',
    '42 U.S.C. 1983',
    '42 USC 1983',
    '42 USC §1983',
    '42 usc 1983',
    '42 U. S. C. 1983',
    '42 U.S.C.A. § 1983',
    '42 U.S.C.S. § 1983',
    '42 U.S. Code § 1983',
    '42 U.S.C. sec. 1983',
    '42 U.S.C. section 1983',
    'Title 42 section 1983',
    'Title 42, section 1983',
    'title 42 § 1983',
    'Title 42, United States Code, Section 1983',
    'section 1983 of title 42',
    'section 1983 of title 42, United States Code',
    'Section 1983 of Title 42 of the United States Code',
    '§ 1983 of title 42',
    '42 U.S.C. § 1983.',
    '42 U.S.C. § 1983;',
    '"42 U.S.C. § 1983"',
    '“42 U.S.C. § 1983,”',
    '  42  U.S.C.\t§\n1983 ',
    '42\u00a0U.S.C.\u00a0§\u202f1983',
    '42\u2009U.S.C.\u2003§\u200b1983',
  ])('is read from %j', (input) => {
    expect(reading(input)).toEqual(sections('42', false, '1983'));
  });

  it.each([
    'I.R.C. § 501(c)(3)',
    'IRC 501(c)(3)',
    'Internal Revenue Code § 501(c)(3)',
    'section 501(c)(3) of the Internal Revenue Code',
    'section 501(c)(3) of the Internal Revenue Code of 1986',
    '26 U.S.C. § 501 (c) (3)',
  ])('is read from %j as title 26', (input) => {
    expect(reading(input)).toEqual(sections('26', false, ['501', 'c', '3']));
  });

  it.each(['-', '\u2010', '\u2011', '\u2012', '\u2013', '\u2014', '\u2015', '\u2212'])(
    'takes the dash %j for the one OLRC writes',
    (dash) => {
      expect(reading(`42 U.S.C. § 1395w${dash}4(c)(2)`)).toEqual(
        sections('42', false, ['1395w–4', 'c', '2']),
      );
    },
  );

  it('keeps the case of a number and of its labels', () => {
    expect(reading('18 U.S.C. § 2252A(a)(1)(B)')).toEqual(
      sections('18', false, ['2252A', 'a', '1', 'B']),
    );
  });

  it('reads letters that were composed from parts like any other text', () => {
    expect(reading('42 U.S.C. § 1983 cafe\u0301')).toMatchObject({
      reason: 'leftover',
      tail: 'caf\u00e9',
    });
  });
});

describe('lists and ranges', () => {
  it.each([
    ['42 U.S.C. §§ 1981, 1983, and 1985(3)', ['1981', '1983', ['1985', '3']]],
    ['42 U.S.C. §§ 1981, 1983, 1985', ['1981', '1983', '1985']],
    ['42 U.S.C. §§ 1981 and 1983', ['1981', '1983']],
    ['42 U.S.C. sections 1981 or 1983', ['1981', '1983']],
    ['sections 1981 and 1983 of title 42', ['1981', '1983']],
    ['42 U.S.C. §§ 1981, § 1983', ['1981', '1983']],
    ['42 U.S.C. §§ 1981-1983', ['1981–1983']],
  ] as const)('reads the list %j', (input, items) => {
    expect(reading(input)).toEqual(
      sections('42', true, ...(items as readonly (string | [string, ...string[]])[])),
    );
  });

  it.each([
    [
      '42 U.S.C. 1395 et seq., 1396 et seq.',
      false,
      [
        { kind: 'section', number: '1395', path: [], etSeq: true },
        { kind: 'section', number: '1396', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 1395 et seq. and 1396 et seq.',
      false,
      [
        { kind: 'section', number: '1395', path: [], etSeq: true },
        { kind: 'section', number: '1396', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 et seq.; 1381 et seq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 et seq. or 1381 et seq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 et seq. & 1381 et seq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. § 401 et seq., § 1381 et seq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401, et seq., sec. 1381, et seq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 et seq., 1381',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      NOTHING,
    ],
    [
      '42 U.S.C. 301 et seq., 401 et seq., 1201 et seq., 1351 et seq., 1381 et seq.',
      false,
      [
        { kind: 'section', number: '301', path: [], etSeq: true },
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1201', path: [], etSeq: true },
        { kind: 'section', number: '1351', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 et. seq., 1381 et seqq.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, note: false },
    ],
    [
      '42 U.S.C. 401 ff., 1381 ff.',
      false,
      [
        { kind: 'section', number: '401', path: [], etSeq: true, ff: true },
        { kind: 'section', number: '1381', path: [] },
      ],
      { etSeq: true, ff: true, note: false },
    ],
    [
      'sections 4401 et seq. and 5121 et seq. of title 42',
      true,
      [
        { kind: 'section', number: '4401', path: [], etSeq: true },
        { kind: 'section', number: '5121', path: [], etSeq: true },
      ],
      NOTHING,
    ],
    [
      'section 4401 et seq. of title 42',
      false,
      [{ kind: 'section', number: '4401', path: [], etSeq: true }],
      NOTHING,
    ],
    [
      '42 U.S.C. 1395 et seq., 1396 et seq. (2018)',
      false,
      [
        { kind: 'section', number: '1395', path: [], etSeq: true },
        { kind: 'section', number: '1396', path: [] },
      ],
      { etSeq: true, note: false, edition: '(2018)' },
    ],
  ])('reads per-item et seq. in %j', (input, plural, items, setAside) => {
    expect(parseCitation(input)).toEqual({
      kind: 'sections',
      title: '42',
      plural,
      items,
      input,
      setAside,
    });
  });

  it('reads per-item et seq. combined with a subdivision and with a leading signal', () => {
    expect(parseCitation('5 U.S.C. 1101 et seq., 3301, 7501(c), and 7533')).toMatchObject({
      kind: 'sections',
      title: '5',
      items: [
        { kind: 'section', number: '1101', path: [], etSeq: true },
        { kind: 'section', number: '3301', path: [] },
        { kind: 'section', number: '7501', path: ['c'] },
        { kind: 'section', number: '7533', path: [] },
      ],
      setAside: NOTHING,
    });
    expect(parseCitation('See 5 U.S.C. 551 et seq. and 701 et seq.')).toMatchObject({
      kind: 'sections',
      title: '5',
      items: [
        { kind: 'section', number: '551', path: [], etSeq: true },
        { kind: 'section', number: '701', path: [] },
      ],
      setAside: { etSeq: true, note: false, lead: 'See' },
    });
    expect(parseCitation('See sections 5101 et seq. and 5301 et seq. of title 5')).toMatchObject({
      kind: 'sections',
      title: '5',
      items: [
        { kind: 'section', number: '5101', path: [], etSeq: true },
        { kind: 'section', number: '5301', path: [], etSeq: true },
      ],
      setAside: { etSeq: false, note: false, lead: 'See' },
    });
  });

  it.each([
    '42 U.S.C. 1395 et seq. to 1396',
    '42 U.S.C. 1395 et seq., (a)',
    '42 U.S.C. 1395(a) et seq., (b)',
    '42 U.S.C. 1395(a) et seq.–(b)',
    '42 U.S.C. 1395 et seq. (2018), 1396 et seq.',
    '42 U.S.C. 1395 et seq. et seq., 1396',
    '42 U.S.C. 1395 ffa, 1396',
  ])('refuses invalid continuation after et seq. in %j', (input) => {
    expect(parseCitation(input).kind).toBe('unparsed');
  });

  it.each([
    '42 U.S.C. §§ 1981 to 1983',
    '42 U.S.C. §§ 1981 through 1983',
    'sections 1981 to 1983 of title 42',
    '42 U.S.C. §§ 1981 to § 1983',
  ])('reads the range %j', (input) => {
    expect(reading(input)).toEqual({
      kind: 'sections',
      title: '42',
      plural: true,
      items: [{ kind: 'range', from: '1981', to: '1983' }],
    });
  });

  it('knows a plural mark from a single one', () => {
    expect(reading('16 U.S.C. §§ 1531-44')).toMatchObject({ plural: true });
    expect(reading('16 U.S.C. § § 1531-44')).toMatchObject({ plural: true });
    expect(reading('16 U.S.C. sections 1531-44')).toMatchObject({ plural: true });
    expect(reading('16 U.S.C. § 1531-44')).toMatchObject({ plural: false });
    expect(reading('16 U.S.C. section 1531-44')).toMatchObject({ plural: false });
    expect(reading('16 U.S.C. 1531-44')).toMatchObject({ plural: false });
  });

  it.each([
    ['5 U.S.C. § 552(b)(6), (7)(C), as codified', '5 U.S.C. § 552(b)(6), (7)(C)', 'as codified'],
    // A year is an edition, and no label can go on behind it.
    ['5 U.S.C. § 552(b)(6) (2018) and (7)(C)', '5 U.S.C. § 552(b)(6)(2018)', 'and (7)(C)'],
    ['42 U.S.C. §§ 1983 to 1981', '42 U.S.C. § 1983', 'to 1981'],
    ['26 U.S.C. § 501(c)(3)-(4)-(5)', '26 U.S.C. § 501(c)(3) to (4)', '–(5)'],
    ['42 U.S.C. §§ 1981(a) to 1983', '42 U.S.C. § 1981(a)', 'to 1983'],
    ['42 U.S.C. § 1983 and Rule 12(b)(6)', '42 U.S.C. § 1983', 'and Rule 12(b)(6)'],
    ['42 U.S.C. § 1983, as codified', '42 U.S.C. § 1983', 'as codified'],
    ['42 U.S.C. ch. 21, § 1983', '42 U.S.C. ch. 21', '§ 1983'],
    ['Fed. R. Civ. P. 26-37', 'Fed. R. Civ. P. 26', '–37'],
    ['UCMJ arts. 77-134', 'UCMJ art. 77', '–134'],
  ])('says where it stopped in %j', (input, citation, tail) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'leftover', citation, tail });
  });
});

describe('lists of subdivisions', () => {
  const part = (...labels: string[]) => ({ kind: 'subdivision', isEnd: false, labels });
  const end = (...labels: string[]) => ({ ...part(...labels), isEnd: true });
  const section = (number: string, ...path: string[]) => ({ kind: 'section', number, path });

  it.each([
    '5 U.S.C. § 552(b)(6) and (7)(C)',
    '5 U.S.C. § 552(b)(6), (7)(C)',
    '5 U.S.C. § 552(b)(6); (7)(C)',
    '5 U.S.C. § 552(b)(6), or (7)(C)',
    '5 U.S.C. § 552(b)(6) & (7)(C)',
    'section 552(b)(6) and (7)(C) of title 5',
  ])('keep the labels of a later item as written: %s', (input) => {
    expect(reading(input)).toMatchObject({
      kind: 'sections',
      title: '5',
      items: [section('552', 'b', '6'), part('7', 'C')],
    });
  });

  it.each(['–', ' to ', ' through ', ' - '])('read %j between labels as a range', (joint) => {
    expect(reading(`5 U.S.C. § 552(b)(1)${joint}(9), 553(b)`)).toMatchObject({
      items: [section('552', 'b', '1'), end('9'), section('553', 'b')],
    });
  });

  it('are read in rules and articles too, with the word for them repeated or not', () => {
    const items = [section('12', 'b', '6'), part('c'), section('56', 'a')];
    for (const input of [
      'Fed. R. Civ. P. 12(b)(6), (c), and 56(a)',
      'Fed. R. Civ. P. 12(b)(6), (c), and Rule 56(a)',
      'Rules 12(b)(6), (c), and 56(a) of the Federal Rules of Civil Procedure',
    ]) {
      expect(reading(input)).toEqual({ kind: 'rules', set: 'Civil', items });
    }
    for (const input of [
      'UCMJ arts. 12(b)(6), (c), and 56(a)',
      'Articles 12(b)(6), (c), and 56(a), UCMJ',
      'art. 12(b)(6), (c), and art. 56(a) of the Uniform Code of Military Justice',
    ]) {
      expect(reading(input)).toEqual({ kind: 'articles', items });
    }
    expect(reading('Supp. R. b and C(4)')).toEqual({
      kind: 'rules',
      set: 'Admiralty',
      items: [section('B'), section('C', '4')],
    });
  });
});

describe('several citations in one text', () => {
  /** Inputs of the parts, each of which has to read the same alone. */
  function parts(input: string): string[] | string {
    const parsed = parseCitation(input);
    if (parsed.kind !== 'several') return parsed.kind;
    for (const part of parsed.parts) expect(parseCitation(part.input)).toEqual(part);
    return parsed.parts.map((part) => part.input);
  }

  it.each([
    ['42 U.S.C. § 1983 and 28 U.S.C. § 1343', ['42 U.S.C. § 1983', '28 U.S.C. § 1343']],
    ['28 U.S.C. § 1331; 28 U.S.C. § 1332', ['28 U.S.C. § 1331', '28 U.S.C. § 1332']],
    ['(28 U.S.C. § 1331); (28 U.S.C. § 1332)', ['28 U.S.C. § 1331', '28 U.S.C. § 1332']],
    [
      '42 U.S.C. § 1983 (2018) and 28 U.S.C. § 1343 note',
      ['42 U.S.C. § 1983 (2018)', '28 U.S.C. § 1343 note'],
    ],
    [
      'Clean Air Act, 42 U.S.C. § 7401 and 42 U.S.C. § 7521',
      ['Clean Air Act, 42 U.S.C. § 7401', '42 U.S.C. § 7521'],
    ],
    [
      'See 42 U.S.C. § 1983; Clean Air Act, 42 U.S.C. § 7401',
      ['See 42 U.S.C. § 1983', 'Clean Air Act, 42 U.S.C. § 7401'],
    ],
    // The name of a law, behind any other joint and in front of its own citation.
    [
      'Rule C of the Supplemental Rules & Clean Air Act, 42 U.S.C. § 7401',
      ['Rule C of the Supplemental Rules', 'Clean Air Act, 42 U.S.C. § 7401'],
    ],
    [
      'Rule C of the Supplemental Rules, Clean Air Act, 42 U.S.C. § 7401',
      ['Rule C of the Supplemental Rules', 'Clean Air Act, 42 U.S.C. § 7401'],
    ],
    [
      '28 U.S.C. §§ 1331, 1343, and the Civil Rights Act of 1964, 42 U.S.C. § 2000e',
      ['28 U.S.C. §§ 1331, 1343', 'the Civil Rights Act of 1964, 42 U.S.C. § 2000e'],
    ],
    [
      'FRAP 4 and Food, Drug, and Cosmetic Act, 21 U.S.C. § 355',
      ['FRAP 4', 'Food, Drug, and Cosmetic Act, 21 U.S.C. § 355'],
    ],
    [
      'Clean Air Act, 42 U.S.C. § 7401, Clean Water Act, 33 U.S.C. § 1251 and FRE 702',
      ['Clean Air Act, 42 U.S.C. § 7401', 'Clean Water Act, 33 U.S.C. § 1251', 'FRE 702'],
    ],
    // Read whole between semicolons, so the article only introduces the section.
    [
      'Article 120, UCMJ, 10 U.S.C. § 920; Article 134, UCMJ, 10 U.S.C. § 934',
      ['Article 120, UCMJ, 10 U.S.C. § 920', 'Article 134, UCMJ, 10 U.S.C. § 934'],
    ],
    // A number alone goes on with the list before it.
    ['42 U.S.C. § 1983; 1985; 28 U.S.C. § 1331', ['42 U.S.C. § 1983; 1985', '28 U.S.C. § 1331']],
    [
      '42 U.S.C. § 1983, § 1985, and § 552 of title 5',
      ['42 U.S.C. § 1983, § 1985', '§ 552 of title 5'],
    ],
    [
      '42 U.S.C. § 1983, Fed. R. Civ. P. 12(b)(6), (c), and 28 U.S.C. § 1331',
      ['42 U.S.C. § 1983', 'Fed. R. Civ. P. 12(b)(6), (c)', '28 U.S.C. § 1331'],
    ],
    [
      '17 C.F.R. § 240.10b-5 and 15 U.S.C. § 78j(b)',
      ['17 C.F.R. § 240.10b-5', '15 U.S.C. § 78j(b)'],
    ],
    ['42 U.S.C. § 405(g); Supp. R. Soc. Sec. 6', ['42 U.S.C. § 405(g)', 'Supp. R. Soc. Sec. 6']],
    ['Supp. R. B and Supp. R. C', ['Supp. R. B', 'Supp. R. C']],
    [
      '42 U.S.C. § 1983; Rules Governing Section 2254 Cases, Rule 4',
      ['42 U.S.C. § 1983', 'Rules Governing Section 2254 Cases, Rule 4'],
    ],
    [
      'See Fed. R. Civ. P. 12(b)(6); 28 U.S.C. § 1331',
      ['See Fed. R. Civ. P. 12(b)(6)', '28 U.S.C. § 1331'],
    ],
    [
      '42 U.S.C. § 1983; see also Fed. R. Civ. P. 12(b)(6)',
      ['42 U.S.C. § 1983', 'see also Fed. R. Civ. P. 12(b)(6)'],
    ],
    [
      '42 U.S.C. § 1983; cf. section 552 of title 5',
      ['42 U.S.C. § 1983', 'cf. section 552 of title 5'],
    ],
    [
      'See section 552 of title 5 and 28 U.S.C. § 1331',
      ['See section 552 of title 5', '28 U.S.C. § 1331'],
    ],
  ])('are read one by one: %s', (input, expected) => {
    expect(parts(input)).toEqual(expected);
  });

  it.each([
    ['Pub. L. 88-352, 42 U.S.C. § 2000e', 'sections'],
    ['Article 120, UCMJ, 10 U.S.C. § 920', 'sections'],
    ['UCMJ art. 120, 10 U.S.C. § 920', 'sections'],
    ['Occupational Safety and Health Act, 29 U.S.C. § 651', 'sections'],
    ['Reorganization Plan No. 3 of 1970, 5 U.S.C. App.', 'plan'],
    ['Supplemental Rules for Social Security Actions under 42 U.S.C. § 405(g), Rule 6', 'rule'],
    ['/us/usc/t42/s1983; /us/usc/t42/s1988', 'key'],
    ['42 U.S.C. § 1983 (see 42 U.S.C. § 1988)', 'unparsed'],
    ['42 U.S.C. § 1983; Rule 12(b)(6)', 'unparsed'],
    ['42 U.S.C. § 1983 and former 42 U.S.C. § 1973', 'unparsed'],
    ['former 42 U.S.C. § 405(g); Supp. R. 6', 'unparsed'],
    ['42 U.S.C. § 1983; notice in Federal Register', 'unparsed'],
    ['40 C.F.R. § 1 and 40 C.F.R. § 2', 'unparsed'],
    // Neither title is sure to be the one of § 1985.
    ['42 U.S.C. § 1983, section 552 of title 5, 1985', 'unparsed'],
    // A heading can cite a section of its own.
    [
      '19 U.S.C. § 1644: Application of the Federal Aviation Act and section 1518(d) of title 33',
      'unparsed',
    ],
  ])('are not found in %s', (input, kind) => {
    expect(parts(input)).toBe(kind);
  });

  it.each([
    ['42 U.S.C. § 1983 and R.S. § 1979', ['42 U.S.C. § 1983', 'R.S. § 1979']],
    ['42 U.S.C. § 1983, Rev. Stat. § 1979', ['42 U.S.C. § 1983', 'Rev. Stat. § 1979']],
    [
      '42 U.S.C. § 1983 and section 1979 of the Revised Statutes',
      ['42 U.S.C. § 1983', 'section 1979 of the Revised Statutes'],
    ],
    [
      '42 U.S.C. § 405 and Aug. 14, 1935, ch. 531, § 5',
      ['42 U.S.C. § 405', 'Aug. 14, 1935, ch. 531, § 5'],
    ],
    [
      '42 U.S.C. § 405 and section 5 of the Act of August 14, 1935, ch. 531, and 28 U.S.C. § 1331',
      ['42 U.S.C. § 405', 'section 5 of the Act of August 14, 1935, ch. 531', '28 U.S.C. § 1331'],
    ],
  ])('can be laws that have no number: %s', (input, expected) => {
    expect(parts(input)).toEqual(expected);
  });

  it.each([
    [
      '18 U.S.C. § 2: Principals; 18 U.S.C. § 3: Accessory after the fact',
      ['18 U.S.C. § 2: Principals', '18 U.S.C. § 3: Accessory after the fact'],
    ],
    [
      '18 U.S.C. § 2 - Principals, and Fed. R. Evid. 702 - Testimony by ...',
      ['18 U.S.C. § 2 - Principals', 'Fed. R. Evid. 702–Testimony by…'],
    ],
    [
      'Clean Air Act, 42 U.S.C. § 7401: Congressional findings and 18 U.S.C. § 2',
      ['Clean Air Act, 42 U.S.C. § 7401: Congressional findings', '18 U.S.C. § 2'],
    ],
    // The heading goes on behind a semicolon, and names laws there.
    [
      '16 U.S.C. § 397a: Establishment; notice in Federal Register; 18 U.S.C. § 2',
      ['16 U.S.C. § 397a: Establishment; notice in Federal Register', '18 U.S.C. § 2'],
    ],
    [
      '18 U.S.C. § 283: Repealed. Pub. L. 87-849, § 2; Pub. L. 100-180, § 822(a); 18 U.S.C. § 2',
      [
        '18 U.S.C. § 283: Repealed. Pub. L. 87-849, § 2; Pub. L. 100-180, § 822(a)',
        '18 U.S.C. § 2',
      ],
    ],
    [
      '18 U.S.C. § 2: Principals; Pub. L. 111-203; 18 U.S.C. § 3',
      ['18 U.S.C. § 2: Principals', 'Pub. L. 111-203', '18 U.S.C. § 3'],
    ],
    // Its own citation stays in it, and the next one that opens with a title ends it.
    [
      '18 U.S.C. § 2 and 19 U.S.C. § 1644: Application of an Act and section 1518(d) of title 33',
      ['18 U.S.C. § 2', '19 U.S.C. § 1644: Application of an Act and section 1518(d) of title 33'],
    ],
  ])('can have headings behind them: %s', (input, expected) => {
    expect(parts(input)).toEqual(expected);
  });

  it.each([
    // Words behind a space or a comma are not announced as a heading.
    '18 U.S.C. § 2 Principals; 18 U.S.C. § 3 Accessory after the fact',
    '42 U.S.C. § 1983, as codified; 28 U.S.C. § 1331',
    '42 U.S.C. § 1983; banana; 28 U.S.C. § 1331',
    '18 U.S.C. § 2: Principals; 17 U.S.C. banana; 18 U.S.C. § 3',
  ])('are refused whole when the words of one say nothing: %s', (input) => {
    expect(parts(input)).toBe('unparsed');
  });
});

describe('a heading behind a citation', () => {
  /** Each way to read a text, as `<citation> | <words>`. */
  const readings = (input: string) =>
    parseHeaded(input).map(({ citation, words }) => `${citation.input} | ${words}`);

  it.each([
    ['18 U.S.C. § 2: Principals', ['18 U.S.C. § 2 | Principals']],
    ['18 U.S.C. § 2. Principals', ['18 U.S.C. § 2 | Principals']],
    ['18 U.S.C. § 2 — Principals', ['18 U.S.C. § 2 | Principals']],
    ['18 U.S.C. § 2 Principals', ['18 U.S.C. § 2 | Principals']],
    ['18 U.S.C. § 2: Principals | U.S. Code | US Law | LII', ['18 U.S.C. § 2 | Principals']],
    // A dash can belong to the number, so the longest number goes first.
    [
      '42 U.S.C. § 1395w-4 - Payment for services',
      ['42 U.S.C. § 1395w–4 | Payment for services', '42 U.S.C. § 1395w | 4–Payment for services'],
    ],
    [
      '26 U.S.C. § 67 - 2-percent floor',
      ['26 U.S.C. § 67 | 2–percent floor', '26 U.S.C. § 67–2 | percent floor'],
    ],
    ['Title 5 section 552: Public information', ['Title 5 section 552 | Public information']],
    ['section 2 of title 18 - Principals', ['section 2 of title 18 | Principals']],
    [
      'See Fed. R. Evid. 702 - Testimony by Expert Witnesses',
      ['See Fed. R. Evid. 702 | Testimony by Expert Witnesses'],
    ],
    ['See section 2 of title 18: Principals', ['See section 2 of title 18 | Principals']],
    [
      'Fed. R. Civ. P. Supp. Rule G (Admiralty) - In Rem',
      [
        'Fed. R. Civ. P. Supp. Rule G (Admiralty) | In Rem',
        'Fed. R. Civ. P. Supp. Rule G | (Admiralty)–In Rem',
      ],
    ],
    ['Supp. R. G. In Rem', ['Supp. R. G | In Rem']],
    ['18 U.S.C. App. - Title 18', ['18 U.S.C. App | Title 18']],
    [
      'Pub. L. 96-456, § 4 (18 U.S.C. App.) - Discovery',
      ['Pub. L. 96–456, § 4 (18 U.S.C. App.) | Discovery'],
    ],
    [
      '42 U.S.C. § 1983 (2018) - Civil action',
      ['42 U.S.C. § 1983 (2018) | Civil action', '42 U.S.C. § 1983 | (2018)–Civil action'],
    ],
    ['42 U.S.C. § 1983:', []],
    ['42 U.S.C. § 1983 - 1985', []],
    ['Rule 702: Testimony by Expert Witnesses', []],
    ['Respect for Marriage Act: Findings', []],
    ['Pub. L. 93-112, § 504: Nondiscrimination', []],
  ])('can begin in %s', (input, expected) => {
    expect(readings(input)).toEqual(expected);
  });

  it.each([
    ['18 U.S.C. § 2: Principals', true],
    ['18 U.S.C. § 2 - Principals', true],
    ['18 U.S.C. § 2. Principals', true],
    ['18 U.S.C. § 2 Principals', false],
    ['18 U.S.C. § 2, Principals', false],
    ['18 U.S.C. § 2 - 3 and others', false],
    // Another citation is no heading.
    ['18 U.S.C. § 2: 18 U.S.C. § 3', false],
    ['15 U.S.C. § 78j(b) - 17 C.F.R. § 240.10b-5', false],
  ])('is announced by what stands before it in %s: %s', (input, isAnnounced) => {
    expect(parseHeaded(input)[0]?.isAnnounced).toBe(isAnnounced);
  });

  it.each([
    ['18 U.S.C. § 2: Principals ...', true],
    ['18 U.S.C. § 2: Principals…', true],
    ['“18 U.S.C. § 2: Principals . . .”', true],
    ['18 U.S.C. § 2: Principals ... | LII', true],
    ['18 U.S.C. § 2: Principals.', false],
    ['18 U.S.C. § 2: Principals, etc.', false],
  ])('is the start of one behind an ellipsis: %s', (input, isCut) => {
    expect(parseHeaded(input)[0]?.isCut).toBe(isCut);
  });

  it.each([
    ['42 U.S.C. § 1983 | LII', 'sections'],
    ['42 U.S.C. § 1983 | U.S. Code | US Law', 'sections'],
    ['42 U.S.C. § 1983…', 'sections'],
    // A bar with another provision behind it is no name of a site.
    ['42 U.S.C. § 1983 | 42 U.S.C. § 1988', 'unparsed'],
    ['42 U.S.C. § 1983 | § 1988', 'unparsed'],
    ['42 U.S.C. § 1983 | 1988', 'unparsed'],
    ['42 U.S.C. § 1983 | Pub. L. 104-317', 'unparsed'],
    ['5 U.S.C. § 552(b)(6) | (b)(7)', 'unparsed'],
  ])('leaves off the name of a site and nothing else: %s', (input, kind) => {
    expect(parseCitation(input).kind).toBe(kind);
  });
});

describe('what is set aside', () => {
  it('is named after a key too, since the rest of a range can hold keys', () => {
    expect(parseCitation('/us/usc/t28/s1932~2 (2018) note')).toMatchObject({
      kind: 'key',
      key: '/us/usc/t28/s1932~2',
      setAside: { etSeq: false, note: true, edition: '(2018)' },
    });
  });

  it.each([
    ['42 U.S.C. § 1983 (2018)', { ...NOTHING, edition: '(2018)' }],
    ['42 U.S.C. § 1983 (2018 ed.)', { ...NOTHING, edition: '(2018 ed.)' }],
    ['42 U.S.C. § 1983 (Supp. IV)', { ...NOTHING, edition: '(Supp. IV)' }],
    ['42 U.S.C. § 1983 (2018 & Supp. IV 2022)', { ...NOTHING, edition: '(2018 & Supp. IV 2022)' }],
    ['42 U.S.C.A. § 1983 (West 2020)', { ...NOTHING, edition: '(West 2020)' }],
    ['42 U.S.C.A. § 1983 (West)', { ...NOTHING, edition: '(West)' }],
    ['42 U.S.C. § 1983 (1925)', { ...NOTHING, edition: '(1925)' }],
    ['42 U.S.C. § 1983 (2099)', { ...NOTHING, edition: '(2099)' }],
    ['42 U.S.C. § 1983 et seq.', { ...NOTHING, etSeq: true }],
    ['42 U.S.C. § 1983, et seq.', { ...NOTHING, etSeq: true }],
    ['42 U.S.C. § 1983 note', { ...NOTHING, note: true }],
    ['42 U.S.C. § 1983 note (2018)', { etSeq: false, note: true, edition: '(2018)' }],
    ['42 U.S.C. § 1983 (2018) note', { etSeq: false, note: true, edition: '(2018)' }],
    ['42 U.S.C. § 1983 et seq. (2018)', { etSeq: true, note: false, edition: '(2018)' }],
  ])('is named and does not change the section in %j', (input, setAside) => {
    const parsed = parseCitation(input);
    expect(parsed.setAside).toEqual(setAside);
    expect(reading(input)).toEqual(sections('42', false, '1983'));
  });

  it.each([
    ['a year before the first edition', '42 U.S.C. § 1983 (1924)', '1924'],
    ['a year after 2099', '42 U.S.C. § 1983 (2100)', '2100'],
    ['a year against the number', '42 U.S.C. § 1983(2018)', '2018'],
  ])('does not take %s for an edition', (_what, input, label) => {
    expect(parseCitation(input).setAside).toEqual(NOTHING);
    expect(reading(input)).toEqual(sections('42', false, ['1983', label]));
  });
});

describe('links', () => {
  it.each([
    [
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42-section1395w-4&num=0&edition=prelim',
    ],
    ['https://uscode.house.gov/view.xhtml?req=granuleid%3AUSC-prelim-title42-section1395w-4'],
    ['https://uscode.house.gov/view.xhtml?req=(title:42 section:1395w-4 edition:prelim)'],
    ['https://uscode.house.gov/view.xhtml?req=(title:42%20section:1395w-4%20edition:prelim)'],
    ['http://uscode.house.gov/view.xhtml?req=(title:42+section:1395w-4+edition:prelim)&f=treesort'],
    ['https://www.law.cornell.edu/uscode/text/42/1395w-4'],
    ['law.cornell.edu/uscode/text/42/1395w-4'],
    ['www.law.cornell.edu/uscode/text/42/1395w-4'],
    ['uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42-section1395w-4&num=0'],
    ['https://www.govinfo.gov/link/uscode/42/1395w-4'],
    ['govinfo.gov/link/uscode/42/1395w-4?link-type=html&year=mostrecent'],
  ])('lead to the section in %s', (input) => {
    expect(reading(input)).toEqual(sections('42', false, '1395w–4'));
  });

  it('keep the path of the official site as it is', () => {
    expect(reading('https://uscode.house.gov/us/usc/t28/s1932-1/')).toEqual({
      kind: 'url',
      path: '/us/usc/t28/s1932-1/',
    });
    expect(reading('https://uscode.house.gov/us/usc/t28/s1932-1')).toEqual({
      kind: 'url',
      path: '/us/usc/t28/s1932-1/',
    });
  });

  it.each([
    ['https://www.law.cornell.edu/uscode/text/42', { kind: 'title', title: '42' }],
    [
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42&num=0&edition=prelim',
      { kind: 'title', title: '42' },
    ],
    [
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title28a&num=0&edition=prelim',
      { kind: 'appendix', title: '28a', path: [] },
    ],
  ])('lead to a whole title in %s', (input, expected) => {
    expect(reading(input)).toEqual(expected);
  });

  it('name the edition that an archived page holds', () => {
    const input =
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-2018-title05-section552&num=0';
    expect(parseCitation(input).setAside).toEqual({ ...NOTHING, edition: '(2018)' });
    expect(reading(input)).toEqual(sections('5', false, '552'));
  });

  it.each([
    'https://example.com/us/usc/t42/s1983',
    'https://uscode.house.gov/browse.xhtml',
    'https://www.law.cornell.edu/uscode/text/42/chapter-21',
    'https://uscode.house.gov.example.com/us/usc/t42/s1983/',
    'https://uscode.house.gov/%zz',
    'https://',
  ])('are not read from %s', (input) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'unknown_form' });
  });
});

describe('a link', () => {
  const PAGE = 'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42-section1983';

  it.each([
    [`${PAGE}; 42 U.S.C. § 1988`, '42 U.S.C. § 1988'],
    [`${PAGE} and 42 U.S.C. § 1988`, '42 U.S.C. § 1988'],
    [`${PAGE}\n${PAGE}`, PAGE],
  ])('is never divided, and refused with another provision behind it: %s', (input, tail) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'leftover', citation: PAGE, tail });
  });

  it.each([
    `${PAGE};edition=prelim`,
    `${PAGE}&hl=this and that`,
    `${PAGE}; and more`,
    'https://uscode.house.gov/view.xhtml?req=(title:42 section:1983 and edition:prelim); x',
  ])('is one address with a semicolon or a word in it: %s', (input) => {
    expect(reading(input)).toEqual(sections('42', false, '1983'));
  });
});

describe('everything that is not a section', () => {
  it.each([
    ['42 U.S.C.', { kind: 'title', title: '42' }],
    ['Title 42', { kind: 'title', title: '42' }],
    ['Title 42, United States Code', { kind: 'title', title: '42' }],
    ['42 U.S.C. ch. 21', { kind: 'chapter', title: '42', chapter: '21' }],
    ['42 U.S.C. chapter 21', { kind: 'chapter', title: '42', chapter: '21' }],
    ['Title 42, chapter 21', { kind: 'chapter', title: '42', chapter: '21' }],
    ['chapter 21 of title 42', { kind: 'chapter', title: '42', chapter: '21' }],
    ['15 U.S.C. ch. 2B-1', { kind: 'chapter', title: '15', chapter: '2B–1' }],
    ['5 U.S.C. App.', { kind: 'appendix', title: '5a', path: [] }],
    ['5a', { kind: 'appendix', title: '5a', path: [] }],
    ['Title 50 Appendix', { kind: 'appendix', title: '50a', path: [] }],
    ['18 U.S.C. App. 3', { kind: 'appendix', title: '18a', path: [], item: 3 }],
    ['18 U.S.C. App. III', { kind: 'appendix', title: '18a', path: [], item: 3 }],
    ['18 U.S.C. App. 3 § 4', { kind: 'appendix', title: '18a', path: [], item: 3, section: '4' }],
    ['18 U.S.C. App. II, § 2', { kind: 'appendix', title: '18a', path: [], item: 2, section: '2' }],
    ['18 U.S.C. App. § 1202', { kind: 'appendix', title: '18a', path: [], section: '1202' }],
    ['50 U.S.C. App. 2401', { kind: 'appendix', title: '50a', path: [], section: '2401' }],
    ['Reorganization Plan No. 2 of 1970', { kind: 'plan', number: 2, year: '1970' }],
    ['Reorganization Plan No. III of 1940', { kind: 'plan', number: 3, year: '1940' }],
    ['Reorg. Plan No. 3 of 1970', { kind: 'plan', number: 3, year: '1970' }],
    [
      'Pub. L. 96–456, § 6(a) (18 U.S.C. App.)',
      { kind: 'appendix_act', title: '18a', law: '96-456', section: '6', path: ['a'] },
    ],
    ['/us/usc/t42/s1983', { kind: 'key', key: '/us/usc/t42/s1983' }],
    ['/us/usc/t42/s1983/', { kind: 'key', key: '/us/usc/t42/s1983' }],
    ['/us/usc/t42/s1395w-4/c', { kind: 'key', key: '/us/usc/t42/s1395w–4/c' }],
    ['/us/usc/t42/s3 /us/usc/t42/s4', { kind: 'key', key: '/us/usc/t42/s3 /us/usc/t42/s4' }],
  ])('reads %j', (input, expected) => {
    expect(reading(input)).toEqual(expected);
  });

  it.each([
    '40 C.F.R. § 122.26',
    '40 CFR 122.26',
    '17 C.F.R. § 240.10b-5',
    '91 Fed. Reg. 1234',
    'title 40, Code of Federal Regulations, section 122.26',
  ])('knows %j for a regulation', (input) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'regulation' });
  });

  it.each([
    'Pub. L. 93-112, § 504',
    'section 504 of Public Law 93-112',
    'June 6, 1934, ch. 404, § 10(b)',
    'section 10 of the Act of June 6, 1934, ch. 404',
  ])('knows %j for a section of a law', (input) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'law' });
  });

  it.each([
    ['Pub. L. 93-112', 'Pub. L. 93–112'],
    ['Pub. L. 93-112 (1973)', 'Pub. L. 93–112'],
    ['/us/pl/93/112', 'Pub. L. 93–112'],
    ['/us/act/1934-06-06/ch404', 'June 6, 1934, ch. 404'],
    ['title IX of Public Law 92-318', 'Pub. L. 92–318'],
    // The last period is a part of the name.
    ['R.S.', 'R.S.'],
    ['Rev. Stat.', 'R.S.'],
  ])('knows %j for a whole law', (input, wholeLaw) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'law', wholeLaw });
  });

  it.each([
    ['§ 1983', '1983'],
    ['1983', '1983'],
    ['section 501(c)(3)', '501(c)(3)'],
    ['§§ 1981, 1983', '1981'],
  ])('asks for the title of %j', (input, number) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'no_title', number });
  });

  it.each(['Bankruptcy Code § 362(a)', 'section 362(a) of the Bankruptcy Code', '11USC362(a)'])(
    'reads %j as title 11',
    (input) => {
      expect(reading(input)).toEqual({
        kind: 'sections',
        items: [{ kind: 'section', number: '362', path: ['a'] }],
        plural: false,
        title: '11',
      });
    },
  );

  it('asks for the set of a rule that names none', () => {
    expect(reading('Rule 12(b)(6)')).toEqual({
      kind: 'unparsed',
      reason: 'no_rule_set',
      rule: '12(b)(6)',
    });
  });

  it.each([
    'Respect for Marriage Act',
    '',
    '   ',
    '§',
    // A regulation of the SEC.
    'Rule 10b-5',
    'USC',
  ])('does not guess at %j', (input) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'unknown_form' });
  });
});

describe('court rules', () => {
  const rule = (set: string, number: string, ...path: string[]) => ({
    kind: 'rule',
    set,
    rule: number,
    path,
  });

  it.each([
    ['Fed. R. Civ. P. 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['Fed.R.Civ.P. 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['FRCP 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['F.R.C.P. 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['Federal Rules of Civil Procedure 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['Federal Rule of Civil Procedure 12(b)(6)', rule('Civil', '12', 'b', '6')],
    ['Rule 12(b)(6) of the Federal Rules of Civil Procedure', rule('Civil', '12', 'b', '6')],
    ['Fed. R. Civ. P. 5.2', rule('Civil', '5.2')],
    ['Fed. R. Civ. P. 5.', rule('Civil', '5')],
    ['Fed. R. Crim. P. 11(b)', rule('Crim', '11', 'b')],
    ['FRCrP 11(b)', rule('Crim', '11', 'b')],
    ['Federal Rules of Criminal Procedure 11(b)', rule('Crim', '11', 'b')],
    ['Fed. R. Evid. 702', rule('Evid', '702')],
    ['FRE 702', rule('Evid', '702')],
    ['Federal Rule of Evidence 702', rule('Evid', '702')],
    ['Fed. R. App. P. 4', rule('App', '4')],
    ['FRAP 4', rule('App', '4')],
    ['Federal Rules of Appellate Procedure 4', rule('App', '4')],
    ['Fed. R. Bankr. P. 7012(b)', rule('Bankr', '7012', 'b')],
    ['FRBP 7012(b)', rule('Bankr', '7012', 'b')],
    ['Federal Rules of Bankruptcy Procedure 7012(b)', rule('Bankr', '7012', 'b')],
  ])('reads %j', (input, expected) => {
    expect(reading(input)).toEqual(expected);
  });

  it.each([
    'Supplemental Rule 6',
    'Supp. R. 6',
    'Supp. R. Soc. Sec. 6',
    'Social Security Supplemental Rule 6',
    'Social Security Rule 6',
    'Supplemental Rules for Social Security Actions 6',
    'Rule 6 of the Supplemental Rules for Social Security Actions',
    'Fed. R. Civ. P. Supp. R. 6',
    'Fed. R. Civ. P. Supp. Rule 6 (Social Security)',
  ])('reads %j as a Social Security rule', (input) => {
    expect(reading(input)).toEqual(rule('SocialSecurity', '6'));
  });

  it.each([
    'Supplemental Rule E(4)(f)',
    'Supp. R. E(4)(f)',
    'Fed. R. Civ. P. Supp. R. E(4)(f)',
    'Fed. R. Civ. P. E(4)(f)',
    'Admiralty Rule E(4)(f)',
    'Supplemental Admiralty Rule E(4)(f)',
    'Rule E(4)(f) of the Supplemental Rules for Admiralty or Maritime Claims and Asset Forfeiture Actions',
    'Supplemental Rules for Admiralty or Maritime Claims and Asset Forfeiture Actions, Rule E(4)(f)',
    'Supplemental Rules for Admiralty or Maritime Claims and Asset Forfeiture Actions E(4)(f)',
    'Supplemental Rules for Admiralty or Maritime Claims and Asset Forfeiture Actions, E(4)(f)',
    'Supplemental Rules for Admiralty or Maritime Claims E(4)(f)',
  ])('reads %j as an admiralty rule', (input) => {
    expect(reading(input)).toEqual(rule('Admiralty', 'E', '4', 'f'));
  });

  it('takes a numbered civil rule for a civil rule and never a supplemental one', () => {
    expect(reading('Fed. R. Civ. P. 5')).toEqual(rule('Civil', '5'));
    expect(reading('FRCP 6')).toEqual(rule('Civil', '6'));
  });

  it.each([
    'former Supp. R. Soc. Sec. 6',
    'former Supplemental Rule E(4)(f)',
    'not Supp. R. Soc. Sec. 6',
    'under Supp. R. Soc. Sec. 6',
    'former Rule 6 of the Supplemental Rules for Social Security Actions',
    'and Supp. R. 6',
    'Supp. former R. 6',
  ])('refuses non-prefix words before supplemental rules: %j', (input) => {
    expect(parseCitation(input).kind).toBe('unparsed');
  });
});

describe('leading signals before every form', () => {
  it.each([
    ['See section 552 of title 5', 'sections', 'See'],
    ['See Title 5 section 552', 'sections', 'See'],
    ['See I.R.C. § 501(c)(3)', 'sections', 'See'],
    ['See Bankruptcy Code § 362(a)', 'sections', 'See'],
    ['See Fed. R. Civ. P. 12(b)(6)', 'rule', 'See'],
    ['Cf. Fed. R. Evid. 702', 'rule', 'Cf.'],
    ['See FRCP 12(b)(6)', 'rule', 'See'],
    ['See Rule 12(b)(6) of the Federal Rules of Civil Procedure', 'rule', 'See'],
    ['See Fed. R. Civ. P. 12(b)(6), 12(c)', 'rules', 'See'],
    ["See Fed. R. Evid. 702 advisory committee's note to 2000 amendment", 'rule', 'See'],
    ['See Supp. R. Soc. Sec. 6', 'rule', 'See'],
    ['See Supplemental Rule E(4)(f)', 'rule', 'See'],
    ['See Rule 6 of the Supplemental Rules for Social Security Actions', 'rule', 'See'],
    ['See UCMJ art. 120', 'articles', 'See'],
    ['See Articles 133 and 134, UCMJ', 'articles', 'See'],
    ['See Reorg. Plan No. 2 of 1970', 'plan', 'See'],
    ['See 18 U.S.C. App. 3 § 4', 'appendix', 'See'],
    ['See Pub. L. 96-456, § 4 (18 U.S.C. App.)', 'appendix_act', 'See'],
    ['See 42 U.S.C. ch. 21', 'chapter', 'See'],
    ['See chapter 21 of title 42', 'chapter', 'See'],
    ['See Title 42', 'title', 'See'],
    ['See 42 U.S.C.', 'title', 'See'],
    ['See /us/usc/t42/s1983', 'key', 'See'],
    ['See https://uscode.house.gov/us/usc/t42/s1983/', 'url', 'See'],
    ['See 28 U.S.C. foll. § 2254', 'habeas_rule', 'See'],
    ['See Rule 11 of the Rules Governing Section 2255 Proceedings', 'habeas_rule', 'See'],
    ['see also Fed. R. Civ. P. 12(b)(6)', 'rule', 'see also'],
    ['see generally section 552 of title 5', 'sections', 'see generally'],
    ['See, e.g., Fed. R. Evid. 702', 'rule', 'See, e.g.'],
    ['but see Fed. R. Civ. P. 12(b)(6)', 'rule', 'but see'],
    ['but see also Title 5 section 552', 'sections', 'but see also'],
    ['but see generally I.R.C. § 501(c)(3)', 'sections', 'but see generally'],
    ['but see, e.g., UCMJ art. 120', 'articles', 'but see, e.g.'],
    ['accord section 552 of title 5', 'sections', 'accord'],
  ])('sets aside the signal in %j', (input, kind, lead) => {
    const parsed = parseCitation(input);
    expect(parsed.kind).toBe(kind);
    expect(parsed.setAside.lead).toBe(lead);
  });

  it('sets aside both signal and law name in See Clean Air Act, 42 U.S.C. § 7401', () => {
    const parsed = parseCitation('See Clean Air Act, 42 U.S.C. § 7401');
    expect(parsed).toMatchObject({
      kind: 'sections',
      title: '42',
      items: [{ kind: 'section', number: '7401', path: [] }],
      setAside: { etSeq: false, note: false, signal: 'See', lead: 'Clean Air Act' },
    });
  });

  it.each([
    ['Social Security Act, section 402 of title 42', 'unknown_form'],
    ['former 42 U.S.C. § 1973', 'lead'],
    ['former Fed. R. Civ. P. 12(b)(6)', 'unknown_form'],
    ['former section 552 of title 5', 'unknown_form'],
    ['under Fed. R. Evid. 702, 28 U.S.C. § 1331', 'lead'],
    ['as defined in section 1292 of title 33', 'unknown_form'],
    ['See 40 C.F.R. § 122.26', 'regulation'],
    ['See', 'unknown_form'],
    ['Cf.', 'unknown_form'],
    ['Accord', 'unknown_form'],
    ['See See 42 U.S.C. § 1983', 'lead'],
    ['See (42 U.S.C. § 1983)', 'lead'],
    ['See former 42 U.S.C. § 1973', 'lead'],
  ])('keeps refusing %j as %s', (input, reason) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'unparsed', reason, setAside: NOTHING });
  });
});
