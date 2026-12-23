/**
 * @fileoverview Tests for the words shown with a search hit: which part of a text is chosen, where it
 * starts and ends, and that a long text with many hits takes time in proportion to its length.
 * @module tests/services/us-code/search-snippet.test
 */

import { describe, expect, it } from 'vitest';
import {
  chooseSnippet,
  HIT_END,
  HIT_START,
  type Weigher,
} from '@/services/us-code/search-snippet.js';

/** Writes `«hit»` the way the index marks it. */
const marked = (text: string): string =>
  text.replaceAll('\u{ab}', HIT_START).replaceAll('\u{bb}', HIT_END);
/** Every word weighs the same. */
const evenly: Weigher = (match) => ({ stem: match.toLowerCase(), weight: 1 });
const snippetOf = (text: string, weigh = evenly): string => chooseSnippet(marked(text), weigh);
/** Words weigh what the table says, and 1 without an entry. */
const by =
  (weights: Readonly<Record<string, number>>): Weigher =>
  (match) => ({ stem: match, weight: weights[match] ?? 1 });
const filler = (count: number, word = 'filler'): string => `${word} `.repeat(count).trim();
const countWords = (text: string): number => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

describe('a snippet', () => {
  it('is all of a short text, unchanged', () => {
    expect(snippetOf('A «quokka» may\n  be named here.')).toBe('A «quokka» may\n  be named here.');
  });

  it('is the start of a text without hits', () => {
    const text = filler(40);
    expect(snippetOf(text)).toBe(`${filler(32)}\u{2026}`);
    expect(snippetOf('')).toBe('');
  });

  it('puts a hit in the middle of 32 words when no sentence starts near it', () => {
    const snippet = snippetOf(`${filler(100, 'before')} «hit» ${filler(100, 'after')}`);
    expect(snippet).toBe(`\u{2026}${filler(15, 'before')} «hit» ${filler(16, 'after')}\u{2026}`);
  });

  it('gives the words that one side lacks to the other', () => {
    expect(snippetOf(`${filler(100, 'before')} «hit» end`)).toBe(
      `\u{2026}${filler(30, 'before')} «hit» end`,
    );
    expect(snippetOf(`«hit» ${filler(100, 'after')}`)).toBe(`«hit» ${filler(31, 'after')}\u{2026}`);
  });

  it.each([
    [
      'a line',
      `${filler(60)}\n  (b) Whoever finds a «hit» shall ${filler(60, 'after')}`,
      '\u{2026}(b) Whoever finds a «hit» shall after',
    ],
    [
      'a sentence',
      `${filler(60)} of this title. Whoever finds a «hit» ${filler(60, 'after')}`,
      '\u{2026}Whoever finds a «hit» after',
    ],
  ])('starts with %s that begins close before the hit', (_, text, start) => {
    const snippet = snippetOf(text);
    expect(snippet.startsWith(start)).toBe(true);
    expect(countWords(snippet)).toBe(32);
  });

  it('does not take the period of an abbreviation for the end of a sentence', () => {
    const snippet = snippetOf(
      `${filler(60)} Pub. L. 94, 90 Stat. 2541, «hit» ${filler(60, 'after')}`,
    );
    expect(snippet).toContain('filler Pub. L. 94, 90 Stat. 2541, «hit»');
  });

  it('shows the place where words of equal weight are most in number', () => {
    const text = `«air» «air» «air» ${filler(60)} «air» and «water» ${filler(60)} «water»`;
    expect(snippetOf(text)).toContain('«air» and «water»');
    expect(snippetOf(text)).not.toContain('«air» «air»');
  });

  it('leaves room for the words around, and not for repeats', () => {
    const text = `${filler(60)} «air» and «water» and «air» and «water» and «air» and «water» ${filler(60, 'after')}`;
    expect(snippetOf(text)).toContain(`${filler(14)} «air» and «water» and «air»`);
  });

  it('counts a word once, however it is capitalized', () => {
    const text = `«Air» or «air» ${filler(60)} «Air» and «water»`;
    expect(snippetOf(text)).toContain('«Air» and «water»');
  });

  it('closes the marks of a phrase that is cut', () => {
    const phrase = Array.from({ length: 40 }, (_, index) => `w${index}`).join(' ');
    const snippet = snippetOf(`before «${phrase}» after`);
    expect(snippet).toBe(`\u{2026}«${phrase.split(' ').slice(0, 32).join(' ')}»\u{2026}`);
  });

  it('opens the marks of a phrase that began before it', () => {
    const phrase = Array.from({ length: 40 }, (_, index) => `word${index}`).join(' ');
    const snippet = snippetOf(`«${phrase}» ${filler(12)} «one» «two» ${filler(60, 'after')}`);
    expect(snippet.startsWith('\u{2026}«word37 word38 word39» filler')).toBe(true);
    expect(snippet.match(/«/g)).toHaveLength(3);
    expect(snippet.match(/»/g)).toHaveLength(3);
  });

  it('keeps marks that the source prints', () => {
    expect(chooseSnippet(`a \u{ab}quoted\u{bb} ${HIT_START}hit${HIT_END}`, evenly)).toBe(
      'a «quoted» «hit»',
    );
  });

  it('is found in one pass over a text that is all hits', () => {
    const text = `${'«the» «of» '.repeat(200_000)}«end»`;
    expect(countWords(snippetOf(text))).toBe(32);
  });
});

describe('the weight of words', () => {
  const common = '«what» «is» «the» rule «for» it';
  const far = filler(60);

  it('outdoes their number', () => {
    const weigh = by({ what: 0.1, is: 0.1, the: 0.01, for: 0.05, penalty: 3, perjury: 6 });
    const text = `${common} ${far} under «penalty» of «perjury» ${far} «penalty»`;
    expect(snippetOf(text, weigh)).toContain('under «penalty» of «perjury» filler');
  });

  it('is counted once for a word that is there again', () => {
    const text = `«tax» «tax» «tax» ${far} «tax» and «fee»`;
    expect(snippetOf(text, by({ tax: 5, fee: 1 }))).toContain('«tax» and «fee»');
  });

  it('is counted once for all forms of a word', () => {
    const forms: Weigher = (match) => ({ stem: match.slice(0, 3), weight: 1 });
    const text = `«tax» ${far} «taxes» or «taxed» ${far} «taxing» and «fee»`;
    expect(snippetOf(text, forms)).toContain('«taxing» and «fee»');
    // One word to find: the first match is as good as any other.
    expect(snippetOf(text.replace('«fee»', 'fee'), forms)).toMatch(/^«tax» filler/);
  });

  it.each([
    ['the same words', '«air» «sea» «land»', '«land» «air» «sea»'],
    // Added up as fractions, 0.1 + 0.2 + 0.3 and 0.3 + 0.2 + 0.1 differ in the last place.
    ['the same words in another order', '«tenth» «fifth» «third»', '«third» «fifth» «tenth»'],
  ])('leaves the first of two places with %s', (_, first, second) => {
    const weigh = by({ odd: 0.05, tenth: 0.1, fifth: 0.2, third: 0.3 });
    for (const [one, other] of [
      [first, second],
      [second, first],
    ]) {
      // A word before them comes and goes, which adds to the sum and takes from it again.
      const text = `«odd» ${far} before ${one} ${far} «odd» ${far} later ${other} ${far}`;
      expect(snippetOf(text, weigh)).toContain(`before ${one}`);
    }
  });

  it('keeps the first place after many words that came and went', () => {
    const weigh = by({ a: 0.1, b: 0.7, c: 1.1, x: 2.3, y: 3.3 });
    const text = `«x» «y» ${'«a» «b» «c» '.repeat(50_000)}${far} «y» «x» ${far}`;
    // The whole of the first is worth more: every word of it is within reach of the first two.
    expect(snippetOf(text, weigh)).toMatch(/^«x» «y» «a» «b» «c» /);
    const apart = `«x» «y» ${far} ${'«a» «b» «c» '.repeat(50_000)}${far} «y» «x» ${far}`;
    expect(snippetOf(apart, weigh)).toMatch(/^«x» «y» filler/);
  });

  it('of nothing leaves the first match', () => {
    expect(snippetOf(`«the» ${far} «of» «the»`, by({ the: 0, of: 0 }))).toMatch(/^«the» filler/);
  });
});
