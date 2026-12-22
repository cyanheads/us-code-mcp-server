/**
 * @fileoverview Tests for citations of the units below a chapter: subchapters, parts, and the
 * divisions and subparts some chapters have.
 * @module tests/services/us-code/citation/chapter-parts.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex, type FixtureUnit } from '../../../helpers/citation-lookup.js';

type Below = readonly (readonly [kind: string, num: string, heading: string, units?: Below])[];

const PREFIX: Readonly<Record<string, string>> = {
  division: 'd',
  part: 'pt',
  subchapter: 'sch',
  subpart: 'spt',
};

function below(parent: string, units: Below): FixtureUnit[] {
  return units.map(([kind, num, heading, inner = []]) => {
    const identifier = `${parent}/${PREFIX[kind]}${num}`;
    return { kind, identifier, num, heading, units: below(identifier, inner) };
  });
}

/** Chapters of title 42 as OLRC divides them, without most of their units. */
const TITLE_42: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t42',
  num: '42',
  heading: 'THE PUBLIC HEALTH AND WELFARE',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch7',
      num: '7',
      heading: 'SOCIAL SECURITY',
      units: below('/us/usc/t42/ch7', [
        ['subchapter', 'IV', 'GRANTS TO STATES', [['part', 'A', 'Block Grants to States']]],
        [
          'subchapter',
          'XVIII',
          'HEALTH INSURANCE FOR AGED AND DISABLED',
          [
            ['part', 'A', 'Hospital Insurance Benefits for Aged and Disabled'],
            [
              'part',
              'D',
              'Voluntary Prescription Drug Benefit Program',
              [['subpart', '1', 'part d eligible individuals and prescription drug benefits']],
            ],
          ],
        ],
      ]),
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch21',
      num: '21',
      heading: 'CIVIL RIGHTS',
      units: below('/us/usc/t42/ch21', [
        ['subchapter', 'I', 'GENERALLY'],
        ['subchapter', 'I–A', 'INSTITUTIONALIZED PERSONS'],
        ['subchapter', 'VI', 'EQUAL EMPLOYMENT OPPORTUNITIES'],
      ]),
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch23',
      num: '23',
      heading: 'DEVELOPMENT AND CONTROL OF ATOMIC ENERGY',
      units: below('/us/usc/t42/ch23', [
        ['division', 'A', 'Atomic Energy', [['subchapter', 'I', 'GENERAL PROVISIONS']]],
        [
          'division',
          'B',
          'United States Enrichment Corporation',
          [['subchapter', 'I', 'GENERAL PROVISIONS']],
        ],
      ]),
    },
  ],
};
const { lookup } = buildIndex([TITLE_42]);

function answer(input: string) {
  const { results } = resolveCitations([input], lookup, 25);
  expect(results).toHaveLength(1);
  const [{ guidance, outcome, units } = { outcome: undefined, units: [] }] = results;
  return { guidance, outcome, keys: units.map(({ unit }) => unit.key) };
}

describe('a unit below a chapter', () => {
  it.each([
    '42 U.S.C. ch. 21, subch. VI',
    '42 U.S.C. ch. 21, subchapter VI',
    '42 U.S.C. chapter 21, subchapter VI',
    '42 U.S.C. ch. 21 subch. VI',
    '42 U.S.C. ch. 21, subch.VI',
    '42 U.S.C. ch. 21, subchap. VI',
    '42 U.S.C. ch. 21, subch. vi',
    'Title 42, chapter 21, subchapter VI',
    'Title 42, United States Code, chapter 21, subchapter VI',
    'chapter 21, subchapter VI of title 42',
    'subchapter VI of chapter 21 of title 42',
    'subchapter VI of chapter 21 of title 42, United States Code',
    'subchapter VI, chapter 21 of title 42',
    '42 U.S.C., subchapter VI of chapter 21',
    '42 U.S.C. ch. 21, subch. VI (2018)',
  ])('is found from %s', (input) => {
    expect(answer(input)).toMatchObject({ outcome: 'found', keys: ['/us/usc/t42/ch21/schVI'] });
  });

  it.each([
    ['42 U.S.C. ch. 7, subch. XVIII, pt. A', '/us/usc/t42/ch7/schXVIII/ptA'],
    ['42 U.S.C. ch. 7, subchapter XVIII, part A', '/us/usc/t42/ch7/schXVIII/ptA'],
    ['part A of subchapter XVIII of chapter 7 of title 42', '/us/usc/t42/ch7/schXVIII/ptA'],
    ['42 U.S.C. ch. 7, subch. XVIII, pt. D, subpt. 1', '/us/usc/t42/ch7/schXVIII/ptD/spt1'],
    ['42 U.S.C. ch. 7, subch. XVIII, part D, subpart 1', '/us/usc/t42/ch7/schXVIII/ptD/spt1'],
    ['42 U.S.C. ch. 21, subch. I-A', '/us/usc/t42/ch21/schI–A'],
    ['42 U.S.C. ch. 21, subch. I', '/us/usc/t42/ch21/schI'],
    ['42 U.S.C. ch. 23, div. B, subch. I', '/us/usc/t42/ch23/dB/schI'],
    ['42 U.S.C. ch. 23, division B', '/us/usc/t42/ch23/dB'],
    // One level is left out, and only one part D is below the chapter.
    ['42 U.S.C. ch. 7, pt. D', '/us/usc/t42/ch7/schXVIII/ptD'],
  ])('is found through each level: %s', (input, key) => {
    expect(answer(input)).toMatchObject({ outcome: 'found', keys: [key] });
  });

  it('is sent on to the tool that lists what it holds', () => {
    expect(answer('42 U.S.C. ch. 7, subch. XVIII').guidance).toBe(
      'Call uscode_browse_titles with unit /us/usc/t42/ch7/schXVIII to list what it holds.',
    );
  });

  it('is ambiguous when a level that would settle it is left out', () => {
    expect(answer('42 U.S.C. ch. 7, pt. A')).toEqual({
      outcome: 'ambiguous',
      keys: ['/us/usc/t42/ch7/schIV/ptA', '/us/usc/t42/ch7/schXVIII/ptA'],
      guidance:
        '42 U.S.C. ch. 7, pt. A names 2 provisions. Use the key of the one you want: /us/usc/t42/ch7/schIV/ptA (Block Grants to States); /us/usc/t42/ch7/schXVIII/ptA (Hospital Insurance Benefits for Aged and Disabled).',
    });
    expect(answer('42 U.S.C. ch. 23, subch. I')).toMatchObject({
      outcome: 'ambiguous',
      keys: ['/us/usc/t42/ch23/dA/schI', '/us/usc/t42/ch23/dB/schI'],
    });
  });

  it.each([
    ['42 U.S.C. ch. 21, subch. XX', '/us/usc/t42/ch21'],
    ['42 U.S.C. ch. 21, pt. A', '/us/usc/t42/ch21'],
    ['42 U.S.C. ch. 7, subch. XVIII, pt. Z', '/us/usc/t42/ch7/schXVIII'],
    // Two parts are called A, and neither holds a subchapter.
    ['42 U.S.C. ch. 7, pt. A, subch. XVIII', '/us/usc/t42/ch7'],
    ['42 U.S.C. ch. 99, subch. I', '/us/usc/t42'],
  ])('that does not exist is not taken for its neighbour: %s', (input, parent) => {
    expect(answer(input)).toEqual({
      outcome: 'not_found',
      keys: [],
      guidance: `Nothing in the Code has this address. Call uscode_browse_titles with unit ${parent} to see what it holds.`,
    });
  });
});

describe('what stays as it was', () => {
  it.each([
    '42 U.S.C. ch. 21, § 1983',
    '42 U.S.C. ch. 21, subch. VI, § 2000e',
    '42 U.S.C. ch. 21, subch. VI and VII',
    '42 U.S.C. ch. 21, subchs. I to VI',
    '42 U.S.C. ch. 21, party',
    '42 U.S.C. subch. VI',
    'subchapter VI of title 42',
    'subchapter VI of chapter 21',
    'part A of chapter 7, subchapter XVIII of title 42',
  ])('is not read: %s', (input) => {
    expect(parseCitation(input).kind).toBe('unparsed');
  });

  it('says how far it got', () => {
    expect(parseCitation('42 U.S.C. ch. 21, subch. VI, § 2000e')).toMatchObject({
      reason: 'leftover',
      citation: '42 U.S.C. ch. 21, subch. VI',
      tail: '§ 2000e',
    });
  });

  it('is a chapter without anything after it', () => {
    const real = buildIndex(CODE).lookup;
    const keys = (input: string) =>
      resolveCitations([input], real, 25).results.flatMap(({ units }) =>
        units.map(({ unit }) => unit.key),
      );
    expect(keys('42 U.S.C. ch. 21')).toEqual(['/us/usc/t42/ch21']);
    expect(keys('26 U.S.C. ch. 38')).toEqual(['/us/usc/t26/stD/ch38~1', '/us/usc/t26/stD/ch38~2']);
  });
});
