/**
 * @fileoverview Reads a list of numbered provisions and of their subdivisions: `552(b)(6) and
 * (7)(C), 552a(b), and 553(b)\u{2013}(d)`. Sections, rules, and articles are listed the same way.
 * @module services/us-code/citation/read-list
 */

import { MARK, readPath, YEAR } from './citation-grammar.js';
import { formatPath } from './format-citation.js';
import type { ListItem } from './parsed-citation.js';
import type { Scanner } from './scanner.js';
import { sortKey } from './section-number.js';

/** How provisions of one kind are listed. The patterns are sticky. */
export interface ListGrammar {
  /** Citation of a number, or of the range from it to another, to say where reading stopped. */
  cite(number: string, to?: string): string;
  /** Stands between two items, with a word such as `\u{a7}` that can open the second. */
  readonly joint: RegExp;
  /** Has the number in its first group. */
  readonly number: RegExp;
  /** Whether two numbers can be the ends of a range. */
  readonly takesRanges: boolean;
}

export interface CitedList {
  readonly items: readonly ListItem[];
  /** The last number read, with what follows of its subdivisions. Undefined when there is none. */
  readonly last?: string;
}

const THROUGH = new RegExp(`,? ?(?:to|through|thru) (?:${MARK} ?)?`, 'iuy');
/** The dash of `(1)\u{2013}(9)`. One after a number can belong to the number. */
const DASH = /\u{2013}(?=\()/uy;
const IS_YEAR = new RegExp(`^${YEAR}$`);

/**
 * Whether a subdivision can go on from an item. No label is a year, so `(2018)` after `(b)(6)` is an
 * edition in the middle of a list, and the citation is another one after it.
 */
function canGoOn(
  item: ListItem | undefined,
): item is Exclude<ListItem, { readonly kind: 'range' }> {
  if (!item || item.kind === 'range') return false;
  const labels = item.kind === 'section' ? item.path : item.labels;
  return labels.length > 0 && !labels.some((label) => IS_YEAR.test(label));
}

/** Reads a list as far as it goes, and stops at the first thing that is not part of it. */
export function readList(
  scanner: Scanner,
  { cite, joint, number: numberPattern, takesRanges }: ListGrammar,
): CitedList {
  const items: ListItem[] = [];
  let last: string | undefined;
  let end = scanner.position;
  let isRange = false;
  for (;;) {
    const before = items.at(-1);
    const number = scanner.take(numberPattern)?.[1];
    const labels = readPath(scanner);
    if (number === undefined) {
      if (labels.length === 0 || !canGoOn(before)) break;
      // Three ends make no range: `(a) to (c) to (e)`.
      if (isRange && before.kind === 'subdivision' && before.isEnd) break;
      items.push({ kind: 'subdivision', isEnd: isRange, labels });
      last = `${last}${isRange ? ' to ' : ', '}${formatPath(labels)}`;
    } else if (isRange) {
      // Subdivisions have no place at either end of a range, and the end cannot sort first.
      if (before?.kind !== 'section' || before.path.length > 0 || labels.length > 0) break;
      if (sortKey(number) < sortKey(before.number)) break;
      items[items.length - 1] = { kind: 'range', from: before.number, to: number };
      last = cite(before.number, number);
    } else {
      items.push({ kind: 'section', number, path: labels });
      last = cite(number) + formatPath(labels);
    }
    end = scanner.position;
    const dash = labels.length > 0 ? scanner.take(DASH) : undefined;
    const canOpenRange = labels.length > 0 || takesRanges;
    isRange = (dash ?? (canOpenRange ? scanner.take(THROUGH) : undefined)) !== undefined;
    if (!isRange && !scanner.take(joint)) break;
  }
  scanner.position = end;
  return { items, ...(last !== undefined && { last }) };
}
