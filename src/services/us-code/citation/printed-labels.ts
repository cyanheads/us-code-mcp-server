/**
 * @fileoverview Finds labels that a provision prints where OLRC's markup has none, or has them
 * under another label.
 * @module services/us-code/citation/printed-labels
 */

import { isBefore, isNext, isNumbered, isSameKind, opensRun } from './label-run.js';
import { childIndices, labelAt, matchPath, type OutlineEntry } from './subdivision.js';

/** Words that make the parenthesis after them a cross-reference. */
const REFERENCE_WORD =
  /(?:^|[\s(\u{2014}])(?:(?:sub)*(?:section|paragraph|clause|item|division|part|chapter)s?|titles?|articles?|rules?|par\.|pars\.|subsecs?\.|secs?\.|\u{a7}+)$/iu;
/** `[^1]`, which can stand between `paragraph` and its label. */
const FOOTNOTE_MARK = / ?\[\^[0-9A-Za-z]{1,6}\]/g;
const LIST_JOINT = /^(?:(?:, ?)?(?:and |or |to |through )?|\u{2013})$/u;
/** What stands after the last label of a reference, and seldom after a label that opens words. */
const CLOSES_REFERENCE =
  /(?:\([0-9A-Za-z]{1,8}\))*(?:[,.;:)\]]| ?(?:and|or) \(| ?(?:above|below|of (?:this|that|such|(?:sub)*(?:section|paragraph|clause)|title|rule))\b)/uy;

/** A label printed in front of the words it numbers. */
interface Enumerator {
  readonly end: number;
  /** Stands right after another one, as `(a)` does in `(ii)(a)`. */
  readonly isAttached: boolean;
  readonly label: string;
}

/** A cross-reference being read: every label in it, and how many provisions they name so far. */
interface Reference {
  readonly items: number;
  readonly labels: readonly string[];
}

/** Whether what follows a label shows that it stands in a reference: `(2) of this section`. */
function closesReference(words: string, end: number): boolean {
  CLOSES_REFERENCE.lastIndex = end;
  return CLOSES_REFERENCE.test(words);
}

/**
 * Whether a label that a joint ties to a cross-reference is a part of it. `(2)` is in `paragraphs
 * (1) and (2)` and `subsection (a)(1) or (2)`. It is not in `under subsection (b), and (2) is`,
 * because no label of the reference is of its kind. The same label comes back only to open another
 * path (`(b)(1) or (b)(2)`), so it is not in `under paragraph (4)(B) or (B) the` either.
 */
function isListed(
  label: string,
  { items, labels }: Reference,
  joint: string,
  enumerators: readonly Enumerator[],
  words: string,
  end: number,
): boolean {
  if (joint.trim() === '' || joint.includes('through') || !isNumbered(label)) return true;
  if (closesReference(words, end)) return true;
  const earlier = labels.findLast((other) => isSameKind(label, other));
  if (earlier === undefined) return false;
  if (earlier === label) return words[end] === '(';
  // `(1) aid under subsection (c)(1), and (2) loans`: a list of two has no comma, and (2) is due.
  const due = enumerators.findLast((other) => isSameKind(label, other.label));
  const isDue = due !== undefined && isNext(label, due.label);
  return !(isDue && joint.includes(',') && (items === 1 || !isBefore(earlier, label)));
}

/**
 * Labels that words print as enumerators, in order: `(label)` at the start of a line or after a
 * space. A parenthesis after a number or after a word such as `paragraph` is a cross-reference, and
 * so is each one listed with it.
 */
function readEnumerators(text: string): Enumerator[] {
  const words = text.replace(FOOTNOTE_MARK, '');
  const found: Enumerator[] = [];
  let previousEnd = -1;
  let reference: { items: number; labels: string[] } | undefined;
  for (const match of words.matchAll(/\(([0-9A-Za-z]{1,8})\)/g)) {
    const [parenthesis, label = ''] = match;
    const start = match.index;
    const end = start + parenthesis.length;
    const isAttached = previousEnd === start;
    if (!isAttached) {
      const joint =
        reference && start - previousEnd <= 12 ? words.slice(previousEnd, start).trimStart() : '-';
      if (
        reference &&
        LIST_JOINT.test(joint) &&
        isListed(label, reference, joint, found, words, end)
      ) {
        reference.items++;
      } else {
        const before = words.slice(Math.max(0, start - 24), start);
        const lead = before.replace(/ ?\[?$/, '');
        const isReference =
          !/(?:^|\s)\[?$/.test(before) ||
          /[0-9][A-Za-z]{0,3}$/.test(lead) ||
          REFERENCE_WORD.test(lead);
        reference = isReference ? { items: 1, labels: [] } : undefined;
      }
    }
    if (reference) reference.labels.push(label);
    else found.push({ end, isAttached, label });
    previousEnd = end;
  }
  return found;
}

/**
 * How many labels of a path stand one inside the other from an enumerator on. The path is in lower
 * case. A label's part ends where its run goes on: `(i)` at `(ii)`.
 */
function countFrom(
  enumerators: readonly Enumerator[],
  first: number,
  path: readonly string[],
): number {
  const open: string[] = [];
  for (let at = first; at < enumerators.length && open.length < path.length; at++) {
    const { label = '' } = enumerators[at] ?? {};
    const goesOn = open.some((earlier) => isNext(label, earlier));
    // `(i)` after `(h)` can also open a run inside `(h)`.
    if (label.toLowerCase() === path[open.length] && (!goesOn || opensRun(label))) open.push(label);
    else if (goesOn || open.length === 0) break;
  }
  return open.length;
}

/**
 * How many of these labels a level prints without markup, each inside the one before it. Only the
 * level's own words count: its marked children are left out, and so is the label it opens with.
 */
export function countUnmarked(
  text: string,
  outline: readonly OutlineEntry[],
  level: number | undefined,
  labels: readonly string[],
): number {
  const path = labels.map((label) => label.toLowerCase());
  const entry = level === undefined ? undefined : outline[level];
  const [start, end] = entry ? [entry[2], entry[4]] : [0, text.length];
  let words = '';
  let from = start;
  for (const child of childIndices(outline, level)) {
    const [, , opens, , closes] = outline[child] as OutlineEntry;
    words += `${text.slice(from, opens)}\n`;
    from = closes;
  }
  words += text.slice(from, end);
  const enumerators = readEnumerators(entry ? words.replace(/^\s*\[?\([^()\s]*\)/, '\n') : words);
  const counts = enumerators.map(({ isAttached }, first) =>
    isAttached ? 0 : countFrom(enumerators, first, path),
  );
  return counts.reduce((most, count) => Math.max(most, count), 0);
}

/** A run after a list of references, exceptions or alternative conditions can apply to all of them. */
function introducesRun(lead: string, labels: readonly Enumerator[], final: Enumerator): boolean {
  if (!isNumbered(final.label) || (/^\d/.test(final.label) && !/^\d{1,3}$/.test(final.label)))
    return false;
  const startOf = ({ end, label }: Enumerator) => end - label.length - 2;
  let opening = final;
  for (let i = labels.length - 2; i >= 0; i--) {
    const previous = labels[i] as Enumerator;
    if (!LIST_JOINT.test(lead.slice(previous.end, startOf(opening)).trimStart())) break;
    opening = previous;
  }
  const before = lead.slice(0, startOf(opening));
  if (/\b(?:under|in|required by|of|as|with|subject to)\s*$/i.test(before)) return false;
  const after = lead.slice(final.end);
  if (
    /[.!?;](?:\s|$)|, (?:then\b|if\b|except\b|where in either case\b|and such\b|(?:the|such) [\w ]+ (?:shall|may|must)\b)/.test(
      after,
    )
  )
    return false;
  if (/\bor\s*$/i.test(before) && !/^\s*if\b|\bif[—:]\s*$/i.test(after)) return false;
  if (/^ *(?:\(\w+\) )?(?:when(?:ever)?|inasmuch as|for the purpose)\b/im.test(before))
    return false;
  let depth = 0;
  for (const char of after) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (depth < 0) return false;
  }
  return true;
}

/**
 * In 42 USC 4332 the run starting at (A) opens after a printed (2), but its entries are
 * marked at the top level. Check the words before the run, not those before an individual
 * member. A later enumerator or a new sentence breaks the connection.
 */
export function markedUnderPrinted(
  text: string,
  outline: readonly OutlineEntry[],
  level: number | undefined,
  printed: readonly string[],
  remaining: readonly string[],
): number[] {
  const parent = level === undefined ? undefined : outline[level];
  const path = [...(parent ? parent[0].split('/') : []), ...remaining];
  const children = childIndices(outline, level);
  const found: number[] = [];
  let from = parent?.[2] ?? 0;
  for (let at = 0; at < children.length; ) {
    const first = children[at++] as number;
    const firstLabel = labelAt(outline, first);
    let last = first;
    while (at < children.length) {
      const next = children[at] as number;
      if (!isBefore(labelAt(outline, last), labelAt(outline, next))) break;
      if (text.slice(outline[last]?.[4], outline[next]?.[2]).trim()) break;
      last = next;
      at++;
    }
    const lead = text.slice(from, outline[first]?.[2]).replace(FOOTNOTE_MARK, '');
    from = outline[last]?.[4] as number;
    const labels = readEnumerators(lead);
    const tail = labels.slice(-printed.length);
    const final = tail.at(-1);
    if (!final || isSameKind(final.label, firstLabel) || tail.length !== printed.length) continue;
    if (tail.some(({ label }, i) => label.toLowerCase() !== printed[i]?.toLowerCase())) continue;
    if (!introducesRun(lead, labels, final)) continue;
    if (
      !opensRun(firstLabel) ||
      (level !== undefined &&
        isSameKind(final.label, labelAt(outline, level)) &&
        !opensRun(final.label))
    )
      continue;
    let end = last + 1;
    while (end < outline.length && (outline[end]?.[2] ?? from) < from) end++;
    const match = matchPath(outline.slice(first, end), path);
    if (match.kind === 'found') {
      for (const i of match.indices) found.push(first + i);
    }
  }
  return found;
}

/** Position of the entry that directly encloses another. Undefined at the top of the unit. */
function parentOf(outline: readonly OutlineEntry[], index: number): number | undefined {
  const end = outline[index]?.[4] ?? 0;
  const parent = outline.findLastIndex(([, , , , parentEnd], at) => at < index && parentEnd >= end);
  return parent < 0 ? undefined : parent;
}

/** A label that OLRC marks under another one than it is printed under. */
export interface MisplacedLabel {
  /** Labels of the path printed there, each inside the one before it. At least 1. */
  readonly count: number;
  /** Innermost entry around both the level and the label. Undefined for the whole unit. */
  readonly enclosing: number | undefined;
  /** Where the markup has the first label: `c/8` for (8) of Supplemental Rule G. */
  readonly markedAs: string;
}

/**
 * Looks after the last part of a level for the labels it lacks. The markup of some thirty long
 * provisions closes a level in the wrong place: Supplemental Rule G has (1) to (4) at its top, and
 * (5) to (9) under later letters. The level's run of labels is followed through the outline, and a
 * next label counts where no run around it explains it.
 */
export function findMisplaced(
  text: string,
  outline: readonly OutlineEntry[],
  level: number | undefined,
  labels: readonly string[],
): MisplacedLabel | undefined {
  const [wanted = ''] = labels;
  let last = childIndices(outline, level).findLast((child) =>
    isBefore(labelAt(outline, child), wanted),
  );
  if (last === undefined) return;
  const [levelPath = '', , , , levelEnd = Number.POSITIVE_INFINITY] =
    level === undefined ? [] : (outline[level] ?? []);
  const around = levelPath.split('/');
  for (let index = last + 1; index < outline.length; index++) {
    const label = labelAt(outline, index);
    const [path, , opens] = outline[index] as OutlineEntry;
    if (opens >= levelEnd && around.some((other) => isNext(label, other))) return;
    // `(i)` that the markup has after `(h)` opens a run inside it.
    if (!isNext(label, labelAt(outline, last)) || opensRun(label)) continue;
    const isInOtherRun = childIndices(outline, parentOf(outline, index)).some(
      (sibling) => sibling < index && sibling !== last && isNext(label, labelAt(outline, sibling)),
    );
    if (isInOtherRun) continue;
    last = index;
    if (label.toLowerCase() !== wanted.toLowerCase()) continue;
    let enclosing = level;
    while (enclosing !== undefined && (outline[enclosing]?.[4] ?? 0) <= opens) {
      enclosing = parentOf(outline, enclosing);
    }
    const lowered = labels.map((each) => each.toLowerCase());
    const count = Math.max(1, countFrom(readEnumerators(text.slice(opens)), 0, lowered));
    return { count, enclosing, markedAs: path };
  }
  return;
}

/**
 * Looks for a path beside a level instead of inside it. Where (A) and (B) follow the last of (1) to
 * (3) and belong to all of them, they are often cited as parts of (3): 5 U.S.C. 553(b)(B) as
 * 553(b)(3)(B). A level with parts of its own, or with labels of the same kind, is left alone.
 */
export function findBeside(
  outline: readonly OutlineEntry[],
  level: number | undefined,
  labels: readonly string[],
): Omit<MisplacedLabel, 'count'> | undefined {
  if (level === undefined || childIndices(outline, level).length > 0) return;
  const [wanted = '', ...rest] = labels.map((label) => label.toLowerCase());
  const enclosing = parentOf(outline, level);
  const sibling = childIndices(outline, enclosing).find((index) => {
    const label = labelAt(outline, index);
    return (
      index > level && label.toLowerCase() === wanted && !isSameKind(label, labelAt(outline, level))
    );
  });
  if (sibling === undefined) return;
  const wantedPath = [outline[sibling]?.[0].toLowerCase(), ...rest].join('/');
  const markedAs = outline.find(([path]) => path.toLowerCase() === wantedPath)?.[0];
  return markedAs === undefined ? undefined : { enclosing, markedAs };
}
