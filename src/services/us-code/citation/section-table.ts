/**
 * @fileoverview Looks section numbers up among the numbers one title holds: by name, inside a
 * placeholder's range, between two ends, and nearest to a number that does not exist.
 * @module services/us-code/citation/section-table
 */

import { sortKey } from './section-number.js';

/** One number, or one range of numbers, that a section answers to. */
export interface SectionRecord {
  /** Sort key of the last number. Equal to `lo` in tier 1. */
  readonly hi: string;
  /** Sort key of the first number. */
  readonly lo: string;
  /** 1 for a number the identifier names, alone or in a list. 2 for a range placeholder. */
  readonly tier: 1 | 2;
  /** Id of the unit. Ids run in document order. */
  readonly unit: number;
}

/** Two section numbers that stand for everything between them. */
export interface SectionRange {
  readonly from: string;
  readonly to: string;
}

const PLAIN_DIGITS = /^\d+$/;

/** `1544` for the end of `1531-44`, and any other end as it is. */
function wholeEnd(from: string, to: string): string {
  return PLAIN_DIGITS.test(from) && PLAIN_DIGITS.test(to) && to.length < from.length
    ? from.slice(0, from.length - to.length) + to
    : to;
}

/** Each way to split `A-B` in two at a dash. `300aa-1-300aa-34` has three. */
function* splits(number: string): Generator<SectionRange> {
  for (let at = number.indexOf('\u{2013}'); at > 0; at = number.indexOf('\u{2013}', at + 1)) {
    yield { from: number.slice(0, at), to: number.slice(at + 1) };
  }
}

/** The range `A-B` could mean if it is one, for suggesting it. */
export function suggestRange(number: string): SectionRange | undefined {
  for (const { from, to } of splits(number)) {
    const end = wholeEnd(from, to);
    if (sortKey(end) > sortKey(from)) return { from, to: end };
  }
  return;
}

/** Section numbers of one title. */
export class SectionTable {
  readonly #byNumber: ReadonlyMap<string, readonly SectionRecord[]>;
  readonly #ordered: readonly SectionRecord[];
  readonly #rangeEnds: ReadonlySet<string>;
  readonly #ranges: readonly SectionRecord[];

  constructor(records: readonly SectionRecord[]) {
    this.#ordered = records.toSorted((a, b) => {
      if (a.lo !== b.lo) return a.lo < b.lo ? -1 : 1;
      return a.unit - b.unit;
    });
    const byTier = Map.groupBy(this.#ordered, ({ tier }) => tier);
    this.#byNumber = Map.groupBy(byTier.get(1) ?? [], ({ lo }) => lo);
    this.#ranges = byTier.get(2) ?? [];
    this.#rangeEnds = new Set(this.#ranges.flatMap(({ lo, hi }) => [lo, hi]));
  }

  /** Units whose identifier names the number, alone or in a list. */
  named(number: string): number[] {
    return (this.#byNumber.get(sortKey(number)) ?? []).map(({ unit }) => unit);
  }

  /**
   * Range placeholders around a number. They answer only when nothing names it: 26 U.S.C. 4225 is
   * live inside the bounds of the repealed range 4220 to 4225.
   */
  enclosing(number: string): number[] {
    const key = sortKey(number);
    return this.#ranges.filter(({ lo, hi }) => lo <= key && key <= hi).map(({ unit }) => unit);
  }

  /** Whether some identifier prints the number, be it as the end of a range. */
  names(number: string): boolean {
    const key = sortKey(number);
    return this.#byNumber.has(key) || this.#rangeEnds.has(key);
  }

  /**
   * Units between two numbers, ends included, in document order. A range placeholder that opens
   * before `from` counts only when `from` leads to it.
   */
  between({ from, to }: SectionRange): number[] {
    const first = sortKey(from);
    const last = sortKey(to);
    const straddles = (record: SectionRecord) =>
      record.tier === 2 && record.lo < first && first <= record.hi && !this.#byNumber.has(first);
    const units = this.#ordered
      .filter((record) => (record.lo >= first && record.lo <= last) || straddles(record))
      .map(({ unit }) => unit);
    return [...new Set(units)].sort((a, b) => a - b);
  }

  /**
   * Reads `A-B`, which names no section here, as a range. Without the plural mark both ends must
   * be printed in the title, because `2000e-99` is a wrong section number and not a range. With it,
   * the first is enough, and a shorter plain end takes the leading digits of the first
   * (`§§ 1531-44`).
   */
  readDashRange(number: string, plural: boolean): SectionRange | undefined {
    for (const { from, to } of splits(number)) {
      if (!this.names(from)) continue;
      if (this.names(to) && sortKey(to) > sortKey(from)) return { from, to };
      const end = wholeEnd(from, to);
      if (plural && sortKey(end) > sortKey(from)) return { from, to: end };
    }
    return;
  }

  /**
   * Up to two numbers on each side of one that does not exist, in order.
   *
   * @param print gives the number or numbers a unit prints.
   */
  nearest(number: string, print: (unit: number) => string): string[] {
    const key = sortKey(number);
    let at = this.#ordered.findIndex(({ lo }) => lo > key);
    if (at < 0) at = this.#ordered.length;
    // Repeated numbers and lists hold several records each, so look at more than two.
    const printed = (from: number, to: number) => [
      ...new Set(this.#ordered.slice(Math.max(0, from), to).map(({ unit }) => print(unit))),
    ];
    return [...printed(at - 8, at).slice(-2), ...printed(at, at + 8).slice(0, 2)];
  }
}
