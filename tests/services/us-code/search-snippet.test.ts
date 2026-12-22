/**
 * @fileoverview Tests for the words shown with a search hit: which part of a text is chosen, where it
 * starts and ends, and that a long text with many hits takes time in proportion to its length.
 * @module tests/services/us-code/search-snippet.test
 */

import { describe, expect, it } from 'vitest';
import { chooseSnippet, HIT_END, HIT_START } from '@/services/us-code/search-snippet.js';

/** Writes `«hit»` the way the index marks it. */
const marked = (text: string): string =>
  text.replaceAll('\u{ab}', HIT_START).replaceAll('\u{bb}', HIT_END);
const snippetOf = (text: string): string => chooseSnippet(marked(text));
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

  it('shows the place where most different words were found', () => {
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
    expect(chooseSnippet(`a \u{ab}quoted\u{bb} ${HIT_START}hit${HIT_END}`)).toBe(
      'a «quoted» «hit»',
    );
  });

  it('is found in one pass over a text that is all hits', () => {
    // Comparing each hit with every other would take minutes here, and the test would time out.
    const text = `${'«the» «of» '.repeat(200_000)}«end»`;
    expect(countWords(snippetOf(text))).toBe(32);
  });
});
