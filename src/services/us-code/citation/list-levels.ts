/**
 * @fileoverview Which level of a subdivision path a later item of a list continues, by the labels
 * alone.
 * @module services/us-code/citation/list-levels
 */

import { isBefore, isNumbered, isSameKind } from './label-run.js';

/** OLRC marks eight levels at most. */
const MAX_LEVELS = 8;

/**
 * Levels of a path whose label the first label of a later item can take the place of, as positions
 * from 0, outermost first. After `(b)(6)`, the `(7)` of `and (7)(C)` continues level 1. After
 * `(l)(2)(B)(i)`, `(ii)` can continue level 0 or 3: `(ii)` follows both `(i)` and, as a double
 * letter, `(l)`. Empty when no label is of its kind, and for a path deeper than any OLRC marks.
 */
export function continuedLevels(path: readonly string[], label: string): number[] {
  if (path.length > MAX_LEVELS) return [];
  return path.flatMap((earlier, level) => (isSameKind(earlier, label) ? [level] : []));
}

/**
 * Whole path of the end of a range, from the path of its start and the labels written after `to`:
 * `(b)(9)` for `(b)(1)` and `(9)`, or for `(b)(1)` and `(b)(9)`. Undefined when the two do not stand
 * side by side, or the end comes first.
 */
export function endOfRange(
  from: readonly string[],
  labels: readonly string[],
): readonly string[] | undefined {
  const shared = from.length - labels.length;
  if (shared < 0) return;
  const to = [...from.slice(0, shared), ...labels];
  const isBeside = to
    .slice(0, -1)
    .every((label, level) => label.toLowerCase() === from[level]?.toLowerCase());
  const [first = '', last = ''] = [from.at(-1), to.at(-1)];
  // `(a\u{2013}1)` belongs to no numbering. Where the markup has it says whether it is in the range.
  const isRun =
    first === last || isSameKind(first, last) || !(isNumbered(first) && isNumbered(last));
  return isBeside && isRun && !isBefore(last, first) ? to : undefined;
}
