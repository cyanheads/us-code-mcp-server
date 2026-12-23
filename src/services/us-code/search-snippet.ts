/**
 * @fileoverview Chooses the words shown with a search hit. FTS5's `highlight()` marks the matches in
 * the text, and this reads its result once.
 * @module services/us-code/search-snippet
 */

import { TOKEN } from './query-syntax.js';

/** What `highlight()` puts around a match: noncharacters, which no text holds. */
export const HIT_START = '\u{fdd0}';
export const HIT_END = '\u{fdd1}';

const MAX_WORDS = 32;
/** Characters in which matches count as standing together. */
const SPAN = 200;
/** Characters on either side in which the words around a match are looked for. */
const REACH = 600;
const ELLIPSIS = '\u{2026}';

const HIT = /\u{fdd0}([^\u{fdd1}]*)\u{fdd1}/gu;
/** Opens the word after it: `(b)`, `\u{a7} 7`, or the mark of a match. */
const OPENING = '([\u{201c}\u{2018}\u{a7}$\u{fdd0}';
/** `title. ` ends a sentence. `Stat. ` and `L. ` do not. */
const SENTENCE_END = /(?:^|[^\p{L}])\p{Ll}{3,}\)?[.:;] $/u;

interface Range {
  readonly end: number;
  readonly start: number;
}

/** Ranges of the words in a part of a text. A word cut at an end of the part is left out. */
function wordsIn(text: string, from: number, to: number): Range[] {
  const words = [...text.slice(from, to).matchAll(TOKEN)].map(({ 0: word, index }) => ({
    start: from + index,
    end: from + index + word.length,
  }));
  if (from > 0 && words[0]?.start === from) words.shift();
  if (to < text.length && words.at(-1)?.end === to) words.pop();
  return words;
}

/** What a match is worth to a reader. */
export interface WordWeight {
  /** The same for all forms of a word, which count once. */
  readonly stem: string;
  /** Zero or more. */
  readonly weight: number;
}

/** Weighs the words of one match, which are several for a phrase. */
export type Weigher = (match: string) => WordWeight;

/** Weights are added up in whole millionths, so that equal stretches of text come out equal. */
const UNITS = 1_000_000;

/** The first place where the matches found together weigh the most. */
function heaviest(text: string, weigh: Weigher): Range | undefined {
  const hits = [...text.matchAll(HIT)].map(({ 0: whole, 1: match = '', index }) => {
    const { stem, weight } = weigh(match);
    return { start: index, end: index + whole.length, stem, weight: Math.round(weight * UNITS) };
  });
  const inside = new Map<string, number>();
  let best = 0;
  let most = 0;
  let held = 0;
  let next = 0;
  for (const [position, { start, stem, weight }] of hits.entries()) {
    for (let hit = hits[next]; hit; hit = hits[next]) {
      if (next > position && hit.end - start > SPAN) break;
      const before = inside.get(hit.stem) ?? 0;
      if (before === 0) held += hit.weight;
      inside.set(hit.stem, before + 1);
      next++;
    }
    if (held > most) {
      most = held;
      best = position;
    }
    const left = (inside.get(stem) ?? 0) - 1;
    if (left > 0) inside.set(stem, left);
    else {
      inside.delete(stem);
      held -= weight;
    }
  }
  const first = hits[best];
  if (!first) return;
  // Repeats behind the last of the different words would only take room from the words around.
  const seen = new Set<string>();
  let shown = 0;
  let last = first;
  for (let at = best; shown < most; at++) {
    const hit = hits[at];
    if (!hit) break;
    if (seen.has(hit.stem)) continue;
    seen.add(hit.stem);
    shown += hit.weight;
    last = hit;
  }
  return { start: first.start, end: last.end };
}

function startsSentence(text: string, { start }: Range): boolean {
  const before = text.slice(Math.max(0, start - 40), start).replace(/[(\u{fdd0}\u{fdd1}]+/gu, '');
  return before.trim() === '' || /\n\s*$/.test(before) || SENTENCE_END.test(before);
}

/** How many of the words before the hits to show. */
function countLead(text: string, before: readonly Range[], after: number, spare: number): number {
  const reachable = before.slice(-spare);
  const sentence = reachable.findLastIndex((word) => startsSentence(text, word));
  if (sentence >= 0) return reachable.length - sentence;
  return Math.min(before.length, Math.max(Math.floor(spare / 2), spare - after));
}

/**
 * Up to 32 words of a text around the place where the matches weigh the most, unchanged but for
 * `\u{ab}\u{bb}` around matches and `\u{2026}` where it was cut.
 *
 * @param text marked with {@link HIT_START} and {@link HIT_END}.
 */
export function chooseSnippet(text: string, weigh: Weigher): string {
  const hits = heaviest(text, weigh) ?? { start: 0, end: 0 };
  const found = wordsIn(text, hits.start, hits.end).slice(0, MAX_WORDS);
  const spare = MAX_WORDS - found.length;
  const isCut = spare === 0;
  const before = isCut ? [] : wordsIn(text, Math.max(0, hits.start - REACH), hits.start);
  const after = isCut ? [] : wordsIn(text, hits.end, Math.min(text.length, hits.end + REACH));
  const lead = countLead(text, before, after.length, spare);
  const tail = after.slice(0, spare - lead);

  let start = (lead > 0 ? before.at(-lead)?.start : undefined) ?? hits.start;
  while (start > 0 && OPENING.includes(text.charAt(start - 1))) start--;
  let end = tail.at(-1)?.end ?? (isCut ? found.at(-1)?.end : undefined) ?? hits.end;
  if (start <= REACH && wordsIn(text, 0, start).length === 0) start = 0;
  if (text.length - end <= REACH && wordsIn(text, end, text.length).length === 0) end = text.length;

  let words = text.slice(start, end);
  const marks = words.replace(/[^\u{fdd0}\u{fdd1}]+/gu, '');
  if (marks.startsWith(HIT_END)) words = HIT_START + words;
  if (marks.endsWith(HIT_START)) words += HIT_END;
  words = words.replaceAll(HIT_START, '\u{ab}').replaceAll(HIT_END, '\u{bb}');
  return `${start > 0 ? ELLIPSIS : ''}${words}${end < text.length ? ELLIPSIS : ''}`;
}
