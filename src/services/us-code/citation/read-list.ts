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
  /** Looks ahead at a parenthesis that is no label of a subdivision: the `(FRE)` of `702 (FRE)`. */
  readonly endOfPath?: RegExp;
  /** Stands between two items, with a word such as `\u{a7}` that can open the second. */
  readonly joint: RegExp;
  /** Has the number in its first group. */
  readonly number: RegExp;
  /** Whether an item in the list may carry its own `et seq.` or `ff.`. */
  readonly takesEtSeq?: boolean;
  /** Whether two numbers can be the ends of a range. */
  readonly takesRanges: boolean;
}

export interface CitedList {
  readonly items: readonly ListItem[];
  /** The last number read, with what follows of its subdivisions. Undefined when there is none. */
  readonly last?: string;
}

const THROUGH = new RegExp(`,? ?(?:to|through|thru) (?:${MARK} ?)?`, 'iuy');
/** Per-item `et seq.` / `et. seq.` / `et seqq.` / `ff.` inside a section list. */
const ET_SEQ = /,? (et\.? seqq?|ff)\.?(?![0-9a-z])/iuy;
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
  if (item.kind === 'section' && item.etSeq) return false;
  const labels = item.kind === 'section' ? item.path : item.labels;
  return labels.length > 0 && !labels.some((label) => IS_YEAR.test(label));
}

/** Reads a list as far as it goes, and stops at the first thing that is not part of it. */
export function readList(
  scanner: Scanner,
  { cite, endOfPath, joint, number: numberPattern, takesEtSeq = false, takesRanges }: ListGrammar,
): CitedList {
  const items: ListItem[] = [];
  let last: string | undefined;
  let end = scanner.position;
  let isRange = false;
  for (;;) {
    const before = items.at(-1);
    const number = scanner.take(numberPattern)?.[1];
    const labels = readPath(scanner, endOfPath);
    let hasEtSeq = false;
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
      const sequel = takesEtSeq ? scanner.take(ET_SEQ)?.[1] : undefined;
      hasEtSeq = sequel !== undefined;
      const isFf = sequel?.toLowerCase() === 'ff';
      items.push({
        kind: 'section',
        number,
        path: labels,
        ...(hasEtSeq && { etSeq: true, ...(isFf && { ff: true }) }),
      });
      last = cite(number) + formatPath(labels) + (hasEtSeq ? (isFf ? ' ff.' : ' et seq.') : '');
    }
    end = scanner.position;
    const dash = !hasEtSeq && labels.length > 0 ? scanner.take(DASH) : undefined;
    const canOpenRange = !hasEtSeq && (labels.length > 0 || takesRanges);
    isRange = (dash ?? (canOpenRange ? scanner.take(THROUGH) : undefined)) !== undefined;
    if (!isRange && !scanner.take(joint)) break;
  }
  scanner.position = end;
  return { items, ...(last !== undefined && { last }) };
}
