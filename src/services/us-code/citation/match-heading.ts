/**
 * @fileoverview Compares the words behind a citation with a heading. Only letters and digits count.
 * @module services/us-code/citation/match-heading
 */

import type { HeadedCitation } from './headed-citation.js';
import type { SetAside } from './parsed-citation.js';
import { joinSetAside, splitSetAside } from './set-aside.js';

/** Fewer words than these open the headings of many neighbours. */
const MIN_WORDS_OF_CUT = 3;

/**
 * What counts in a heading: its letters and digits in their order, without case and accents. A
 * modifier such as the \u{2bb} of Hawai\u{2bb}i is a mark. Two headings are the same when this is.
 */
export function foldHeading(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[^\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{N}]+/gu, '')
    .toLowerCase();
}

/** Tells whether a heading is the one that some words give, all of it or its start when they are cut. */
export function headingTest(words: string, isCut: boolean): (heading: string) => boolean {
  const given = foldHeading(words);
  const canBeStart = isCut && (words.match(/[\p{L}\p{N}]+/gu) ?? []).length >= MIN_WORDS_OF_CUT;
  return (heading) => {
    if (given === '') return false;
    const own = foldHeading(heading);
    return own === given || (canBeStart && own.startsWith(given));
  };
}

/** Words that can be a heading, and what the citation is read without when they are. */
export interface Wording {
  readonly setAside: SetAside;
  readonly words: string;
}

/**
 * The words behind a citation: as they stand, since a heading can end in `note` or in a parenthesis,
 * then without what closes a citation. A name is set aside only where it is without a heading.
 */
export function* wordingsOf({ citation, words }: HeadedCitation): Generator<Wording> {
  const { kind, setAside } = citation;
  yield { setAside, words };
  const isSection = kind === 'sections' || kind === 'articles';
  const isRule = kind === 'rule' || kind === 'rules';
  const splits = [
    splitSetAside(words, 'edition'),
    splitSetAside(words),
    ...(isSection ? [splitSetAside(words, 'names')] : []),
    ...(isRule ? [splitSetAside(words, 'committeeNote')] : []),
  ];
  for (const { body, setAside: behind } of splits) {
    if (body !== words) yield { setAside: joinSetAside(setAside, behind), words: body };
  }
}
