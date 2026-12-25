/**
 * @fileoverview Tests for which provision a citation leads to. The provisions are cut from OLRC's
 * XML, and each expected key and label was read there.
 * @module tests/services/us-code/citation/resolve-citation.test
 */

import { describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import {
  buildIndex,
  type FixturePart,
  type FixtureUnit,
} from '../../../helpers/citation-lookup.js';

const { lookup } = buildIndex(CODE);

/** Answers as `<outcome> <key of what is returned> …`, one string for each. */
function answers(input: string): string[] {
  return resolveCitations([input], lookup, 25).results.map(({ outcome, units }) =>
    [outcome, ...units.map(({ subdivision, unit }) => subdivision?.key ?? unit.key)].join(' '),
  );
}

function only(input: string) {
  const { deferred, results } = resolveCitations([input], lookup, 25);
  expect(deferred).toEqual([]);
  expect(results).toHaveLength(1);
  const [result] = results;
  if (!result) throw new Error('unreachable');
  return result;
}

describe('a section', () => {
  it.each([
    '42 U.S.C. § 1983',
    '42 USC 1983',
    '42 U. S. C. 1983',
    '42 U.S.C.A. § 1983 (2018)',
    '42 U.S. Code § 1983',
    'section 1983 of title 42, United States Code',
    'Title 42, United States Code, Section 1983',
    '42 U.S.C. § 1983 (2018 & Supp. IV 2022)',
    'https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title42-section1983&num=0&edition=prelim',
    'https://uscode.house.gov/us/usc/t42/s1983/',
    'https://www.law.cornell.edu/uscode/text/42/1983',
    '/us/usc/t42/s1983',
    '(42USC1983)',
    '(42 U.S.C. § 1983)',
    '42 U.S.C. § 1983 | U.S. Code | Legal Information Institute',
  ])('is found from %j', (input) => {
    expect(answers(input)).toEqual(['found /us/usc/t42/s1983']);
  });

  it.each([
    ['Title 5 section 552', '/us/usc/t5/s552'],
    ['25 U.S.C. § 1', '/us/usc/t25/s1'],
    ['50 U.S.C. § 3024 note', '/us/usc/t50/s3024'],
    ['42 U.S.C. § 4321 et seq.', '/us/usc/t42/s4321'],
    ['18 U.S.C.A. § 1001 (West 2020)', '/us/usc/t18/s1001'],
    ['18 usc 2252a', '/us/usc/t18/s2252A'],
    ['42 U.S.C. § 1981A', '/us/usc/t42/s1981a'],
  ])('is found from %j', (input, key) => {
    expect(answers(input)).toEqual([`found ${key}`]);
  });

  it('is told what the unit is, and that its number matched', () => {
    expect(only('25 U.S.C. § 1').units).toEqual([
      {
        matchedBy: 'number',
        unit: expect.objectContaining({
          citation: '25 U.S.C. § 1',
          heading: 'Commissioner of Indian Affairs',
          identifier: '/us/usc/t25/s1',
          kind: 'section',
          status: 'current',
          title: '25',
        }),
      },
    ]);
  });

  it('keeps the status OLRC gives it', () => {
    const { outcome, units } = only('10 U.S.C. § 929a');
    expect(outcome).toBe('found');
    expect(units[0]?.unit).toMatchObject({ key: '/us/usc/t10/s929a', status: 'unknown' });
  });
});

describe('what stands behind a bar', () => {
  it.each([
    '42 U.S.C. ch. 21 | subchapter XVIII',
    '42 U.S.C. ch. 21 | Part A',
    '42 U.S.C. § 1983 | App. III',
    'Fed. R. Civ. P. 5 | Social Security',
  ])('is not left off when it can say which provision is meant: %s', (input) => {
    expect(only(input)).toMatchObject({ outcome: 'unparsed', units: [] });
  });
});

describe('a subdivision', () => {
  it.each([
    ['section 552(a)(4)(B) of title 5', '/us/usc/t5/s552/a/4/B'],
    ['26 USC § 501(c)(3)', '/us/usc/t26/s501/c/3'],
    ['I.R.C. § 501(c)(3)', '/us/usc/t26/s501/c/3'],
    ['26 U.S.C. § 501(C)(3)', '/us/usc/t26/s501/c/3'],
    ['42 U.S.C. § 1395w-4(c)(2)', '/us/usc/t42/s1395w–4/c/2'],
    ['42 U.S.C. § 1395w\u20144(c)(2)', '/us/usc/t42/s1395w–4/c/2'],
    ['18 usc 2252a(a)(1)', '/us/usc/t18/s2252A/a/1'],
    ['42 U.S.C. 1396a(a)(10)(A)(ii)(XIII)', '/us/usc/t42/s1396a/a/10/A/ii/XIII'],
    ['42 U.S.C. § 1985(3)', '/us/usc/t42/s1985/3'],
    ['/us/usc/t26/s501/c/3', '/us/usc/t26/s501/c/3'],
  ])('is found from %j', (input, key) => {
    expect(answers(input)).toEqual([`found ${key}`]);
  });

  it('comes with its label and heading', () => {
    expect(only('42 U.S.C. § 1395w-4(c)(2)').units[0]?.subdivision).toMatchObject({
      heading: 'Determination of relative values',
      label: '(c)(2)',
      path: 'c/2',
    });
    expect(only('26 U.S.C. § 501(C)(3)').units[0]?.subdivision).toMatchObject({
      label: '(c)(3)',
      path: 'c/3',
    });
  });

  // 5 U.S.C. 552(a)(6)(A) marks clauses (i) and (ii), then (I) and (II), at the same depth.
  it.each([
    ['5 U.S.C. § 552(a)(6)(A)(i)', 'a/6/A/i'],
    ['5 U.S.C. § 552(a)(6)(A)(I)', 'a/6/A/I'],
    ['5 U.S.C. § 552(a)(6)(A)(ii)', 'a/6/A/ii'],
    ['5 U.S.C. § 552(a)(6)(A)(II)', 'a/6/A/II'],
    ['5 U.S.C. § 552(A)(6)(A)(i)', 'a/6/A/i'],
    ['5 U.S.C. § 552(A)(6)(A)(II)', 'a/6/A/II'],
  ])('is told from its twin in the other case: %s', (input, path) => {
    expect(answers(input)).toEqual([`found /us/usc/t5/s552/${path}`]);
  });

  it('that occurs twice is returned twice', () => {
    const { outcome, units } = only('8 U.S.C. § 1182(t)');
    expect(outcome).toBe('ambiguous');
    expect(units.map(({ subdivision }) => [subdivision?.key, subdivision?.heading])).toEqual([
      ['/us/usc/t8/s1182/t~1', 'Nonimmigrant professionals; labor attestations'],
      ['/us/usc/t8/s1182/t~2', 'Foreign residence requirement'],
    ]);
  });

  it.each([
    ['/us/usc/t8/s1182/t', ['ambiguous /us/usc/t8/s1182/t~1 /us/usc/t8/s1182/t~2']],
    ['/us/usc/t8/s1182/t~1', ['found /us/usc/t8/s1182/t~1']],
    ['/us/usc/t8/s1182/t~2', ['found /us/usc/t8/s1182/t~2']],
    ['/us/usc/t8/s1182/t/1', ['ambiguous /us/usc/t8/s1182/t/1~1 /us/usc/t8/s1182/t/1~2']],
    ['/us/usc/t8/s1182/t/1~2', ['found /us/usc/t8/s1182/t/1~2']],
    ['/us/usc/t8/s1182/t~2/1', ['found /us/usc/t8/s1182/t/1~2']],
    ['/us/usc/t8/s1182/t~3', ['not_found']],
    ['/us/usc/t8/s1182/t/1~3', ['not_found']],
  ])('is picked by the suffix of its key: %s', (input, expected) => {
    expect(answers(input)).toEqual(expected);
  });

  it('of the second subsection (t) is inside the second one', () => {
    const [first, second] = ['t/1~1', 't/1~2'].map(
      (path) => only(`/us/usc/t8/s1182/${path}`).units[0]?.subdivision?.index ?? -1,
    );
    const start = only('/us/usc/t8/s1182/t~2').units[0]?.subdivision?.index ?? -1;
    expect(first).toBeLessThan(start);
    expect(second).toBeGreaterThan(start);
  });
});

describe('a number that two sections have', () => {
  it('is ambiguous, and both are returned', () => {
    const { outcome, units } = only('28 U.S.C. § 1932');
    expect(outcome).toBe('ambiguous');
    expect(units.map(({ unit: { heading, key } }) => [key, heading])).toEqual([
      ['/us/usc/t28/s1932~1', 'Judicial Panel on Multidistrict Litigation'],
      ['/us/usc/t28/s1932~2', 'Revocation of earned release credit'],
    ]);
  });

  it.each([
    ['28 U.S.C. § 1932(1)', '/us/usc/t28/s1932~2/1'],
    ['28 U.S.C. § 1932(3)', '/us/usc/t28/s1932~2/3'],
    ['/us/usc/t28/s1932~1', '/us/usc/t28/s1932~1'],
    ['/us/usc/t28/s1932~2', '/us/usc/t28/s1932~2'],
    ['/us/usc/t28/s1932~2/1', '/us/usc/t28/s1932~2/1'],
    ['https://uscode.house.gov/us/usc/t28/s1932/', '/us/usc/t28/s1932~1'],
    ['https://uscode.house.gov/us/usc/t28/s1932-1/', '/us/usc/t28/s1932~2'],
  ])('is settled by %s', (input, key) => {
    expect(answers(input)).toEqual([`found ${key}`]);
  });

  it('is not settled by a bare identifier, and a suffix past the last one finds nothing', () => {
    expect(answers('/us/usc/t28/s1932')).toEqual([
      'ambiguous /us/usc/t28/s1932~1 /us/usc/t28/s1932~2',
    ]);
    expect(answers('/us/usc/t28/s1932~3')).toEqual(['not_found']);
  });

  it('is ambiguous when one of the two is a repealed placeholder', () => {
    const { outcome, units } = only('10 U.S.C. § 2891');
    expect(outcome).toBe('ambiguous');
    expect(units.map(({ matchedBy, unit: { key, status } }) => [key, status, matchedBy])).toEqual([
      ['/us/usc/t10/s2891', 'current', 'number'],
      ['/us/usc/t10/s2891 /us/usc/t10/s2892', 'repealed', 'listed_placeholder'],
    ]);
  });

  it('is ambiguous for a label that both sections have, and settled by one that only one has', () => {
    expect(answers('10 U.S.C. § 130g(a)')).toEqual([
      'ambiguous /us/usc/t10/s130g~1/a /us/usc/t10/s130g~2/a',
    ]);
    expect(answers('10 U.S.C. § 130g(d)')).toEqual(['found /us/usc/t10/s130g~1/d']);
    expect(answers('10 U.S.C. § 130g(b)(1)')).toEqual(['found /us/usc/t10/s130g~2/b/1']);
  });

  it('is settled by a label that only the live section has', () => {
    expect(answers('10 U.S.C. § 2891(a)')).toEqual(['found /us/usc/t10/s2891/a']);
  });
});

describe('a placeholder', () => {
  it.each([
    ['42 U.S.C. § 1a', '/us/usc/t42/s1...1j', 'range_placeholder', 'repealed'],
    ['42 U.S.C. § 1', '/us/usc/t42/s1...1j', 'range_placeholder', 'repealed'],
    ['42 U.S.C. § 1j', '/us/usc/t42/s1...1j', 'range_placeholder', 'repealed'],
    [
      'https://uscode.house.gov/us/usc/t42/s1a/',
      '/us/usc/t42/s1...1j',
      'range_placeholder',
      'repealed',
    ],
    ['2 U.S.C. § 4', '/us/usc/t2/s3 /us/usc/t2/s4', 'listed_placeholder', 'omitted'],
    ['2 U.S.C. § 3', '/us/usc/t2/s3 /us/usc/t2/s4', 'listed_placeholder', 'omitted'],
    ['26 U.S.C. § 4220', '/us/usc/t26/s4220...4225', 'range_placeholder', 'repealed'],
  ])('answers for the numbers it covers: %s', (input, key, matchedBy, status) => {
    const { outcome, units } = only(input);
    expect(outcome).toBe('found');
    expect(units).toEqual([
      { matchedBy, unit: expect.objectContaining({ key, status }) as unknown },
    ]);
  });

  it.each([
    ['26 U.S.C. § 4225', '/us/usc/t26/s4225'],
    ['26 U.S.C. § 4221', '/us/usc/t26/s4221'],
    ['26 U.S.C. § 4224', '/us/usc/t26/s4224'],
  ])('for a range gives way to a section of its own inside it: %s', (input, key) => {
    const { outcome, units } = only(input);
    expect(outcome).toBe('found');
    expect(units).toEqual([
      { matchedBy: 'number', unit: expect.objectContaining({ key }) as unknown },
    ]);
  });

  it('does not answer for the number after its range', () => {
    expect(answers('42 U.S.C. § 1k')).toEqual(['not_found']);
  });

  it('has no subdivisions, since it has no text', () => {
    expect(answers('50 U.S.C. § 403-1(i)(1)')).toEqual([
      'subdivision_not_found /us/usc/t50/s403–1',
    ]);
    expect(answers('2 U.S.C. § 4(a)')).toEqual([
      'subdivision_not_found /us/usc/t2/s3 /us/usc/t2/s4',
    ]);
    expect(answers('42 U.S.C. § 1a(1)')).toEqual(['subdivision_not_found /us/usc/t42/s1...1j']);
  });
});

describe('a label that OLRC prints without marking it', () => {
  it.each([
    // “an alien (i) [(a) Repealed. …] (b) subject to section 1182(j)(2) …”
    ['8 U.S.C. § 1101(a)(15)(H)(i)(b)', '/us/usc/t8/s1101/a/15/H', '(a)(15)(H)'],
    // “… for which the alien will perform the services; or (ii)(a) having a residence …”
    ['8 U.S.C. § 1101(a)(15)(H)(ii)(a)', '/us/usc/t8/s1101/a/15/H', '(a)(15)(H)'],
    // “… or an impartial adjudication, (C) could reasonably be expected to constitute …”
    ['5 U.S.C. § 552(b)(7)(C)', '/us/usc/t5/s552/b/7', '(b)(7)'],
    // “A person who (i) is eligible to participate in the Plan …”
    ['10 U.S.C. § 1448(a)(2)(B)(i)', '/us/usc/t10/s1448/a/2/B', '(a)(2)(B)'],
    // “… under the laws of any State and which (1) provides basic and supplemental …”
    ['42 U.S.C. § 300e(a)(1)', '/us/usc/t42/s300e/a', '(a)'],
    // “… if there were taken into account (i) stock received pursuant to a will …”
    ['26 U.S.C. § 537(b)(2)(B)(i)', '/us/usc/t26/s537/b/2/B', '(b)(2)(B)'],
    ['/us/usc/t5/s552/b/7/C', '/us/usc/t5/s552/b/7', '(b)(7)'],
  ])('leads to the provision that prints it: %s', (input, key, label) => {
    const { outcome, units } = only(input);
    expect(outcome).toBe('enclosing_provision');
    expect(units.map(({ subdivision }) => [subdivision?.key, subdivision?.label])).toEqual([
      [key, label],
    ]);
  });

  // The second label of each run stands right after a cross-reference and the word that joins the run.
  it.each([
    // “… in the manner prescribed by subsection (b), and (2) is organized and operated …”
    ['42 U.S.C. § 300e(a)(2)', '/us/usc/t42/s300e/a'],
    // “… in the Plan under paragraph (1)(B), and (ii) is married or has a dependent child …”
    ['10 U.S.C. § 1448(a)(2)(B)(ii)', '/us/usc/t10/s1448/a/2/B'],
    // “… described in subparagraph (A), and (ii) the reduction in the total outstanding …”
    ['26 U.S.C. § 537(b)(2)(B)(ii)', '/us/usc/t26/s537/b/2/B'],
  ])('is seen after a cross-reference: %s', (input, key) => {
    expect(answers(input)).toEqual([`enclosing_provision ${key}`]);
  });
});

describe('a label that OLRC marks in another place', () => {
  const RULES = '/us/usc/t28a/courtRules/Civil';

  it.each([
    ['Supp. R. G(5)', `${RULES}/ruleG`],
    ['Supp. R. G(8)', `${RULES}/ruleG`],
    ['Supp. R. G(8)(c)(ii)', `${RULES}/ruleG`],
    ['Supp. R. G(9)', `${RULES}/ruleG`],
    ['Supp. R. G(4)(b)', `${RULES}/ruleG`],
    ['Supp. R. E(9)(b)', `${RULES}/ruleE`],
    ['Supp. R. E(9)(a)(ii)', `${RULES}/ruleE/9`],
    ['Supp. R. E(10)', `${RULES}/ruleE`],
    ['Supp. R. C(6)(b)', `${RULES}/ruleC`],
  ])('leads to the level that holds both: %s', (input, key) => {
    expect(answers(input)).toEqual([`enclosing_provision ${key}`]);
  });

  it.each([
    ['Supp. R. G(10)', `${RULES}/ruleG`],
    ['Supp. R. G(4)(c)', `${RULES}/ruleG/4`],
    ['Supp. R. E(4)(g)', `${RULES}/ruleE/4`],
    // Paragraph (30) would follow (29), and a (1) inside (c) is not the section's own.
    ['26 U.S.C. § 501(c)(30)', '/us/usc/t26/s501/c'],
    ['26 U.S.C. § 501(3)', '/us/usc/t26/s501'],
  ])('is not made up for %s', (input, key) => {
    expect(answers(input)).toEqual([`subdivision_not_found ${key}`]);
  });
});

describe('a label that does not exist', () => {
  it.each([
    ['1 U.S.C. § 1(a)', '/us/usc/t1/s1'],
    ['42 U.S.C. § 1983(a)', '/us/usc/t42/s1983'],
    ['18 U.S.C. § 1001(c)(2)(Z)', '/us/usc/t18/s1001/c/2'],
    ['26 U.S.C. § 501(c)(99)', '/us/usc/t26/s501/c'],
    ['5 U.S.C. § 552(b)(7)(G)', '/us/usc/t5/s552/b/7'],
    ['8 U.S.C. § 1101(a)(15)(H)(iv)', '/us/usc/t8/s1101/a/15/H'],
    ['42 U.S.C. § 1985(4)', '/us/usc/t42/s1985'],
    ['/us/usc/t42/s1983/a', '/us/usc/t42/s1983'],
  ])('leads to the closest level that does: %s', (input, key) => {
    expect(answers(input)).toEqual([`subdivision_not_found ${key}`]);
  });

  it.each([
    // “under paragraphs (1) and (2) of section 278g–3(a) of title 15”
    ['6 U.S.C. § 512(1)', '/us/usc/t6/s512'],
    ['6 U.S.C. § 512(2)', '/us/usc/t6/s512'],
    ['6 U.S.C. § 512(a)', '/us/usc/t6/s512'],
    // “issued pursuant to section 1303(a)(1) of title 41”
    ['10 U.S.C. § 3002(a)', '/us/usc/t10/s3002'],
    ['10 U.S.C. § 3002(1)', '/us/usc/t10/s3002'],
    // “provided in paragraph (2)(A)(i) of that section”
    ['10 U.S.C. § 2786(2)', '/us/usc/t10/s2786'],
    ['10 U.S.C. § 2786(A)', '/us/usc/t10/s2786'],
    ['10 U.S.C. § 2786(i)', '/us/usc/t10/s2786'],
    // “specified in subparagraphs (A) and (B) of section 300m(a)(2) of this title”
    ['42 U.S.C. § 300l-1(B)', '/us/usc/t42/s300l–1'],
    // “described in clauses (i) through (vi) of section 3058g(f)(1)(C) of this title”
    ['42 U.S.C. § 3058h(2)(i)', '/us/usc/t42/s3058h/2'],
    ['42 U.S.C. § 3058h(2)(vi)', '/us/usc/t42/s3058h/2'],
    // “of the Wilderness Act [16 U.S.C. 1132 (c) and (d)]”
    ['16 U.S.C. § 273d(c)(c)', '/us/usc/t16/s273d/c'],
    ['16 U.S.C. § 273d(c)(d)', '/us/usc/t16/s273d/c'],
    // “under subsection (a) or (b) of section 4132 of this title”
    ['50 U.S.C. § 4133(b)', '/us/usc/t50/s4133'],
  ])('is not taken from a cross-reference: %s', (input, key) => {
    expect(answers(input)).toEqual([`subdivision_not_found ${key}`]);
  });

  it('is not the label that the closest level opens with', () => {
    expect(answers('18 U.S.C. § 1001(c)(2)(2)')).toEqual([
      'subdivision_not_found /us/usc/t18/s1001/c/2',
    ]);
  });

  it('is looked for in the words of the closest level and not in its parts', () => {
    // Paragraph (7) prints (A) to (F). Subsection (b), which holds it, does not.
    expect(answers('5 U.S.C. § 552(b)(C)')).toEqual(['subdivision_not_found /us/usc/t5/s552/b']);
  });

  it('leads to the live section when a placeholder shares the number', () => {
    expect(answers('10 U.S.C. § 2891(z)')).toEqual(['subdivision_not_found /us/usc/t10/s2891']);
  });

  it('leads to both sections when two share the number and neither has it', () => {
    expect(answers('28 U.S.C. § 1932(z)')).toEqual([
      'subdivision_not_found /us/usc/t28/s1932~1 /us/usc/t28/s1932~2',
    ]);
  });
});

describe('a list or a range', () => {
  it.each([
    [
      '42 U.S.C. §§ 1981, 1983, and 1985(3)',
      ['found /us/usc/t42/s1981', 'found /us/usc/t42/s1983', 'found /us/usc/t42/s1985/3'],
    ],
    [
      '42 U.S.C. §§ 1981-1982',
      ['found /us/usc/t42/s1981', 'found /us/usc/t42/s1981a', 'found /us/usc/t42/s1982'],
    ],
    [
      '42 U.S.C. § 1981-1982',
      ['found /us/usc/t42/s1981', 'found /us/usc/t42/s1981a', 'found /us/usc/t42/s1982'],
    ],
    [
      '42 U.S.C. §§ 1981 through 1983',
      [
        'found /us/usc/t42/s1981',
        'found /us/usc/t42/s1981a',
        'found /us/usc/t42/s1982',
        'found /us/usc/t42/s1983',
      ],
    ],
    [
      '42 U.S.C. §§ 1981-83',
      [
        'found /us/usc/t42/s1981',
        'found /us/usc/t42/s1981a',
        'found /us/usc/t42/s1982',
        'found /us/usc/t42/s1983',
      ],
    ],
    [
      '42 U.S.C. §§ 2000e-16c-2000e-17',
      ['found /us/usc/t42/s2000e–16c', 'found /us/usc/t42/s2000e–17'],
    ],
  ])('gives one answer for each provision of %j', (input, expected) => {
    expect(answers(input)).toEqual(expected);
  });

  it('names the provision that each answer is for', () => {
    const { results } = resolveCitations(['42 U.S.C. §§ 1 to 5'], lookup, 25);
    expect(results.map(({ input }) => input)).toEqual([
      '42 U.S.C. §§ 1 to 1j',
      '42 U.S.C. § 2',
      '42 U.S.C. §§ 3, 4',
      '42 U.S.C. § 5',
    ]);
  });

  it('completes a short end when the citation is plural', () => {
    expect(answers('16 U.S.C. §§ 1531-44')).toEqual(
      '1531 1532 1533 1534 1535 1536 1537 1537a 1538 1539 1540 1541 1542 1543 1544'
        .split(' ')
        .map((number) => `found /us/usc/t16/s${number}`),
    );
  });

  it('is not read from a dash that may belong to one wrong number', () => {
    expect(answers('16 U.S.C. § 1531-44')).toEqual(['not_found']);
    expect(answers('42 U.S.C. § 2000e-99')).toEqual(['not_found']);
    expect(answers('42 U.S.C. §§ 2000e-99')).toEqual(['not_found']);
  });

  it('prefers a section whose own number has the dash', () => {
    expect(answers('15 U.S.C. §§ 78c-5')).toEqual(['found /us/usc/t15/s78c–5']);
    expect(answers('42 U.S.C. §§ 2000e-2')).toEqual(['found /us/usc/t42/s2000e–2']);
  });

  it('needs neither end to exist when it is spelled out', () => {
    expect(answers('42 U.S.C. §§ 1980 to 1982a')).toEqual([
      'found /us/usc/t42/s1981',
      'found /us/usc/t42/s1981a',
      'found /us/usc/t42/s1982',
    ]);
  });

  it('includes the placeholder that covers its first number', () => {
    expect(answers('42 U.S.C. §§ 1c to 2')).toEqual([
      'found /us/usc/t42/s1...1j',
      'found /us/usc/t42/s2',
    ]);
  });

  it('includes a live section and a placeholder around it, each once', () => {
    expect(answers('26 U.S.C. §§ 4219 to 4226')).toEqual([
      'found /us/usc/t26/s4219',
      'found /us/usc/t26/s4220...4225',
      'found /us/usc/t26/s4221',
      'found /us/usc/t26/s4222',
      'found /us/usc/t26/s4223',
      'found /us/usc/t26/s4224',
      'found /us/usc/t26/s4225',
      'found /us/usc/t26/s4226',
    ]);
  });

  it('leaves out a placeholder around its first number when a section has that number', () => {
    expect(answers('26 U.S.C. §§ 4221 to 4223')).toEqual([
      'found /us/usc/t26/s4221',
      'found /us/usc/t26/s4222',
      'found /us/usc/t26/s4223',
    ]);
  });

  it('counts each section of a repeated number', () => {
    expect(answers('28 U.S.C. §§ 1931 to 1933')).toEqual([
      'found /us/usc/t28/s1931',
      'found /us/usc/t28/s1932~1',
      'found /us/usc/t28/s1932~2',
    ]);
  });

  it('that is empty or runs backwards finds nothing', () => {
    expect(answers('42 U.S.C. §§ 90000 to 90001')).toEqual(['not_found']);
    expect(answers('42 U.S.C. §§ 1983 to 1981')).toEqual(['unparsed']);
  });

  it('answers for the sections that exist beside one that does not', () => {
    expect(answers('42 U.S.C. §§ 1983, 99999, 1988')).toEqual([
      'found /us/usc/t42/s1983',
      'not_found',
      'found /us/usc/t42/s1988',
    ]);
  });
});

describe('a list of subdivisions', () => {
  it.each([
    [
      '26 U.S.C. § 501(c)(3), (c)(99), (d), and 1',
      [
        'found /us/usc/t26/s501/c/3',
        'subdivision_not_found /us/usc/t26/s501/c',
        'found /us/usc/t26/s501/d',
        'not_found',
      ],
    ],
    [
      '5 U.S.C. § 552(b)(6) and (7)(C)',
      ['found /us/usc/t5/s552/b/6', 'enclosing_provision /us/usc/t5/s552/b/7'],
    ],
    [
      '5 U.S.C. § 552(a)(6)(A)(i), (ii)',
      ['found /us/usc/t5/s552/a/6/A/i', 'found /us/usc/t5/s552/a/6/A/ii'],
    ],
    [
      'Fed. R. Civ. P. 12(b)(6), (c), and Rule 5',
      [
        'found /us/usc/t28a/courtRules/Civil/rule12/b/6',
        'found /us/usc/t28a/courtRules/Civil/rule12/c',
        'found /us/usc/t28a/courtRules/Civil/rule5~1',
      ],
    ],
    [
      'Supp. R. E(4)(e) to (f)',
      [
        'found /us/usc/t28a/courtRules/Civil/ruleE/4/e',
        'found /us/usc/t28a/courtRules/Civil/ruleE/4/f',
      ],
    ],
    // One number has two subsections (t).
    [
      '8 U.S.C. § 1182(t)(2) to (4)',
      [
        'ambiguous /us/usc/t8/s1182/t/2~1 /us/usc/t8/s1182/t/2~2',
        'found /us/usc/t8/s1182/t/3',
        'found /us/usc/t8/s1182/t/4',
      ],
    ],
  ])('answers each one of its own: %s', (input, expected) => {
    expect(answers(input)).toEqual(expected);
  });

  it('gives each answer a citation that finds the same alone', () => {
    for (const input of [
      '5 U.S.C. §§ 552(b)(6), (7)(C), and 552(a)(4) to (6)',
      'Supp. R. E(4)(f), (9), and G(8)',
      '5 U.S.C. § 552(b)(1) to (12)',
      '42 U.S.C. § 1983; 28 U.S.C. §§ 1931, 1932; Fed. R. Civ. P. 12(b)(6), (c)',
    ]) {
      for (const { guidance, input: own, outcome, units } of resolveCitations([input], lookup, 25)
        .results) {
        const alone = resolveCitations([own], lookup, 25).results;
        expect(alone).toMatchObject([{ outcome, units }]);
        expect(alone[0]?.guidance).toBe(guidance);
      }
    }
  });

  it('answers a range by the end that is not marked', () => {
    expect(only('5 U.S.C. § 552(b)(1) to (12)')).toMatchObject({
      outcome: 'subdivision_not_found',
      guidance:
        '5 U.S.C. § 552 has no (b)(12). (b) contains (1)…(9). A range is listed only when OLRC marks both of its ends.',
    });
    expect(only('5 U.S.C. § 552(b)(7)(A) to (C)').outcome).toBe('enclosing_provision');
    expect(answers('42 U.S.C. § 99999(a) to (c)')).toEqual(['not_found']);
  });

  it.each([
    '10 U.S.C. § 130g(a) to (c)(3)',
    '5 U.S.C. § 552(b)(9) to (1)',
    '5 U.S.C. § 552(b)(1) to (a)(4)',
    '5 U.S.C. § 552(b)(1) to (A)',
    // Nine labels: more than OLRC marks anywhere.
    '5 U.S.C. § 552(a)(1)(A)(i)(I)(aa)(AA)(1)(a), (b)',
  ])('is refused when the levels do not fit: %s', (input) => {
    expect(answers(input)).toEqual(['unparsed']);
  });
});

describe('a later item that two levels fit', () => {
  const part = (label: string, parts: FixturePart[] = [], text?: string): FixturePart => ({
    label,
    parts,
    ...(text !== undefined && { text }),
  });
  const { lookup: other } = buildIndex([
    {
      kind: 'title',
      heading: 'TEST',
      identifier: '/us/usc/t42',
      units: [
        {
          kind: 'section',
          heading: 'Levels',
          identifier: '/us/usc/t42/s1',
          num: '1',
          body: {
            parts: [
              // (b) and the unmarked (3)(b) are both there.
              part('b', [part('3', [], 'any person, (a) by contract, or (b) by deed;')]),
              part('l', [part('2', [part('B', ['i', 'ii'])]), part('4', [part('A', ['i', 'v'])])]),
              part('ii'),
            ],
          },
        },
      ],
    },
  ]);
  const said = (input: string) =>
    resolveCitations([input], other, 25).results.map(({ guidance, outcome, units }) => [
      outcome,
      units[0]?.subdivision?.label ?? guidance,
    ]);

  it('continues the one that the section has', () => {
    expect(said('42 U.S.C. § 1(l)(4)(A)(i), (v)')).toEqual([
      ['found', '(l)(4)(A)(i)'],
      ['found', '(l)(4)(A)(v)'],
    ]);
  });

  it.each([
    [
      '(l)(2)(B)(i) and (ii)',
      '"(ii)" after 42 U.S.C. § 1(l)(2)(B)(i) can mean 42 U.S.C. § 1(ii) or 42 U.S.C. § 1(l)(2)(B)(ii).',
    ],
    // Markup alone would take (b), and the printed (b)(3)(b) is meant.
    [
      '(b)(3)(a) and (b)',
      '"(b)" after 42 U.S.C. § 1(b)(3)(a) can mean 42 U.S.C. § 1(b) or 42 U.S.C. § 1(b)(3)(b).',
    ],
    [
      '(l)(4)(A)(i), (bb)',
      '"(bb)" after 42 U.S.C. § 1(l)(4)(A)(i) can mean 42 U.S.C. § 1(bb) or 42 U.S.C. § 1(l)(4)(A)(bb), neither of which the Code has.',
    ],
  ])('refuses the whole list when it has both or none: %s', (path, readings) => {
    expect(said(`42 U.S.C. § 1${path}`)).toEqual([
      ['unparsed', `${readings} Send each provision as its own citation, with all of its labels.`],
    ]);
  });
});

describe('articles of the Uniform Code of Military Justice', () => {
  const article = (num: string, heading: string, status = 'current') => ({
    kind: 'section',
    heading,
    identifier: `/us/usc/t10/s${num}`,
    num,
    status,
    body: { parts: ['a', 'b', 'c'] },
  });
  const chapter = (num: string, units: FixtureUnit[]) => ({
    kind: 'chapter',
    heading: 'UNIFORM CODE OF MILITARY JUSTICE',
    identifier: `/us/usc/t10/ch${num}`,
    num,
    units,
  });
  const { lookup: military } = buildIndex([
    {
      kind: 'title',
      heading: 'ARMED FORCES',
      identifier: '/us/usc/t10',
      units: [
        chapter('47', [
          {
            kind: 'subchapter',
            heading: 'GENERAL PROVISIONS',
            identifier: '/us/usc/t10/ch47/schI',
            units: [
              article('801', 'Article 1. Definitions'),
              article('806a', 'Art. 6a. Investigation and disposition of matters'),
              article('870', 'Art. 70. Appellate counsel'),
              article('871', 'Repealed.', 'repealed'),
              article('872', 'Art. 72. Vacation of suspension'),
              article('920', 'Art. 120. Rape and sexual assault generally'),
            ],
          },
        ]),
        chapter('47A', [article('948a', 'Art. 200. No article of the Code')]),
      ],
    },
  ]);
  const said = (input: string) =>
    resolveCitations([input], military, 25).results.map(({ guidance, outcome, units }) => {
      const [unit] = units;
      return unit ? `${unit.unit.citation}${unit.subdivision?.label ?? ''}` : [outcome, guidance];
    });

  it.each([
    'UCMJ art. 120',
    'U.C.M.J. art. 120',
    'UCMJ, Article 120',
    'Art. 120, UCMJ',
    'Article 120 (UCMJ)',
    'Article 120 of the Uniform Code of Military Justice',
    'Article 120, Uniform Code of Military Justice (UCMJ)',
    'UCMJ art. 120 (2019)',
    'UCMJ art. 120 et seq.',
  ])('are found by the heading that prints them: %s', (input) => {
    expect(said(input)).toEqual(['10 U.S.C. § 920']);
  });

  it('are read with labels, in lists, and with a letter', () => {
    expect(said('Article 1, UCMJ')).toEqual(['10 U.S.C. § 801']);
    expect(said('UCMJ arts. 6A(b), (c), and 120(a) to (c)')).toEqual([
      '10 U.S.C. § 806a(b)',
      '10 U.S.C. § 806a(c)',
      '10 U.S.C. § 920(a)',
      '10 U.S.C. § 920(b)',
      '10 U.S.C. § 920(c)',
    ]);
  });

  it('say what stands around one that no heading prints', () => {
    expect(said('UCMJ art. 71')).toEqual([
      [
        'not_found',
        'No heading in 10 U.S.C. ch. 47 prints article 71. Nearest: art. 70 (10 U.S.C. § 870), art. 72 (10 U.S.C. § 872). 10 U.S.C. § 871 stands between them and names no article: the heading of a repealed section has none.',
      ],
    ]);
    expect(said('UCMJ art. 200')).toEqual([
      [
        'not_found',
        'No heading in 10 U.S.C. ch. 47 prints article 200. Nearest: art. 120 (10 U.S.C. § 920).',
      ],
    ]);
  });

  it.each(['Article 120', 'art. 120', 'UCMJ', 'UCMJ arts. 77-134', 'U.S. Const. art. III'])(
    'need the name of the Code, and take no range: %s',
    (input) => {
      expect(resolveCitations([input], military, 25).results[0]?.outcome).toBe('unparsed');
    },
  );
});

describe('court rules', () => {
  it.each([
    ['Fed. R. Civ. P. 12(b)(6)', '/us/usc/t28a/courtRules/Civil/rule12/b/6'],
    ['FRCP 5', '/us/usc/t28a/courtRules/Civil/rule5~1'],
    ['Supplemental Rule 6', '/us/usc/t28a/courtRules/Civil/rule6~2'],
    ['Supp. R. Soc. Sec. 6', '/us/usc/t28a/courtRules/Civil/rule6~2'],
    [
      'Rule 6 of the Supplemental Rules for Social Security Actions',
      '/us/usc/t28a/courtRules/Civil/rule6~2',
    ],
    ['Social Security Supplemental Rule 5', '/us/usc/t28a/courtRules/Civil/rule5~2'],
    ['Fed. R. Civ. P. Supp. R. E(4)(f)', '/us/usc/t28a/courtRules/Civil/ruleE/4/f'],
    ['Fed. R. Civ. P. E(4)(f)', '/us/usc/t28a/courtRules/Civil/ruleE/4/f'],
    ['Fed. R. Crim. P. 11(b)', '/us/usc/t18a/courtRules/Crim/rule11/b'],
    ['FRE 702', '/us/usc/t28a/courtRules/Evid/rule702'],
    ['Fed. R. App. P. 4', '/us/usc/t28a/courtRules/App/rule4'],
    ['Fed. R. Bankr. P. 1001', '/us/usc/rule1001'],
    ['Fed. R. Bankr. P. 7012(b)', '/us/usc/ptVII/rule7012/b'],
    ['/us/usc/t28a/courtRules/App/1A', '/us/usc/t28a/courtRules/App/1A'],
    ['Suppl. R. E(4)(f)', '/us/usc/t28a/courtRules/Civil/ruleE/4/f'],
    ['the Federal Supplemental Rules, Rule 6', '/us/usc/t28a/courtRules/Civil/rule6~2'],
    ['F.R.Civ.P. 12(b)(6)', '/us/usc/t28a/courtRules/Civil/rule12/b/6'],
    ['Bankr. R. 1001', '/us/usc/rule1001'],
    ['Rule 702 (Fed. R. Evid.)', '/us/usc/t28a/courtRules/Evid/rule702'],
  ])('are found from %j', (input, key) => {
    expect(answers(input)).toEqual([`found ${key}`]);
  });

  it.each([
    ['FRCP 5', 'Serving and Filing Pleadings and Other Papers'],
    ['Supplemental Rule 5', 'Presenting the Action for Decision'],
    ['Supplemental Rule 6', 'Plaintiff’s Brief'],
    ['Supplemental Rule E', 'Actions in Rem and Quasi in Rem: General Provisions'],
  ])('are told from the rule of another set with the same number: %s', (input, heading) => {
    expect(only(input).units.map(({ unit }) => unit.heading)).toEqual([heading]);
  });

  it('share an identifier between two sets, which is ambiguous', () => {
    expect(answers('/us/usc/t28a/courtRules/Civil/rule5')).toEqual([
      'ambiguous /us/usc/t28a/courtRules/Civil/rule5~1 /us/usc/t28a/courtRules/Civil/rule5~2',
    ]);
  });

  it('that do not exist are not found, in the set or in another', () => {
    expect(answers('Fed. R. Civ. P. 999')).toEqual(['not_found']);
    expect(answers('Fed. R. Crim. P. 702')).toEqual(['not_found']);
    expect(answers('Supplemental Rule 12')).toEqual(['not_found']);
  });

  it('are not found in one supplemental set when only the other has them', () => {
    for (const input of ['Admiralty Rule 5', 'Supp. R. 5 (Admiralty)', 'Supp. R. Soc. Sec. C']) {
      expect(only(input), input).toMatchObject({
        outcome: 'not_found',
        units: [],
        guidance:
          'Nothing in the Code has this address. Call uscode_browse_titles with unit /us/usc/t28a to see what it holds.',
      });
    }
  });
});

describe('appendices, plans, chapters, and titles', () => {
  it.each([
    ['18 U.S.C. App. 3 § 4', '/us/usc/t18a/pl/96/456/s4'],
    ['18 U.S.C. App. 2 § 2', '/us/usc/t18a/pl/91/538/s2'],
    ['18 U.S.C. App. III', '/us/usc/t18a/pl/96/456'],
    ['18 U.S.C. App. 1', '/us/usc/t18a/~1'],
    ['18 U.S.C. App. § 9A', '/us/usc/t18a/pl/96/456/s9A'],
    ['Pub. L. 96–456, § 4 (18 U.S.C. App.)', '/us/usc/t18a/pl/96/456/s4'],
    ['Pub. L. 96-456, § 6(a) (18 U.S.C. App.)', '/us/usc/t18a/pl/96/456/s6/a'],
    ['Pub. L. 96-456 (18 U.S.C. App.)', '/us/usc/t18a/pl/96/456'],
    ['5 U.S.C. App.', '/us/usc/t5a'],
    ['5a', '/us/usc/t5a'],
    ['Title 50 Appendix', '/us/usc/t50a'],
    ['Reorganization Plan No. 2 of 1970', '/us/usc/t5a/reorgPlan/1970/2'],
    ['Reorganization Plan No. 3 of 1940', '/us/usc/t5a/reorgPlan/1940/III'],
    ['Reorganization Plan No. III of 1940', '/us/usc/t5a/reorgPlan/1940/III'],
    ['Reorganization Plan No. III of 1970', '/us/usc/t5a/reorgPlan/1970/3'],
    ['42 U.S.C. ch. 21', '/us/usc/t42/ch21'],
    ['chapter 21 of title 42', '/us/usc/t42/ch21'],
    ['Title 42', '/us/usc/t42'],
    ['42 U.S.C.', '/us/usc/t42'],
    ['https://uscode.house.gov/us/usc/t28a/', '/us/usc/t28a'],
  ])('are found from %j', (input, key) => {
    expect(answers(input)).toEqual([`found ${key}`]);
  });

  it('finds a firearms section inside the placeholder that has no identifier', () => {
    const { outcome, units } = only('18 U.S.C. App. § 1202');
    expect(outcome).toBe('found');
    expect(units).toEqual([
      {
        matchedBy: 'range_placeholder',
        unit: expect.objectContaining({ key: '/us/usc/t18a/~1/~1', status: 'repealed' }) as unknown,
      },
    ]);
  });

  it('returns both acts that have a section when the citation names neither', () => {
    expect(answers('18 U.S.C. App. § 4')).toEqual([
      'ambiguous /us/usc/t18a/pl/91/538/s4 /us/usc/t18a/pl/96/456/s4',
    ]);
  });

  it('returns both chapters with one number', () => {
    const { outcome, units } = only('26 U.S.C. ch. 38');
    expect(outcome).toBe('ambiguous');
    expect(units.map(({ unit: { key, status } }) => [key, status])).toEqual([
      ['/us/usc/t26/stD/ch38~1', 'repealed'],
      ['/us/usc/t26/stD/ch38~2', 'current'],
    ]);
  });

  it.each([
    '53 U.S.C. § 1',
    '77 U.S.C. § 1',
    '42 U.S.C. § 99999',
    '41 U.S.C. § 5',
    '42 U.S.C. ch. 999',
    '26 U.S.C. ch. 8',
    '5 U.S.C. App. 3 § 6',
    '50 U.S.C. App. § 5',
    '18 U.S.C. App. 3 § 99',
    '18 U.S.C. App. 4',
    '18 U.S.C. App. 9',
    'Reorganization Plan No. 9 of 1970',
    '/us/usc/t42/ch21/s1',
    '/us/usc/t99/s1',
    '/us/usc/nowhere',
    'https://uscode.house.gov/us/usc/t42/s99999/',
  ])('does not find %s', (input) => {
    expect(answers(input)).toEqual(['not_found']);
  });

  it.each([
    '40 C.F.R. § 122.26',
    '§ 1983',
    'Respect for Marriage Act',
    'Pub. L. 93-112, § 504',
    '',
  ])('does not read %j', (input) => {
    expect(answers(input)).toEqual(['unparsed']);
  });
});
