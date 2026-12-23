/**
 * @fileoverview Subdivision labels as members of a numbered run: which run a label can belong to,
 * and which of two labels comes later in it.
 * @module services/us-code/citation/label-run
 */

/** One way to read a label: the numbering it belongs to, and its place there from 1. */
interface Reading {
  readonly rank: number;
  readonly style: string;
}

const ROMAN_VALUES = new Map([
  ['i', 1],
  ['v', 5],
  ['x', 10],
  ['l', 50],
]);

/** Value of a roman number up to 89. A lone `l` is always the letter. */
function romanValue(label: string): number | undefined {
  if (!/^[ivxl]+$/.test(label) || label === 'l') return;
  let value = 0;
  let next = 0;
  for (const numeral of [...label].reverse()) {
    const own = ROMAN_VALUES.get(numeral) ?? 0;
    value += own < next ? -own : own;
    next = Math.max(next, own);
  }
  return value;
}

/** Longer than any numbered label. A caller's can have any length. */
const MAX_LABEL_LENGTH = 8;

/** `(i)` has two readings: the letter after `(h)`, and the roman number before `(ii)`. */
function readings(label: string): Reading[] {
  if (label.length > MAX_LABEL_LENGTH) return [];
  if (/^\d/.test(label)) return [{ style: '1', rank: Number.parseInt(label, 10) }];
  const lower = label.toLowerCase();
  const letterCase = label === lower ? 'a' : 'A';
  const found: Reading[] = [];
  const [first = ''] = lower;
  // `(bb)` follows `(aa)`, in a run of its own.
  if (/^[a-z]$/.test(first) && lower === first.repeat(lower.length)) {
    found.push({ style: letterCase.repeat(lower.length), rank: first.charCodeAt(0) - 96 });
  }
  const roman = romanValue(lower);
  if (roman !== undefined) found.push({ style: `${letterCase} roman`, rank: roman });
  return found;
}

/** One key for each run a label can belong to. Two of one run compare as their labels follow. */
export function runKeys(label: string): string[] {
  return readings(label).map(({ rank, style }) => `${style} ${String(rank).padStart(8, '0')}`);
}

/** Steps from one label to another in each run that both can belong to. */
function distances(from: string, to: string): number[] {
  const starts = readings(from);
  return readings(to).flatMap(({ rank, style }) =>
    starts.filter((start) => start.style === style).map((start) => rank - start.rank),
  );
}

/** Whether one label can stand before another in a run: `(1)` before `(3)`, `(y)` before `(bb)`. */
export function isBefore(earlier: string, later: string): boolean {
  if (distances(earlier, later).some((steps) => steps > 0)) return true;
  // Letters go on from `(z)` to `(aa)`. In `(b), (bb)` the second is of another run.
  return (
    /^(?:([a-z])\1*|([A-Z])\2*)$/.test(earlier) &&
    /^[A-Za-z]/.test(later) &&
    later === (later[0] ?? '').repeat(earlier.length + 1) &&
    (later[0] ?? '') < (earlier[0] ?? '') &&
    /[a-z]/.test(later) === /[a-z]/.test(earlier)
  );
}

/** Whether two labels can belong to one run, whichever comes first. */
export function isSameKind(a: string, b: string): boolean {
  return distances(a, b).length > 0 || isBefore(a, b) || isBefore(b, a);
}

/** Whether a label is the next one after another. */
export function isNext(label: string, previous: string): boolean {
  return distances(previous, label).includes(1);
}

/** Whether a label can open a run: `(1)`, `(A)`, `(i)`, `(aa)`. */
export function opensRun(label: string): boolean {
  return readings(label).some(({ rank }) => rank === 1);
}

/** Whether a label belongs to any numbering. `(note)` and `(repealed)` do not. */
export function isNumbered(label: string): boolean {
  return readings(label).length > 0;
}
