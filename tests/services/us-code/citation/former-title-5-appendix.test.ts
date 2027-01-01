/**
 * @fileoverview Tests for citations of the acts that stood in the title 5 appendix. Several of them
 * have a section with the same number, and the Code prints none of the numbers they were cited by.
 * @module tests/services/us-code/citation/former-title-5-appendix.test
 */

import { describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

/** Notes that print `5 U.S.C. App. (FACA § 6(a), (b))` and the like in the title 5 of today. */
const { lookup } = buildIndex(CODE, {
  revisionNotes: {
    'FACA:6': ['5 U.S.C. § 1005'],
    'FACA:10': ['5 U.S.C. § 1009'],
    'IGA:3': ['5 U.S.C. § 403'],
    'IGA:6': ['5 U.S.C. § 406'],
    'IGA:8A': ['5 U.S.C. § 409'],
    'EGA:101': ['5 U.S.C. § 13103'],
  },
});

function answer(input: string) {
  const { results } = resolveCitations([input], lookup, 25);
  expect(results).toHaveLength(1);
  return results[0];
}

const MOVED = 'The acts of the title 5 appendix were re-enacted in title 5.';
const only = (number: string, act: string, short: string, now: string) =>
  `${MOVED} One of them had a § ${number}, the ${act}, which revision notes call ${short}. Revision notes under 5 U.S.C. § ${now} list ${short} § ${number}.`;

describe('a section of the former title 5 appendix', () => {
  it.each([
    ['5 U.S.C. App. 2 § 10', only('10', 'Federal Advisory Committee Act', 'FACA', '1009')],
    ['5 U.S.C. App. II, § 10(a)', only('10', 'Federal Advisory Committee Act', 'FACA', '1009')],
    ['5 U.S.C. App. § 10', only('10', 'Federal Advisory Committee Act', 'FACA', '1009')],
    ['5 U.S.C. App. 3 § 8A', only('8A', 'Inspector General Act of 1978', 'IGA', '409')],
    ['5 U.S.C. App. 3 § 3', only('3', 'Inspector General Act of 1978', 'IGA', '403')],
    ['5 U.S.C. App. 4 § 101', only('101', 'Ethics in Government Act of 1978', 'EGA', '13103')],
  ])('gets the section whose revision notes list it: %s', (input, guidance) => {
    expect(answer(input)).toMatchObject({ outcome: 'not_found', units: [], guidance });
  });

  it('is told of every act with that number, since the citation does not settle which', () => {
    expect(answer('5 U.S.C. App. 3 § 6')).toMatchObject({
      outcome: 'not_found',
      units: [],
      guidance: `${MOVED} Several had a § 6, and the number after App. does not say which is meant. Revision notes call them FACA (Federal Advisory Committee Act) and IGA (Inspector General Act of 1978). Revision notes under 5 U.S.C. § 1005 list FACA § 6. Revision notes under 5 U.S.C. § 406 list IGA § 6.`,
    });
  });

  it.each([
    ['5 U.S.C. App. 3 § 99', 'no note lists the number'],
    ['5 U.S.C. App. 3', 'it names no section'],
  ])('is sent to the name of the act when %s: %s', (input) => {
    expect(answer(input)).toMatchObject({
      outcome: 'not_found',
      guidance: `${MOVED} Call uscode_search_sections with in: "names" and the act's name.`,
    });
  });

  it('leaves the other appendices as they are', () => {
    expect(answer('18 U.S.C. App. 3 § 6')?.outcome).toBe('found');
    expect(answer('50 U.S.C. App. § 6')?.guidance).toContain('section 6 of the former Appendix');
    expect(answer('5 U.S.C. § 552')?.outcome).toBe('found');
  });
});
