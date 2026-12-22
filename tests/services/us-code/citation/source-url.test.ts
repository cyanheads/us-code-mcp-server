/**
 * @fileoverview Tests for links to uscode.house.gov.
 * @module tests/services/us-code/citation/source-url.test
 */

import { describe, expect, it } from 'vitest';
import { sourceUrl, sourceUrlPath } from '@/services/us-code/citation/source-url.js';
import type { UnitAddress, UnitAncestor } from '@/services/us-code/citation/unit-address.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

const { units, urlPaths } = buildIndex(CODE);

/** Link of the unit with a key. */
function linkTo(key: string): string | undefined {
  const unit = units.find((candidate) => candidate.key === key);
  if (!unit) throw new Error(`The test data holds no ${key}`);
  const path = urlPaths.get(unit);
  return path === undefined ? undefined : sourceUrl(path);
}

function address(unit: Partial<UnitAddress> & Pick<UnitAddress, 'kind' | 'title'>): UnitAddress {
  return { ancestors: [], heading: '', occurrence: 1, ...unit };
}

describe('sourceUrl', () => {
  it.each([
    ['a section', '/us/usc/t42/s1983', 'https://uscode.house.gov/us/usc/t42/s1983/'],
    [
      'a section with a dash in its number',
      '/us/usc/t42/s1395w–4',
      'https://uscode.house.gov/us/usc/t42/s1395w-4/',
    ],
    [
      'the first of two sections with one number',
      '/us/usc/t28/s1932~1',
      'https://uscode.house.gov/us/usc/t28/s1932/',
    ],
    ['the second', '/us/usc/t28/s1932~2', 'https://uscode.house.gov/us/usc/t28/s1932-1/'],
    [
      'a placeholder for a range, by its first number',
      '/us/usc/t42/s1...1j',
      'https://uscode.house.gov/us/usc/t42/s1/',
    ],
    [
      'a placeholder for a list, by its first number',
      '/us/usc/t2/s3 /us/usc/t2/s4',
      'https://uscode.house.gov/us/usc/t2/s3/',
    ],
    [
      'a placeholder whose first number a live section already has',
      '/us/usc/t10/s2891 /us/usc/t10/s2892',
      'https://uscode.house.gov/us/usc/t10/s2891-1/',
    ],
    [
      'a section of an appendix act',
      '/us/usc/t18a/pl/96/456/s4',
      'https://uscode.house.gov/us/usc/t18a/pl/96/456/s4/',
    ],
    [
      'a criminal rule',
      '/us/usc/t18a/courtRules/Crim/rule11',
      'https://uscode.house.gov/us/usc/t18a/courtRules/Crim/tIV/rule11/',
    ],
    [
      'a civil rule',
      '/us/usc/t28a/courtRules/Civil/rule5~1',
      'https://uscode.house.gov/us/usc/t28a/courtRules/Civil/tII/rule5/',
    ],
    [
      'an appellate rule',
      '/us/usc/t28a/courtRules/App/rule4',
      'https://uscode.house.gov/us/usc/t28a/courtRules/App/tII/rule4/',
    ],
    [
      'a rule of evidence',
      '/us/usc/t28a/courtRules/Evid/rule702',
      'https://uscode.house.gov/us/usc/t28a/courtRules/Evid/aVII/rule702/',
    ],
    [
      'a bankruptcy rule in a part',
      '/us/usc/ptVII/rule7012',
      'https://uscode.house.gov/us/usc/t11a/courtRules/Bankr/ptVII/rule7012/',
    ],
    [
      'a bankruptcy rule outside the parts',
      '/us/usc/rule1001',
      'https://uscode.house.gov/us/usc/t11a/courtRules/Bankr/rule1001/',
    ],
    [
      'a Social Security rule',
      '/us/usc/t28a/courtRules/Civil/rule6~2',
      'https://uscode.house.gov/us/usc/t28a/courtRules/Civil/socialSecurity/rule6/',
    ],
    [
      'an admiralty rule',
      '/us/usc/t28a/courtRules/Civil/ruleE',
      'https://uscode.house.gov/us/usc/t28a/courtRules/Civil/admiralty/ruleE/',
    ],
    [
      'a reorganization plan',
      '/us/usc/t5a/reorgPlan/1970/2',
      'https://uscode.house.gov/us/usc/t5a/reorgPlans/1970/2/',
    ],
    ['a title', '/us/usc/t42', 'https://uscode.house.gov/us/usc/t42/'],
    ['an appendix', '/us/usc/t28a', 'https://uscode.house.gov/us/usc/t28a/'],
    [
      'the title 50 appendix, which has no identifier',
      '/us/usc/t50a',
      'https://uscode.house.gov/us/usc/t50a/',
    ],
  ])('links %s', (_what, key, url) => {
    expect(linkTo(key)).toBe(url);
  });

  it.each([
    ['a chapter', '/us/usc/t42/ch21'],
    ['one of two chapters with one number', '/us/usc/t26/stD/ch38~1'],
    ['a part', '/us/usc/t5/ptI'],
    ['an appellate form', '/us/usc/t28a/courtRules/App/1A'],
    ['a set of rules', '/us/usc/t28a/courtRules/Civil'],
    ['a title of a set of rules', '/us/usc/t28a/courtRules/Civil/tII'],
    ['an act in the title 18 appendix', '/us/usc/t18a/pl/96/456'],
    ['a title 18 appendix placeholder', '/us/usc/t18a/~1/~1'],
    ['a title 5 appendix placeholder', '/us/usc/t5a/~1/~1'],
  ])('gives no link for %s', (_what, key) => {
    expect(linkTo(key)).toBeUndefined();
  });

  it('counts on for the third unit at one address', () => {
    const third = address({
      kind: 'section',
      title: '28',
      identifier: '/us/usc/t28/s1932',
      occurrence: 3,
    });
    expect(sourceUrlPath(third)).toBe('/us/usc/t28/s1932-2/');
  });

  it('leaves out the group of a rule that stands under a level', () => {
    const level: UnitAncestor = {
      kind: 'level',
      heading: 'SUPPLEMENTAL RULES FOR ADMIRALTY OR MARITIME CLAIMS AND ASSET FORFEITURE ACTIONS',
    };
    const rule = address({
      kind: 'courtRule',
      title: '28a',
      identifier: '/us/usc/t28a/courtRules/Civil/ruleA',
      ancestors: [level],
    });
    expect(sourceUrlPath(rule)).toBe('/us/usc/t28a/courtRules/Civil/admiralty/ruleA/');
  });

  it('gives no two units the same link', () => {
    const paths = [...urlPaths.values()];
    expect(new Set(paths).size).toBe(paths.length);
  });
});
