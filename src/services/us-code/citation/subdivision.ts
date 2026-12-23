/**
 * @fileoverview Finds a subdivision path in a unit's outline, says where the path stops when it
 * goes past it, and makes the keys subdivisions are addressed by.
 * @module services/us-code/citation/subdivision
 */

/**
 * One marked subdivision: path (`c/3`), heading, and offsets into the unit's text. `start` to `end`
 * holds the subdivision, and `childStart` is where its first child opens. A unit's entries are in
 * document order, so an entry's descendants follow it directly.
 */
export type OutlineEntry = readonly [
  path: string,
  heading: string | null | undefined,
  start: number,
  childStart: number,
  end: number,
];

/** What a path leads to in one unit. Indices are positions in the unit's outline. */
export type PathMatch =
  | { readonly kind: 'found'; readonly indices: readonly number[] }
  | {
      /** The path stops at the levels in `indices`, or at the unit itself when there are none. */
      readonly kind: 'past_markup';
      readonly depth: number;
      readonly indices: readonly number[];
    };

function commonCase(a: string, b: string): number {
  let same = 0;
  for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++;
  return same;
}

/** Entries with this path, exact case first and any case after that. */
function entriesAt(outline: readonly OutlineEntry[], path: string): number[] {
  const exact: number[] = [];
  const folded: number[] = [];
  const lower = path.toLowerCase();
  outline.forEach(([candidate], index) => {
    if (candidate === path) exact.push(index);
    else if (candidate.length === path.length && candidate.toLowerCase() === lower) {
      folded.push(index);
    }
  });
  if (exact.length > 0 || folded.length < 2) return exact.length > 0 ? exact : folded;
  // `(A)(i)` can fold to both `a/i` and `a/I`. The one written most alike is meant.
  const likeness = folded.map((index) => commonCase(outline[index]?.[0] ?? '', path));
  const best = Math.max(...likeness);
  return folded.filter((_, position) => likeness[position] === best);
}

/**
 * Looks a path up in a unit's outline. Levels are tried from the top, so the work done for a path
 * does not depend on how far it runs past the markup.
 */
export function matchPath(outline: readonly OutlineEntry[], labels: readonly string[]): PathMatch {
  const deepest = outline.reduce((most, [path]) => Math.max(most, path.split('/').length), 0);
  if (labels.length <= deepest) {
    const indices = entriesAt(outline, labels.join('/'));
    if (indices.length > 0) return { kind: 'found', indices };
  }
  for (let depth = Math.min(labels.length - 1, deepest); depth > 0; depth--) {
    const indices = entriesAt(outline, labels.slice(0, depth).join('/'));
    if (indices.length > 0) return { kind: 'past_markup', depth, indices };
  }
  return { kind: 'past_markup', depth: 0, indices: [] };
}

/**
 * Looks up the path part of a key, where `~n` picks one of several entries with the same path:
 * `t~2`, or `t/1~2` for the second entry whose path is `t/1`. `t~2/1` stays inside the second `t`.
 * Undefined when a `~n` picks nothing.
 */
export function matchKeyPath(
  outline: readonly OutlineEntry[],
  path: string,
): PathMatch | undefined {
  const segments = path.split('/');
  const labels = segments.map((segment) => segment.replace(/~\d+$/, ''));
  let inside = (_index: number): boolean => true;
  for (const [level, segment] of segments.entries()) {
    const occurrence = /~(\d+)$/.exec(segment)?.[1];
    if (occurrence === undefined) continue;
    const entries = entriesAt(outline, labels.slice(0, level + 1).join('/')).filter(inside);
    const picked = entries[Number(occurrence) - 1];
    if (picked === undefined) return;
    if (level === segments.length - 1) return { kind: 'found', indices: [picked] };
    const end = outline[picked]?.[4] ?? 0;
    inside = (index) => index > picked && (outline[index]?.[2] ?? end) < end;
  }
  const match = matchPath(outline, labels);
  if (match.kind === 'past_markup') return match;
  const indices = match.indices.filter(inside);
  return indices.length > 0 ? { kind: 'found', indices } : undefined;
}

/**
 * Paths from one subdivision to another beside it, ends included, in document order. Empty when one
 * of the two is not marked, or the markup has the second before the first.
 */
export function pathsBetween(
  outline: readonly OutlineEntry[],
  from: readonly string[],
  to: readonly string[],
): string[] {
  const [start, end] = [matchPath(outline, from), matchPath(outline, to)];
  if (start.kind !== 'found' || end.kind !== 'found') return [];
  // A path that occurs twice opens two ranges, each up to the next end. One without an end is none.
  const spans = start.indices.flatMap((first) => {
    const last = end.indices.find((index) => index >= first);
    return last === undefined ? [] : [[first, last] as const];
  });
  const levelOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
  const paths = spans.flatMap(([first, last]) => {
    const level = levelOf(outline[first]?.[0] ?? '');
    const inside = outline.slice(first, last + 1).map(([path]) => path);
    return inside.filter((path) => levelOf(path) === level);
  });
  return [...new Set(paths)];
}

/** The innermost label of the entry at a position: `3` for the path `c/3`. */
export function labelAt(outline: readonly OutlineEntry[], index: number): string {
  return outline[index]?.[0].split('/').at(-1) ?? '';
}

/** Outermost entries inside a level, or at the top of the unit when no level is given. */
export function childIndices(outline: readonly OutlineEntry[], parent?: number): number[] {
  const end = parent === undefined ? Number.POSITIVE_INFINITY : (outline[parent]?.[4] ?? 0);
  const children: number[] = [];
  let closed = 0;
  for (let index = parent === undefined ? 0 : parent + 1; index < outline.length; index++) {
    const entry = outline[index];
    if (!entry || entry[2] >= end) break;
    if (entry[2] < closed) continue;
    children.push(index);
    closed = entry[4];
  }
  return children;
}

/**
 * Keys of a unit's subdivisions, by outline position: the unit's key and the path, with `~n` at the
 * end when the path occurs more than once in the unit.
 */
export function subdivisionKeys(unitKey: string, outline: readonly OutlineEntry[]): string[] {
  const totals = new Map<string, number>();
  for (const [path] of outline) totals.set(path, (totals.get(path) ?? 0) + 1);
  const seen = new Map<string, number>();
  return outline.map(([path]) => {
    const key = `${unitKey}/${path}`;
    if (totals.get(path) === 1) return key;
    const occurrence = (seen.get(path) ?? 0) + 1;
    seen.set(path, occurrence);
    return `${key}~${occurrence}`;
  });
}
