/**
 * @fileoverview Tests for what a citation is told about a number that has belonged to more than one
 * section.
 * @module tests/services/us-code/citation/reused-number.test
 */

import { describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { buildIndex, type FixtureUnit } from '../../../helpers/citation-lookup.js';

const note = (text: string) => ({ topic: 'priorProvisions', text });

/** Each note is as OLRC prints it. */
const TITLES: FixtureUnit[] = [
  {
    kind: 'title',
    identifier: '/us/usc/t10',
    num: '10',
    heading: 'ARMED FORCES',
    units: [
      {
        kind: 'section',
        identifier: '/us/usc/t10/s252',
        num: '252',
        heading: 'Use of militia and armed forces to enforce Federal authority',
        notes: [{ topic: 'amendments', text: '2016—Pub. L. 114–328 renumbered section 332.' }],
      },
      {
        kind: 'section',
        identifier: '/us/usc/t10/s332',
        num: '332',
        heading:
          'Friendly foreign countries; international and regional organizations: defense institution capacity building',
        body: { parts: ['a', 'b'] },
        notes: [
          { topic: 'codification', text: 'Text of section, as added by Pub. L. 114–328' },
          note('A prior section 332 was renumbered section 252 of this title.'),
        ],
      },
      {
        kind: 'section',
        identifier: '/us/usc/t10/s2247',
        num: '2247',
        heading: 'Renumbered § 2491b',
        status: 'renumbered',
        notes: [note('Another section 2247 was renumbered section 2249 of this title.')],
      },
      {
        kind: 'section',
        identifier: '/us/usc/t10/s6173',
        num: '6173',
        heading: 'Requirement to develop future use plans for defense environmental cleanup',
        notes: [
          note(
            'Provisions similar to those in this section were contained in section 2582 of Title 50, War and National Defense, prior to repeal by Pub. L. 119–60, § 3111(b)(1).',
          ),
        ],
      },
      {
        kind: 'section',
        identifier: '/us/usc/t10/s8038',
        num: '8038',
        heading: 'Director for Expeditionary Warfare',
        notes: [
          note('Prior sections 8038 to 8040 were renumbered sections 9038 to 9040 of this title.'),
        ],
      },
    ],
  },
  {
    kind: 'title',
    identifier: '/us/usc/t42',
    num: '42',
    heading: 'THE PUBLIC HEALTH AND WELFARE',
    units: [
      {
        kind: 'section',
        identifier: '/us/usc/t42/s5191',
        num: '5191',
        heading: 'Procedure for declaration',
        notes: [
          note(
            'A prior section 501 of Pub. L. 93–288 enacted subchapter VIII (§ 3231 et seq.) of chapter 38 of this title.',
          ),
        ],
      },
    ],
  },
  {
    kind: 'title',
    identifier: '/us/usc/t49',
    num: '49',
    heading: 'TRANSPORTATION',
    units: [
      {
        kind: 'section',
        identifier: '/us/usc/t49/s11902',
        num: '11902',
        heading: 'Interference with railroad car supply',
        notes: [
          note(
            'Provisions similar to those in this section were contained in section 11907 of this title prior to the general amendment of this subtitle by Pub. L. 104–88, § 102(a).\nPrior sections 11902 and 11902a were omitted in the general amendment of this subtitle by Pub. L. 104–88, § 102(a).',
          ),
        ],
      },
    ],
  },
];

const { lookup } = buildIndex(TITLES);
const said = (input: string) =>
  resolveCitations([input], lookup, 25).results.map(({ guidance }) => guidance);

const aside = (edition: string) =>
  `${edition} was set aside. The text is current through the release point.`;
const REUSED =
  'This number belonged to another section before, which the citation may mean: pass notes: ["priorProvisions"] to see where that section went.';
const SOMETHING_CAME_BEFORE =
  'OLRC has a note on what came before this section: pass notes: ["priorProvisions"] to read it.';

describe('a section returned for an edition', () => {
  it.each([
    ['10 U.S.C. § 332 (2012)', `${aside('(2012)')} ${REUSED}`],
    ['10 U.S.C. § 2247 (2012)', `${aside('(2012)')} ${REUSED}`],
    ['10 U.S.C. § 8038 (2012 ed.)', `${aside('(2012 ed.)')} ${REUSED}`],
    ['49 U.S.C. § 11902 (1994)', `${aside('(1994)')} ${REUSED}`],
    ['10 U.S.C. § 332(a) (2012)', `${aside('(2012)')} ${REUSED}`],
  ])('is said to have an older namesake when a note tells of one: %s', (input, guidance) => {
    expect(said(input)).toEqual([guidance]);
  });

  it.each([
    // The provisions stood elsewhere, and the number is not said to have been used.
    ['10 U.S.C. § 6173 (2018)', `${aside('(2018)')} ${SOMETHING_CAME_BEFORE}`],
    // The prior section is one of an act, with another number.
    ['42 U.S.C. § 5191 (2018)', `${aside('(2018)')} ${SOMETHING_CAME_BEFORE}`],
  ])('is not said to have one when the note tells something else: %s', (input, guidance) => {
    expect(said(input)).toEqual([guidance]);
  });

  it('gets no more than the edition when it has no such note', () => {
    expect(said('10 U.S.C. § 252 (2018)')).toEqual([aside('(2018)')]);
    expect(said('10 U.S.C. § 99999 (2018)')[0]).not.toContain('priorProvisions');
  });

  it('is told apart from its neighbours in a list', () => {
    expect(said('10 U.S.C. §§ 252, 332 (2012)')).toEqual([
      aside('(2012)'),
      `${aside('(2012)')} ${REUSED}`,
    ]);
  });
});

describe('a live section whose number another one had before', () => {
  const { lookup: renumbered } = buildIndex(TITLES, {
    renumbered: {
      '10:332': ['10 U.S.C. § 252'],
      // Renumbered and back again.
      '10:252': ['10 U.S.C. § 252'],
      '10:2247': ['10 U.S.C. § 2249'],
    },
  });
  const saidOf = (input: string) =>
    resolveCitations([input], renumbered, 25).results.map(({ guidance }) => guidance);
  const MOVED =
    'An earlier § 332 was renumbered and is now 10 U.S.C. § 252. An older document that cites § 332 can mean that one.';

  it.each(['10 U.S.C. § 332', '10 U.S.C. § 332(a)'])('leads to that one: %s', (input) => {
    const [result] = resolveCitations([input], renumbered, 25).results;
    expect(result).toMatchObject({ outcome: 'found', guidance: MOVED });
    expect(result?.units[0]?.unit.key).toBe('/us/usc/t10/s332');
  });

  it('is told apart from its neighbours in a list', () => {
    expect(saidOf('10 U.S.C. §§ 252, 332')).toEqual([undefined, MOVED]);
  });

  it('does not add to what a placeholder says of itself', () => {
    expect(saidOf('10 U.S.C. § 2247').join(' ')).not.toContain('An earlier');
  });

  it('is not led anywhere by a key, which names the live one only', () => {
    expect(saidOf('/us/usc/t10/s332')).toEqual([undefined]);
  });
});

describe('a section returned without an edition', () => {
  it.each(['10 U.S.C. § 332', '10 U.S.C. § 332(a)', '/us/usc/t10/s332'])(
    'is not said to have an older namesake for its priorProvisions note alone: %s',
    (input) => {
      expect(said(input)).toEqual([undefined]);
    },
  );

  it.each([
    ['10 U.S.C. § 332 (Insurrection Act)', '(Insurrection Act)'],
    ['10 U.S.C. § 332 (Defense Act of 2012)', '(Defense Act of 2012)'],
  ])('is not when the parenthesis is a name: %s', (input, name) => {
    expect(said(input)).toEqual([aside(name)]);
  });
});
