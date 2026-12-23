/**
 * @fileoverview Tests for the grammar and the order of section numbers.
 * @module tests/services/us-code/citation/section-number.test
 */

import { describe, expect, it } from 'vitest';
import {
  dashedRange,
  isSectionNumber,
  sectionNumbers,
  sortKey,
} from '@/services/us-code/citation/section-number.js';

/** Orders numbers by their keys as plain text, which is how SQLite compares them. */
function sorted(numbers: readonly string[]): string[] {
  return numbers.toSorted((a, b) => {
    const [left, right] = [sortKey(a), sortKey(b)];
    return left < right ? -1 : Number(left > right);
  });
}

/** The same numbers in an order that has nothing to do with the right one. */
function scrambled(numbers: readonly string[]): string[] {
  return numbers.toSorted((a, b) => ([...a].reverse().join() < [...b].reverse().join() ? -1 : 1));
}

describe('sortKey', () => {
  // Each run is in the order the Code prints it.
  it.each([
    [
      'letters after digits, and suffixes after both',
      '78a 78b 78c 78c–1 78c–5 78d 78d–1 78d–9 78e 78i 78j 78j–1 78j–2 78j–4 78k 78z 78aa 78aa–1 78bb 78qq',
    ],
    [
      'suffixes by value, with letters of their own',
      '1395w 1395w–1 1395w–3 1395w–3a 1395w–3b 1395w–4 1395w–6 1395w–21 1395w–27 1395w–27a 1395w–28 1395w–101 1395w–114 1395w–114a 1395w–114d 1395w–115 1395x 1395y 1395z',
    ],
    ['longer runs of letters after z', '1395y 1395z 1395yy 1395zz 1395aaa 1395aaa–1 1395bbb'],
    [
      'a lettered suffix between two numbers',
      '2000e–15 2000e–16 2000e–16a 2000e–16b 2000e–16c 2000e–17 2000f',
    ],
    ['double letters with suffixes', '300z–10 300aa–1 300aa–2 300aa–34 300bb–1 300bb–8 300cc'],
    ['plain numbers by value', '1 2 9 10 11 99 100 1000 1983 19531 300101'],
  ])('orders %s', (_rule, printed) => {
    const numbers = printed.split(' ');
    expect(scrambled(numbers)).not.toEqual(numbers);
    expect(sorted(scrambled(numbers))).toEqual(numbers);
  });

  it('puts 1a between 1 and 2, and 2252A between 2252 and 2253', () => {
    expect(sorted(['2', '1a', '1'])).toEqual(['1', '1a', '2']);
    expect(sorted(['2253', '2252A', '2252'])).toEqual(['2252', '2252A', '2253']);
  });

  it('gives numbers that differ only in case the same key', () => {
    expect(sortKey('2252A')).toBe(sortKey('2252a'));
    expect(sortKey('300AA–1B')).toBe(sortKey('300aa–1b'));
    expect(sortKey('2252A')).not.toBe(sortKey('2252'));
  });

  it('reads leading zeros as the number they pad', () => {
    expect(sortKey('0552')).toBe(sortKey('552'));
    expect(sortKey('0')).not.toBe(sortKey('10'));
  });

  it('orders digit runs too long for a JavaScript number', () => {
    const [small, large] = ['90071992547409921', '90071992547409922'];
    expect(sorted([large, small])).toEqual([small, large]);
  });

  it.each(['', ' ', 'a', '1983-', '1395w-4', '1983(a)', '1...1j', '3, 4', '–4'])(
    'refuses %j, which is no section number',
    (value) => {
      expect(() => sortKey(value)).toThrow(RangeError);
    },
  );
});

describe('isSectionNumber', () => {
  it.each(['1', '1j', '1395w–4', '78o–4a', '2000e–16a', '2252A', '300aa–34'])(
    'accepts %s',
    (value) => {
      expect(isSectionNumber(value)).toBe(true);
    },
  );

  it.each(['1983 ', 'IV', '12.1', '1983–', '1395w-4', '1395w—4'])('rejects %j', (value) => {
    expect(isSectionNumber(value)).toBe(false);
  });
});

describe('dashedRange', () => {
  it.each([
    ['3114–3116', ['3114', '3116']],
    ['77a–77aa', ['77a', '77aa']],
    ['668dd–668ee', ['668dd', '668ee']],
    ['9–11', ['9', '11']],
    // The number of one section, or one that is gone.
    ['1395w–4', undefined],
    ['300aa–1', undefined],
    ['276a–276a', undefined],
    ['5', undefined],
    ['1–2–3', undefined],
    ['1–b', undefined],
  ])('reads %s as %j', (number, ends) => {
    expect(dashedRange(number)).toEqual(ends);
  });
});

describe('sectionNumbers', () => {
  it('reads one number, a list, and a range from the identifiers OLRC writes', () => {
    expect(sectionNumbers('/us/usc/t42/s1395w–4')).toEqual({ numbers: ['1395w–4'], range: false });
    expect(sectionNumbers('/us/usc/t2/s3 /us/usc/t2/s4')).toEqual({
      numbers: ['3', '4'],
      range: false,
    });
    expect(sectionNumbers('/us/usc/t42/s1...1j')).toEqual({ numbers: ['1', '1j'], range: true });
  });

  it.each([
    '/us/usc/t18a/pl/96/456/s4',
    '/us/usc/t42/ch21',
    '/us/usc/t28a/courtRules/Civil/rule5',
    '/us/usc/t5a/reorgPlan/1970/2',
    '',
  ])('reads nothing from %j, which is not numbered within a title', (identifier) => {
    expect(sectionNumbers(identifier)).toBeUndefined();
  });
});
