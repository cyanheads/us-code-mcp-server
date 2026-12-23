/**
 * @fileoverview Tests for the keys that say whether a section or a subdivision stands inside a
 * range.
 * @module tests/services/us-code/citation/range-key.test
 */

import { describe, expect, it } from 'vitest';
import { placeKeys, rangeKeys } from '@/services/us-code/citation/range-key.js';

/** `552(b)(1)` as a number and a path. */
function provision(printed: string) {
  const [number = '', ...labels] = printed.split(/[()]+/).filter(Boolean);
  return { number, path: labels.join('/') };
}

/** Which of some provisions stand strictly inside a range. */
function inside(from: string, to: string, provisions: readonly string[]): string[] {
  const [low, high] = rangeKeys(provision(from), provision(to)) ?? [];
  if (low === undefined || high === undefined) return [];
  return provisions.filter((each) =>
    placeKeys(provision(each)).some((key) => low < key && key < high),
  );
}

describe('a range of sections', () => {
  it.each([
    ['551', '559', ['550', '551', '551a', '555', '559', '559a', '5510'], ['551a', '555']],
    ['9', '11', ['1', '9a', '10', '100'], ['9a', '10']],
    [
      '80a\u{2013}1',
      '80b\u{2013}2',
      ['80a', '80a\u{2013}64', '80b', '80b\u{2013}1', '80b\u{2013}3'],
      ['80a\u{2013}64', '80b', '80b\u{2013}1'],
    ],
    ['77a', '77aa', ['77', '77b', '77z', '77aa', '77bb'], ['77b', '77z']],
    ['354(b)', '360', ['354', '355', '354(c)', '355(a)'], ['355']],
  ])('from %s to %s', (from, to, provisions, expected) => {
    expect(inside(from, to, provisions)).toEqual(expected);
  });

  it.each([
    ['559', '551'],
    ['551', '551'],
    ['460l\u{2013}4', '11'],
  ])('from %s to %s is none', (from, to) => {
    expect(rangeKeys(provision(from), provision(to))).toBeUndefined();
  });
});

describe('a range of subdivisions', () => {
  const SIBLINGS = [
    '552',
    '552(b)',
    '552(b)(1)',
    '552(b)(2)',
    '552(b)(10)',
    '552(b)(12)',
    '552(b)(2)(A)',
    '552(c)(2)',
    '553(b)(2)',
  ];

  it.each([
    ['552(b)(1)', '552(b)(12)', SIBLINGS, ['552(b)(2)', '552(b)(10)']],
    ['552(a)', '552(d)', [...SIBLINGS, '552(c)', '552(C)', '552(cc)'], ['552(b)', '552(c)']],
    [
      '5(a)(1)(A)(i)',
      '5(a)(1)(A)(iv)',
      ['5(a)(1)(A)(ii)', '5(a)(1)(A)(v)', '5(ii)'],
      ['5(a)(1)(A)(ii)'],
    ],
    // The end of another level closes the range at the label it stands under.
    ['592(a)', '592(c)(1)', ['592(b)', '592(c)', '592(b)(1)'], ['592(b)']],
    ['907(d)(1)(C)', '907(f)', ['907(d)(1)(D)', '907(e)', '907(f)'], ['907(e)']],
    ['11(A)', '11(G)', ['11(B)', '11(b)', '11(2)'], ['11(B)']],
  ])('from %s to %s', (from, to, provisions, expected) => {
    expect(inside(from, to, provisions)).toEqual(expected);
  });

  it.each([
    // `(iii)` is inside as a roman number, and `(k)` as a letter. The labels do not say which.
    ['5(a)(i)', '5(a)(v)'],
    ['5(b)(9)', '5(b)(1)'],
    ['5(b)', '5(b)'],
    ['5(b)', '5(2)'],
    ['5(b)', '5(b)(2)'],
    ['5', '5(b)'],
    ['5(y)', '5(bb)'],
    ['5(a)', '5(repealed)'],
  ])('from %s to %s holds nothing that the labels can tell', (from, to) => {
    expect(rangeKeys(provision(from), provision(to))).toBeUndefined();
  });

  it('is asked for with no more work for a label of any length', () => {
    expect(placeKeys(provision(`5(${'a'.repeat(100_000)})`))).toEqual([]);
  });
});
