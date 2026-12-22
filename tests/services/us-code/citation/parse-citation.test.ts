/**
 * @fileoverview Tests for what a citation is read as, before any data is looked at.
 * @module tests/services/us-code/citation/parse-citation.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';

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
    ['5 U.S.C. § 552(b)(6), (7)(C)', '5 U.S.C. § 552(b)(6)', '(7)(C)'],
    ['42 U.S.C. §§ 1983 to 1981', '42 U.S.C. § 1983', 'to 1981'],
    ['26 U.S.C. § 501(c)(3)-(4)', '26 U.S.C. § 501(c)(3)', '–(4)'],
    ['42 U.S.C. §§ 1981(a) to 1983', '42 U.S.C. § 1981(a)', 'to 1983'],
    ['42 U.S.C. § 1983 and 28 U.S.C. § 1343', '42 U.S.C. § 1983', 'and 28 U.S.C. § 1343'],
    ['42 U.S.C. § 1983, as codified', '42 U.S.C. § 1983', 'as codified'],
    ['42 U.S.C. ch. 21, § 1983', '42 U.S.C. ch. 21', '§ 1983'],
    ['Fed. R. Civ. P. 12(b)(6) and 12(c)', 'Fed. R. Civ. P. 12(b)(6)', 'and 12(c)'],
  ])('says where it stopped in %j', (input, citation, tail) => {
    expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'leftover', citation, tail });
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
    ['/us/pl/93/112', '/us/pl/93/112'],
    ['/us/act/1934-06-06/ch404', '/us/act/1934–06–06/ch404'],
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

  it.each(['Respect for Marriage Act', '', '   ', '§', 'Rule 12(b)(6)', 'See 42 U.S.C. § 1983'])(
    'does not guess at %j',
    (input) => {
      expect(reading(input)).toEqual({ kind: 'unparsed', reason: 'unknown_form' });
    },
  );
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
});
