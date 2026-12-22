/**
 * @fileoverview Tests for composing characters. Putting combining marks in order takes a runtime
 * the square of their number, so what reaches it is looked at as well as what comes back.
 * @module tests/services/us-code/compose-text.test
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { composeText } from '@/services/us-code/compose-text.js';
import { translateQuery } from '@/services/us-code/search-query.js';
import { indexTexts } from '../../helpers/text-index.js';

/** An acute accent above and a grave accent below, which are out of order in every pair. */
const PAIR = '\u{301}\u{316}';

afterEach(() => vi.restoreAllMocks());

describe('composing characters', () => {
  it('joins a letter with the mark after it', () => {
    expect(composeText('cafe\u{301} \u{a7}')).toBe('caf\u{e9} \u{a7}');
  });

  it('puts up to 30 marks on one letter in order', () => {
    expect(composeText(`x${PAIR.repeat(15)}y`)).toBe(
      `x${'\u{316}'.repeat(15)}${'\u{301}'.repeat(15)}y`,
    );
  });

  it('leaves out the marks after the thirtieth, and nothing else', () => {
    const letter = `x${'\u{316}'.repeat(15)}${'\u{301}'.repeat(15)}`;
    expect(composeText(`x${PAIR.repeat(500)}y x${PAIR.repeat(500)} e\u{301}`)).toBe(
      `${letter}y ${letter} \u{e9}`,
    );
  });
});

describe('a text of a caller', () => {
  const { words } = indexTexts({ one: 'The harbor is deep.' });

  it.each([
    ['a search query', (text: string) => translateQuery(text, words)],
    ['a citation', (text: string) => parseCitation(text)],
  ])('is never composed with a longer run of marks: %s', (_what, read) => {
    const normalize = vi.spyOn(String.prototype, 'normalize');
    read(`harbor a${PAIR.repeat(5000)}`);
    const composed = normalize.mock.contexts.map(String);
    expect(composed.some((text) => text.includes('harbor'))).toBe(true);
    expect(composed.filter((text) => /\p{M}{31}/u.test(text))).toEqual([]);
  });
});
