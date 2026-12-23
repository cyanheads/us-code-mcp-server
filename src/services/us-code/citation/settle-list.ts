/**
 * @fileoverview Gives each later subdivision of a list its whole path. The labels say which level
 * it continues, and where they leave two open, the provision's markup and words do.
 * @module services/us-code/citation/settle-list
 */

import type { CitationLookup } from './citation-lookup.js';
import { formatPath } from './format-citation.js';
import { guidance } from './guidance.js';
import { continuedLevels, endOfRange } from './list-levels.js';
import type { ListItem } from './parsed-citation.js';
import type { ResolvedUnit } from './resolved-citation.js';
import { hasPath } from './select-provision.js';
import { pathsBetween } from './subdivision.js';

type Path = readonly string[];

/** An item with nothing left to settle. */
export type SettledItem =
  | Exclude<ListItem, { readonly kind: 'subdivision' }>
  | {
      /** Everything from one subdivision to another one beside it. */
      readonly kind: 'subdivisions';
      readonly from: Path;
      readonly number: string;
      readonly to: Path;
    };

/** The numbers a list goes through: sections of a title, rules of a set, articles. */
export interface Numbering {
  /** Citation of a number, or of a list of them. */
  cite(list: string): string;
  unitsOf(number: string): readonly ResolvedUnit[];
}

/** Items of one list whose level the text of a provision may decide. Each one is a lookup in it. */
const MAX_OPEN_ITEMS = 200;

/** Settles a list, or says why not. */
export function settleList(
  lookup: CitationLookup,
  items: readonly ListItem[],
  { cite, unitsOf }: Numbering,
): { readonly items: readonly SettledItem[] } | { readonly refusal: string } {
  const settled: SettledItem[] = [];
  let number = '';
  let path: Path = [];
  let openItems = 0;
  for (const item of items) {
    if (item.kind !== 'subdivision') {
      settled.push(item);
      [number, path] = item.kind === 'section' ? [item.number, item.path] : ['', []];
      continue;
    }
    const { isEnd, labels } = item;
    const written = formatPath(labels);
    const before = () => cite(number + formatPath(path));
    if (isEnd) {
      const to = endOfRange(path, labels);
      if (!to) return { refusal: guidance.leftover(`to ${written}`, before()) };
      settled[settled.length - 1] = { kind: 'subdivisions', number, from: path, to };
      path = to;
      continue;
    }
    let readings: readonly Path[] = continuedLevels(path, labels[0] ?? '').map((level) => [
      ...path.slice(0, level),
      ...labels,
    ]);
    if (readings.length > 1 && ++openItems <= MAX_OPEN_ITEMS) {
      const units = unitsOf(number);
      const there = readings.filter((reading) => hasPath(lookup, units, reading));
      if (there.length !== 1) {
        const choices = (there.length > 1 ? there : readings).map((reading) =>
          cite(number + formatPath(reading)),
        );
        return { refusal: guidance.openLevel(written, before(), choices, there.length > 1) };
      }
      readings = there;
    }
    const [only] = readings;
    if (!only || readings.length > 1) return { refusal: guidance.leftover(written, before()) };
    settled.push({ kind: 'section', number, path: only });
    path = only;
  }
  return { items: settled };
}

/**
 * Paths that a range of subdivisions names in some units, in the order of the Code. Empty when OLRC
 * does not mark both of its ends.
 */
export function pathsOf(
  lookup: CitationLookup,
  units: readonly ResolvedUnit[],
  from: Path,
  to: Path,
): readonly Path[] {
  const paths = units.flatMap(({ unit }) => pathsBetween(lookup.outline(unit.id), from, to));
  return [...new Set(paths)].map((path) => path.split('/'));
}

/**
 * Items that name exactly the last members of a range: one range that starts at the first of them.
 * A member that such a range would not start at, or would reach back from, stands alone before it.
 */
export function restOfRange(
  number: string,
  members: readonly Path[],
  to: Path,
  between: (from: Path) => readonly Path[],
): SettledItem[] {
  const alone: SettledItem[] = [];
  for (const [index, from] of members.entries()) {
    const rest = members.slice(index);
    if (rest.length > 1 && endOfRange(from, to)) {
      const named = between(from);
      const isSame =
        named.length === rest.length &&
        named.every((path, at) => path.join('/') === rest[at]?.join('/'));
      if (isSame) return [...alone, { kind: 'subdivisions', number, from, to }];
    }
    alone.push({ kind: 'section', number, path: from });
  }
  return alone;
}
