/**
 * @fileoverview Tests for links to govinfo.gov and law.cornell.edu, and for the part of a link after
 * the `#`.
 * @module tests/services/us-code/citation/code-url.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

const NOTHING = { etSeq: false, note: false };
const { lookup } = buildIndex(CODE);

function read(input: string) {
  const { input: given, setAside, ...reading } = parseCitation(input);
  expect(given).toBe(input);
  return { reading, setAside };
}

const section = (title: string, number: string, ...path: string[]) => ({
  kind: 'sections',
  title,
  plural: false,
  items: [{ kind: 'section', number, path }],
});
const rule = (set: string, number: string, ...path: string[]) => ({
  kind: 'rule',
  set,
  rule: number,
  path,
});
const UNKNOWN = { kind: 'unparsed', reason: 'unknown_form' };

const PKG = 'https://www.govinfo.gov/content/pkg';

describe('govinfo.gov', () => {
  it.each([
    ['https://www.govinfo.gov/link/uscode/42/1983', section('42', '1983'), NOTHING],
    ['https://www.govinfo.gov/link/uscode/42/1983/', section('42', '1983'), NOTHING],
    [
      'https://www.govinfo.gov/link/uscode/42/1983?year=2018&link-type=pdf',
      section('42', '1983'),
      { ...NOTHING, edition: '(2018)' },
    ],
    [
      'https://www.govinfo.gov/link/uscode/18/2?type=uscappendix',
      { kind: 'appendix', title: '18a', section: '2', path: [] },
      NOTHING,
    ],
  ])('names a section in a link that finds the newest page: %s', (input, reading, setAside) => {
    expect(read(input)).toEqual({ reading, setAside });
  });

  it.each([
    [
      `${PKG}/USCODE-2022-title42/html/USCODE-2022-title42-chap21-subchapI-sec1983.htm`,
      section('42', '1983'),
      '(2022)',
    ],
    [
      `${PKG}/USCODE-2011-title42/pdf/USCODE-2011-title42-chap7-subchapXVIII-partB-sec1395w-4.pdf`,
      section('42', '1395w–4'),
      '(2011)',
    ],
    [
      'https://www.govinfo.gov/app/details/USCODE-2010-title26/USCODE-2010-title26-subtitleA-chap1-subchapF-partI-sec501',
      section('26', '501'),
      '(2010)',
    ],
    [
      `${PKG}/USCODE-2010-title18/html/USCODE-2010-title18-app-classifie-sec4.htm`,
      { kind: 'appendix', title: '18a', section: '4', path: [] },
      '(2010)',
    ],
  ])('names the section and the edition of a page: %s', (input, reading, edition) => {
    expect(read(input)).toEqual({ reading, setAside: { ...NOTHING, edition } });
  });

  it.each([
    'https://www.govinfo.gov/',
    'https://www.govinfo.gov/link/uscode/42',
    'https://www.govinfo.gov/link/uscode/42/chapter-21',
    'https://www.govinfo.gov/link/plaw/111/203',
    'https://www.govinfo.gov/link/cfr/42/1983',
    'https://example.com/link/uscode/42/1983',
    'https://www.govinfo.gov.example.com/link/uscode/42/1983',
    // A chapter, a title, a note, the second of two sections, and a rule, whose set is not named.
    `${PKG}/USCODE-2022-title42/html/USCODE-2022-title42-chap21.htm`,
    `${PKG}/USCODE-2022-title42/pdf/USCODE-2022-title42.pdf`,
    `${PKG}/USCODE-2022-title42/html/USCODE-2022-title42-chap21-subchapI-sec1983-note.htm`,
    `${PKG}/USCODE-2011-title28/html/USCODE-2011-title28-partV-chap123-sec1932-dup1.htm`,
    `${PKG}/USCODE-2009-title28/html/USCODE-2009-title28-app-federalru-dup1-rule12.htm`,
    `${PKG}/PLAW-111publ203/html/PLAW-111publ203.htm`,
  ])('is not read for anything else: %s', (input) => {
    expect(read(input)).toEqual({ reading: UNKNOWN, setAside: NOTHING });
  });
});

describe('rules at law.cornell.edu', () => {
  it.each([
    ['https://www.law.cornell.edu/rules/frcp/rule_12', rule('Civil', '12')],
    ['https://www.law.cornell.edu/rules/frcp/rule_5.2', rule('Civil', '5.2')],
    ['law.cornell.edu/rules/frcp/rule_71.1/', rule('Civil', '71.1')],
    ['https://www.law.cornell.edu/rules/frcp/rule_b', rule('Admiralty', 'B')],
    ['https://www.law.cornell.edu/rules/fre/rule_702', rule('Evid', '702')],
    ['https://www.law.cornell.edu/rules/frap/rule_4', rule('App', '4')],
    ['https://www.law.cornell.edu/rules/frcrmp/rule_11', rule('Crim', '11')],
    ['https://www.law.cornell.edu/rules/frbp/rule_7012', rule('Bankr', '7012')],
    ['https://www.law.cornell.edu/rules/frcp/rule_12#rule_12_b_6', rule('Civil', '12', 'b', '6')],
    ['https://www.law.cornell.edu/rules/frcp/rule_12#rule_12', rule('Civil', '12')],
  ])('are read from %s', (input, reading) => {
    expect(read(input)).toEqual({ reading, setAside: NOTHING });
  });

  it.each([
    'https://www.law.cornell.edu/rules/frcp',
    'https://www.law.cornell.edu/rules/frcp/title_iii',
    'https://www.law.cornell.edu/rules/frcp/rule_12_b',
    'https://www.law.cornell.edu/rules/supct/rule_10',
    'https://www.law.cornell.edu/rules/fre/rule_b',
    'https://www.law.cornell.edu/cfr/text/28/35.101',
  ])('are not read from %s', (input) => {
    expect(read(input).reading).toEqual(UNKNOWN);
  });

  it('lead to the rule', () => {
    const [result] = resolveCitations(
      ['https://www.law.cornell.edu/rules/frcp/rule_12#rule_12_b_6'],
      lookup,
      25,
    ).results;
    expect(result?.units[0]?.subdivision?.key).toBe('/us/usc/t28a/courtRules/Civil/rule12/b/6');
  });
});

describe('the part of a link after the #', () => {
  it.each([
    ['https://www.law.cornell.edu/uscode/text/26/501#c_3', section('26', '501', 'c', '3')],
    ['https://www.law.cornell.edu/uscode/text/26/501?x=1#c_3', section('26', '501', 'c', '3')],
    [
      'https://www.law.cornell.edu/uscode/text/42/1396a#a_10_A_ii_XIII',
      section('42', '1396a', 'a', '10', 'A', 'ii', 'XIII'),
    ],
    [
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section501&num=0&edition=prelim#substructure-location_c_3',
      section('26', '501', 'c', '3'),
    ],
    ['https://www.law.cornell.edu/uscode/text/26/501#', section('26', '501')],
  ])('selects a subdivision: %s', (input, reading) => {
    expect(read(input)).toEqual({ reading, setAside: NOTHING });
  });

  it.each([
    ['https://www.law.cornell.edu/uscode/text/26/501#tab_default_1', '#tab_default_1'],
    ['https://www.law.cornell.edu/uscode/text/26/501#fn002191', '#fn002191'],
    [
      'https://www.law.cornell.edu/uscode/text/26/501#:~:text=Corporations%20organized',
      '#:~:text=Corporations organized',
    ],
    [
      'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section501&num=0#miscellaneous-note',
      '#miscellaneous-note',
    ],
  ])('is named when it selects nothing: %s', (input, words) => {
    expect(read(input)).toEqual({
      reading: section('26', '501'),
      setAside: { ...NOTHING, words: [words] },
    });
  });

  it('is named on a page without subdivisions', () => {
    expect(read('https://www.law.cornell.edu/uscode/text/42#c_3')).toEqual({
      reading: { kind: 'title', title: '42' },
      setAside: { ...NOTHING, words: ['#c_3'] },
    });
    expect(read('https://uscode.house.gov/us/usc/t28/s1932-1/#c_3')).toEqual({
      reading: { kind: 'url', path: '/us/usc/t28/s1932-1/' },
      setAside: { ...NOTHING, words: ['#c_3'] },
    });
  });

  it('leads to the subdivision, or says that there is none', () => {
    const answer = (input: string) => {
      const [result] = resolveCitations([input], lookup, 25).results;
      const [found] = result?.units ?? [];
      return [result?.outcome, found?.subdivision?.key ?? found?.unit.key, result?.guidance];
    };
    expect(answer('https://www.law.cornell.edu/uscode/text/26/501#c_3')).toEqual([
      'found',
      '/us/usc/t26/s501/c/3',
      undefined,
    ]);
    expect(answer('https://www.law.cornell.edu/uscode/text/26/501#c_99')).toEqual([
      'subdivision_not_found',
      '/us/usc/t26/s501/c',
      '26 U.S.C. § 501 has no (c)(99). (c) contains (1)…(29).',
    ]);
    expect(answer('https://www.law.cornell.edu/uscode/text/26/501#tab_default_1')).toEqual([
      'found',
      '/us/usc/t26/s501',
      '"#tab_default_1" was set aside. The text is current through the release point.',
    ]);
  });
});

describe('punctuation around a link', () => {
  it.each([
    'https://www.law.cornell.edu/uscode/text/42/1983.',
    'https://www.law.cornell.edu/uscode/text/42/1983,',
    '<https://www.law.cornell.edu/uscode/text/42/1983>',
    '<https://www.law.cornell.edu/uscode/text/42/1983>.',
  ])('is not part of it: %s', (input) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'sections', input, setAside: NOTHING });
  });
});

describe('an address without a scheme', () => {
  it.each([
    'law.cornell.edu/uscode/text/42/1983',
    'www.law.cornell.edu/uscode/text/42/1983',
    'uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42-section1983',
    'www.govinfo.gov/link/uscode/42/1983',
    '  LAW.CORNELL.EDU/uscode/text/42/1983  ',
  ])('is a link when it is one of these sites: %s', (input) => {
    expect(read(input)).toEqual({ reading: section('42', '1983'), setAside: NOTHING });
  });

  it.each(['example.com/uscode/text/42/1983', 'law.cornell.edu.example.com/uscode/text/42/1983'])(
    'is not one on any other: %s',
    (input) => {
      expect(read(input).reading).toEqual(UNKNOWN);
    },
  );
});
