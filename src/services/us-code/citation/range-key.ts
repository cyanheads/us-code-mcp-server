/**
 * @fileoverview Keys that place a section or a subdivision among those beside it, so that a cited
 * range is found by what stands inside it.
 * @module services/us-code/citation/range-key
 */

import { runKeys } from './label-run.js';
import { sortKey } from './section-number.js';

/** A section, or a subdivision of one. */
export interface CitedProvision {
  readonly number: string;
  /** `c/3`, or empty for the whole section. */
  readonly path: string;
}

/**
 * Keys of a provision, which compare as plain text. A section has one. A subdivision has one for
 * each run that its label can belong to, and each holds the section and the labels around it, so
 * none lies between two keys of sections or of another level.
 */
export function placeKeys({ number, path }: CitedProvision): string[] {
  if (path === '') return [sortKey(number)];
  const at = path.lastIndexOf('/') + 1;
  return runKeys(path.slice(at)).map((run) => `(${sortKey(number)}/${path.slice(0, at)}${run}`);
}

/**
 * Keys of the two ends of a range. Its ends stand side by side: `551` and `559`, or `b/1` and
 * `b/9`. Of `a` and `c/1`, those are `a` and `c`. Undefined when the end does not come later, or
 * when the labels fit two runs, as `(i)` and `(v)` do.
 */
export function rangeKeys(from: CitedProvision, to: CitedProvision): [string, string] | undefined {
  if (from.number !== to.number) {
    const [low, high] = [sortKey(from.number), sortKey(to.number)];
    return low < high ? [low, high] : undefined;
  }
  const [starts, ends] = [from.path.split('/'), to.path.split('/')];
  const level = starts.findIndex((label, index) => label !== ends[index]);
  if (level < 0) return;
  const keysOf = (labels: readonly string[]) =>
    placeKeys({ number: from.number, path: labels.slice(0, level + 1).join('/') });
  const runOf = (key: string) => key.slice(0, key.lastIndexOf(' '));
  const highs = keysOf(ends);
  const pairs = keysOf(starts).flatMap((low) =>
    highs.filter((high) => runOf(low) === runOf(high) && low < high).map((high) => [low, high]),
  );
  const [[low = '', high = ''] = [], other] = pairs;
  return low && !other ? [low, high] : undefined;
}
