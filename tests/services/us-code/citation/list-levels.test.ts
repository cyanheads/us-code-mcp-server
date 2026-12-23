/**
 * @fileoverview Tests for which level of a path a later label continues, by the labels alone.
 * @module tests/services/us-code/citation/list-levels.test
 */

import { describe, expect, it } from 'vitest';
import { continuedLevels, endOfRange } from '@/services/us-code/citation/list-levels.js';

const labels = (path: string) => path.split('/').filter(Boolean);

describe('continuedLevels', () => {
  it.each([
    ['b/6', '7', [1]],
    ['a', 'k', [0]],
    ['a/1', 'b', [0]],
    ['a/10/A/ii', 'iii', [3]],
    ['b/1/C/iii/VI', 'v', [0, 3]],
    ['l/2/B/i', 'ii', [0, 3]],
    ['7/D', '11', [0]],
    ['b/3/D', 'former', []],
    ['a', 'ii', []],
    ['', 'a', []],
    ['a/1/A/i/I/aa/AA/1', '2', [1, 7]],
    ['a/1/A/i/I/aa/AA/1/a', '2', []],
  ])('after %s, (%s) continues %j', (path, label, levels) => {
    expect(continuedLevels(labels(path), label)).toEqual(levels);
  });
});

describe('endOfRange', () => {
  it.each([
    ['b/1', '9', 'b/9'],
    ['b/1', 'b/9', 'b/9'],
    ['B/1', 'b/9', 'b/9'],
    ['y', 'bb', 'bb'],
    // No numbering has it, so its place in the markup decides.
    ['a\u{2013}1', 'c', 'c'],
    ['c', 'c', 'c'],
    ['f', 'h/3', undefined],
    ['7/D', '11', undefined],
    ['b/1', 'c/9', undefined],
    ['b/9', '1', undefined],
    ['i', 'h', undefined],
  ])('of %s to %s is %s', (from, to, path) => {
    expect(endOfRange(labels(from), labels(to))?.join('/')).toBe(path);
  });
});
