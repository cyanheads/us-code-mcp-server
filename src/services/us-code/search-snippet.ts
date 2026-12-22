/**
 * @fileoverview Chooses the words shown with a search hit. FTS5's own `snippet()` weighs each match
 * in a row against every other one, which takes minutes for a page of long notes and a query of
 * common words. `highlight()` marks the same matches in one pass, and this reads its result in
 * another.
 * @module services/us-code/search-snippet
 */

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
const WORD = /[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{Co}\p{M}]*/gu;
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
  const words = [...text.slice(from, to).matchAll(WORD)].map(({ 0: word, index }) => ({
    start: from + index,
    end: from + index + word.length,
  }));
  if (from > 0 && words[0]?.start === from) words.shift();
  if (to < text.length && words.at(-1)?.end === to) words.pop();
  return words;
}

/** The first place where the most different words were found together. */
function densest(text: string): Range | undefined {
  const hits = [...text.matchAll(HIT)].map(({ 0: whole, 1: word = '', index }) => ({
    start: index,
    end: index + whole.length,
    word: word.toLowerCase(),
  }));
  const inside = new Map<string, number>();
  let best = 0;
  let most = 0;
  let next = 0;
  for (const [position, { start, word }] of hits.entries()) {
    for (let hit = hits[next]; hit; hit = hits[next]) {
      if (next > position && hit.end - start > SPAN) break;
      inside.set(hit.word, (inside.get(hit.word) ?? 0) + 1);
      next++;
    }
    if (inside.size > most) {
      most = inside.size;
      best = position;
    }
    const left = (inside.get(word) ?? 0) - 1;
    if (left > 0) inside.set(word, left);
    else inside.delete(word);
  }
  const [first] = hits.slice(best, best + 1);
  if (!first) return;
  // Repeats behind the last of the different words would only take room from the words around.
  const seen = new Set<string>();
  const last = hits.slice(best).find(({ word }) => seen.add(word).size === most);
  return { start: first.start, end: last?.end ?? first.end };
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
 * Up to 32 words of a text around the place where the most different words were found, unchanged but
 * for `\u{ab}\u{bb}` around matches and `\u{2026}` where it was cut.
 *
 * @param text marked with {@link HIT_START} and {@link HIT_END}.
 */
export function chooseSnippet(text: string): string {
  const hits = densest(text) ?? { start: 0, end: 0 };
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
