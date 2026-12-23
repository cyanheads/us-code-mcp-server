/**
 * @fileoverview Tests for the citations printed with each unit.
 * @module tests/services/us-code/citation/format-citation.test
 */

import { describe, expect, it } from 'vitest';
import {
  formatCitation,
  formatLaw,
  formatLawSection,
  formatRange,
} from '@/services/us-code/citation/format-citation.js';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { sourceUrl } from '@/services/us-code/citation/source-url.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

const { addresses, lookup, units, urlPaths } = buildIndex(CODE);

const answersTo = (citation: string) => resolveCitations([citation], lookup, 25).results;

function citationOf(key: string): string | undefined {
  const unit = units.find((candidate) => candidate.key === key);
  const address = unit && addresses.get(unit);
  if (!address) throw new Error(`The test data holds no ${key}`);
  return formatCitation(address);
}

describe('formatCitation', () => {
  it.each([
    ['/us/usc/t42/s1983', '42 U.S.C. § 1983'],
    ['/us/usc/t42/s1395w–4', '42 U.S.C. § 1395w–4'],
    ['/us/usc/t18/s2252A', '18 U.S.C. § 2252A'],
    ['/us/usc/t28/s1932~1', '28 U.S.C. § 1932'],
    ['/us/usc/t28/s1932~2', '28 U.S.C. § 1932'],
    ['/us/usc/t42/s1...1j', '42 U.S.C. §§ 1 to 1j'],
    ['/us/usc/t42/s3 /us/usc/t42/s4', '42 U.S.C. §§ 3, 4'],
    ['/us/usc/t28a/courtRules/Civil/rule5~1', 'Fed. R. Civ. P. 5'],
    ['/us/usc/t28a/courtRules/Civil/rule5~2', 'Fed. R. Civ. P. Supp. Rule 5 (Social Security)'],
    ['/us/usc/t28a/courtRules/Civil/ruleE', 'Fed. R. Civ. P. Supp. Rule E (Admiralty)'],
    ['/us/usc/t18a/courtRules/Crim/rule11', 'Fed. R. Crim. P. 11'],
    ['/us/usc/t28a/courtRules/Evid/rule702', 'Fed. R. Evid. 702'],
    ['/us/usc/t28a/courtRules/App/rule4', 'Fed. R. App. P. 4'],
    ['/us/usc/rule1001', 'Fed. R. Bankr. P. 1001'],
    ['/us/usc/ptVII/rule7012', 'Fed. R. Bankr. P. 7012'],
    ['/us/usc/t5a/reorgPlan/1970/2', 'Reorganization Plan No. 2 of 1970 (5 U.S.C. App.)'],
    ['/us/usc/t5a/reorgPlan/1940/III', 'Reorganization Plan No. III of 1940 (5 U.S.C. App.)'],
    ['/us/usc/t18a/pl/96/456/s4', 'Pub. L. 96–456, § 4 (18 U.S.C. App.)'],
    ['/us/usc/t42', 'Title 42'],
    ['/us/usc/t28a', '28 U.S.C. App.'],
    ['/us/usc/t50a', '50 U.S.C. App.'],
    ['/us/usc/t42/ch21', '42 U.S.C. ch. 21'],
    ['/us/usc/t26/stD/ch38~2', '26 U.S.C. ch. 38'],
  ])('cites %s as %s', (key, citation) => {
    expect(citationOf(key)).toBe(citation);
  });

  it.each([
    ['a subchapter', '/us/usc/t42/ch21/schI'],
    ['a subtitle', '/us/usc/t26/stD'],
    ['an appellate form', '/us/usc/t28a/courtRules/App/1A'],
    ['a title inside a set of rules', '/us/usc/t28a/courtRules/Civil/tII'],
    ['a placeholder without an identifier', '/us/usc/t18a/~1/~1'],
  ])('gives %s no citation', (_what, key) => {
    expect(citationOf(key)).toBeUndefined();
  });
});

describe('what is printed for a unit', () => {
  const cited = units.filter(({ citation }) => citation !== undefined);

  it('covers every kind of unit that has a citation', () => {
    expect(new Set(cited.map(({ kind }) => kind))).toEqual(
      new Set(['appendix', 'chapter', 'courtRule', 'reorganizationPlan', 'section', 'title']),
    );
  });

  it('leads back to a set that holds the unit, from its citation', () => {
    const lost = cited.filter(({ citation = '', id }) => {
      const answers = answersTo(citation);
      return !answers.some(
        ({ outcome, units: found }) =>
          (outcome === 'found' || outcome === 'ambiguous') &&
          found.some(({ unit }) => unit.id === id),
      );
    });
    expect(lost.map(({ citation, key }) => `${key}: ${citation}`)).toEqual([]);
  });

  it('leads back to that unit alone, from its key', () => {
    const lost = units.filter(({ id, key }) => {
      const [answer, ...others] = answersTo(key);
      const [first, ...rest] = answer?.units ?? [];
      return (
        answer?.outcome !== 'found' ||
        first?.unit.id !== id ||
        first.matchedBy !== 'key' ||
        rest.length + others.length > 0
      );
    });
    expect(lost.map(({ key }) => key)).toEqual([]);
  });

  it('leads back to that unit alone, from its link', () => {
    const lost = [...urlPaths].filter(([unit, path]) => {
      const [answer] = answersTo(sourceUrl(path));
      return answer?.outcome !== 'found' || answer.units[0]?.unit.id !== unit.id;
    });
    expect(lost.map(([, path]) => path)).toEqual([]);
  });
});

describe('formatLaw', () => {
  it.each([
    ['117-228', 'Pub. L. 117–228'],
    ['1934-06-06/404', 'June 6, 1934, ch. 404'],
    ['1914-09-26/311', 'Sept. 26, 1914, ch. 311'],
    ['1901-03-03/854', 'Mar. 3, 1901, ch. 854'],
    ['1941-12-07/561', 'Dec. 7, 1941, ch. 561'],
    ['rs', 'R.S.'],
  ])('prints %s as %s', (law, citation) => {
    expect(formatLaw(law)).toBe(citation);
  });
});

describe('formatRange', () => {
  it.each([
    ['5', '551', '559', '5 U.S.C. §§ 551 to 559'],
    ['15', '80a–1', '80b–2', '15 U.S.C. §§ 80a–1 to 80b–2'],
    ['5', '552(b)(1)', '(b)(9)', '5 U.S.C. § 552(b)(1) to (b)(9)'],
  ])(
    'prints a range of title %s from %s to %s, which reads back',
    (title, first, last, citation) => {
      expect(formatRange(title, first, last)).toBe(citation);
      expect(parseCitation(citation)).toMatchObject({ kind: 'sections', title });
    },
  );
});

describe('formatLawSection', () => {
  it.each([
    ['93-112', '504', 'Pub. L. 93–112, § 504'],
    ['1934-06-06/404', '10', 'June 6, 1934, ch. 404, § 10'],
    ['rs', '1977A', 'R.S. § 1977A'],
  ])('prints section %s of %s', (law, section, citation) => {
    expect(formatLawSection(law, section)).toBe(citation);
  });
});
