/**
 * @fileoverview Tests for a section of a reorganization plan. OLRC marks none of them, so the plan is
 * returned, and the answer says whether the section is printed in it.
 * @module tests/services/us-code/citation/reorganization-plan.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { buildIndex, type FixtureUnit } from '../../../helpers/citation-lookup.js';

/** Words of three plans as published. What is left out is marked with an ellipsis. */
const APPENDIX: FixtureUnit = {
  kind: 'appendix',
  identifier: '/us/usc/t5a',
  num: '5a',
  heading: 'Title 5—APPENDIX',
  units: [
    {
      kind: 'reorganizationPlans',
      identifier: '/us/usc/t5a/reorgPlans',
      heading: 'REORGANIZATION PLANS',
      units: [
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1949/1',
          heading: 'REORGANIZATION PLAN NO. 1 OF 1949',
          body: {
            text: 'Reorganization Plan No. 1 of 1949, which proposed establishment of a Department of Welfare, was submitted to Congress on June 20, 1949, and was disapproved by the Senate on Aug. 16, 1949.',
          },
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1961/7',
          heading: 'REORGANIZATION PLAN NO. 7 OF 1961',
          body: {
            text: 'Secs. 101–105. [Repealed. Pub. L. 109–304, § 19, Oct. 6, 2006, 120 Stat. 1710.]\nSec. 202. Functions of Secretary of Commerce\n(a) Except to the extent inconsistent with the provisions of sections 101(b) or 104(b) of this reorganization plan …\nSecs. 301, 302. [Repealed. Pub. L. 109–304, § 19, Oct. 6, 2006, 120 Stat. 1710.]',
          },
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1970/3',
          heading: 'REORGANIZATION PLAN NO. 3 OF 1970',
          body: {
            text: 'Section 1. Establishment of Agency\n(a) There is hereby established the Environmental Protection Agency, hereinafter referred to as the “Agency.”\n(b) There shall be at the head of the Agency the Administrator of the Environmental Protection Agency …\nSec. 2. Transfers to Environmental Protection Agency\n(a) There are hereby transferred to the Administrator:\n(1) All functions vested by law in the Secretary of the Interior …\n(2)(i) The functions vested in the Secretary of the Interior by the Act of August 1, 1958 …\nSec. 3. Performance of Transferred Functions\nThe Administrator may from time to time make such provisions as he shall deem appropriate …\nMessage of the President\nSection 907 of title 5 …',
          },
        },
      ],
    },
  ],
};
const { lookup } = buildIndex([APPENDIX]);

function answer(input: string) {
  const { results } = resolveCitations([input], lookup, 25);
  expect(results).toHaveLength(1);
  const [{ guidance, outcome, units } = { outcome: undefined, units: [] }] = results;
  return { guidance, outcome, keys: units.map(({ unit }) => unit.key) };
}

const EPA = 'Reorganization Plan No. 3 of 1970 (5 U.S.C. App.)';
const printed = (section: string, plan = EPA) =>
  `OLRC does not mark ${section} separately. The text of ${plan} is returned; ${section} is printed inside it.`;

describe('a section of a plan', () => {
  it.each([
    'Reorg. Plan No. 3 of 1970, § 2(a)',
    'Reorganization Plan No. 3 of 1970 § 2(a)',
    'Reorganization Plan No. III of 1970, sec. 2(a)',
    'Reorganization Plan No. 3 of 1970, section 2(a)',
    'section 2(a) of Reorganization Plan No. 3 of 1970',
    '§ 2(a) of the Reorganization Plan No. 3 of 1970',
    'Reorganization Plan No. 3 of 1970, § 2(a) (5 U.S.C. App.)',
    'Reorganization Plan No. 3 of 1970 (5 U.S.C. App.), § 2(a)',
    '5 U.S.C. App., Reorg. Plan No. 3 of 1970, § 2(a)',
  ])('is read from %s', (input) => {
    const { input: _input, setAside: _setAside, ...reading } = parseCitation(input);
    expect(reading).toEqual({
      kind: 'plan',
      number: 3,
      year: '1970',
      section: { number: '2', path: ['a'] },
    });
  });

  it.each([
    ['Reorg. Plan No. 3 of 1970, § 2', printed('§ 2')],
    ['Reorganization Plan No. 3 of 1970 § 2(a)', printed('§ 2(a)')],
    ['Reorg. Plan No. 3 of 1970, § 2(a)(2)(i)', printed('§ 2(a)(2)(i)')],
    ['Reorg. Plan No. 3 of 1970, § 1(b)', printed('§ 1(b)')],
    [
      'Reorg. Plan No. 3 of 1970, § 2 (1970)',
      `${printed('§ 2')} (1970) was set aside. The text is current through the release point.`,
    ],
  ])('leads to the plan that prints it: %s', (input, guidance) => {
    expect(answer(input)).toEqual({
      outcome: 'enclosing_provision',
      keys: ['/us/usc/t5a/reorgPlan/1970/3'],
      guidance,
    });
  });

  it.each([
    ['Reorg. Plan No. 7 of 1961, § 103', '§ 103'],
    ['Reorg. Plan No. 7 of 1961, § 302', '§ 302'],
  ])('can be printed among others: %s', (input, section) => {
    expect(answer(input)).toEqual({
      outcome: 'enclosing_provision',
      keys: ['/us/usc/t5a/reorgPlan/1961/7'],
      guidance: printed(section, 'Reorganization Plan No. 7 of 1961 (5 U.S.C. App.)'),
    });
  });

  it.each([
    // Section 2 has no (b), though section 1 does.
    ['Reorg. Plan No. 3 of 1970, § 2(b)', `${printed('§ 2')} No (b) was found in § 2.`],
    ['Reorg. Plan No. 3 of 1970, § 2(a)(9)', `${printed('§ 2(a)')} No (9) was found in § 2(a).`],
    ['Reorg. Plan No. 3 of 1970, § 3(a)', `${printed('§ 3')} No (a) was found in § 3.`],
  ])('is said to lack a label that another section has: %s', (input, guidance) => {
    expect(answer(input)).toMatchObject({ outcome: 'enclosing_provision', guidance });
  });

  it.each([
    ['Reorg. Plan No. 3 of 1970, § 9', '/us/usc/t5a/reorgPlan/1970/3', EPA, '§ 9'],
    // The President's message names a section of title 5.
    ['Reorg. Plan No. 3 of 1970, § 907', '/us/usc/t5a/reorgPlan/1970/3', EPA, '§ 907'],
    [
      'Reorg. Plan No. 7 of 1961, § 106',
      '/us/usc/t5a/reorgPlan/1961/7',
      'Reorganization Plan No. 7 of 1961 (5 U.S.C. App.)',
      '§ 106',
    ],
    [
      'Reorg. Plan No. 1 of 1949, § 2(a)',
      '/us/usc/t5a/reorgPlan/1949/1',
      'Reorganization Plan No. 1 of 1949 (5 U.S.C. App.)',
      '§ 2',
    ],
  ])('that the plan does not print is denied: %s', (input, key, plan, section) => {
    expect(answer(input)).toEqual({
      outcome: 'subdivision_not_found',
      keys: [key],
      guidance: `${plan} has no labelled parts and does not print ${section}.`,
    });
  });
});

describe('a plan without a section', () => {
  it('is found as before', () => {
    expect(answer('Reorganization Plan No. 3 of 1970')).toEqual({
      outcome: 'found',
      keys: ['/us/usc/t5a/reorgPlan/1970/3'],
      guidance: undefined,
    });
  });

  it('that does not exist is not found, whatever section is asked for', () => {
    expect(answer('Reorg. Plan No. 9 of 1970, § 2').outcome).toBe('not_found');
  });

  it.each([
    'Reorg. Plan No. 3 of 1970, §§ 2, 3',
    'Reorg. Plan No. 3 of 1970, 2',
    'Reorg. Plan No. 3 of 19701',
    'Reorg. Plan No. 3 of 1970, § 2 and § 3',
    '§ 2, Reorg. Plan No. 3 of 1970',
  ])('is refused with something else after it: %s', (input) => {
    expect(answer(input).outcome).toBe('unparsed');
  });
});
