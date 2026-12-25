/**
 * @fileoverview What several citation forms share: pieces of pattern, readers for roman numbers and
 * subdivision paths, and the answer for text left unread. The patterns are compiled with the `i`
 * and `u` flags, and `y` where a `Scanner` takes them. They read what `normalizeCitation` returns.
 * @module services/us-code/citation/citation-grammar
 */

import type { Unparsed } from './parsed-citation.js';
import type { Scanner } from './scanner.js';

/**
 * The Code's name in all its spellings: `U.S.C.`, `USCA`, `U. S. C. S.`, `U.S. Code`. A number may
 * touch it, as in `42USC1983`.
 */
export const CODE = String.raw`(?:u\.? ?s\.? ?c(?:ode|\.? ?[as](?![a-z])\.?|\.?)|united states code(?: annotated| service)?)(?![a-z])`;
export const APPENDIX = String.raw`app(?:endix|\.)?(?![a-z])`;
/** `§`, `§§`, `sec.`, `sections`. */
export const MARK = String.raw`(?:\u{a7} ?\u{a7}?|sec(?:tion)?s?\.?(?![a-z]))`;
/** A citation of the Code by its title number, wherever it stands: `42 U.S.C.` */
export const CODE_CITATION = new RegExp(String.raw`(?<![0-9A-Za-z])\d{1,3} ?${CODE}`, 'iu');
/** The Code of 1939 had other section numbers, so it is not title 26. */
export const TAX_CODE = String.raw`(?:i\.? ?r\.? ?c\.?|internal revenue code)(?![a-z])(?: of 19(?:54|86))?`;
export const BANKRUPTCY_CODE = String.raw`(?:united states |u\.? ?s\.? )?bankruptcy code(?![a-z])`;
export const REGULATION =
  /(?<![a-z])(?:c\. ?f\. ?r(?![a-z])|cfr(?![a-z])|fed\. ?reg(?![a-z])|code of federal regulations|federal register)/iu;

/** A year from 1925, the first edition, to 2099. */
export const YEAR = String.raw`(?:19(?:2[5-9]|[3-9]\d)|20\d\d)`;
/** Stands between two items of a list. */
export const JOINT = `(?:[,;] ?(?:(?:and|or) |& ?)?| (?:and|or) | ?& ?)`;

/** I to V are the only roman numbers that appendix acts and reorganization plans use. */
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const SMALL_NUMBER = String.raw`(?:\d{1,2}|i{1,3}|iv|v)`;

/** A label is at most seven characters long, which keeps `(repealed)` out. */
const LABEL = /\s?\(([0-9A-Za-z]{1,7}(?:\u{2013}[0-9A-Za-z]{1,3})?)\)/uy;

/** Value of a number written in digits or as a roman number from I to V. */
export function readSmallNumber(text: string): number {
  return /\d/.test(text) ? Number(text) : ROMAN.indexOf(text.toUpperCase());
}

/** Roman form of a number from 1 to 5. */
export function toRoman(number: number): string | undefined {
  return ROMAN[number];
}

/**
 * Reads `(a)(1)(B)`.
 *
 * @param end matches, without taking it, a parenthesis that looks like a label and is none.
 */
export function readPath(scanner: Scanner, end?: RegExp): string[] {
  const path: string[] = [];
  while (!(end && scanner.take(end))) {
    const label = scanner.take(LABEL)?.[1];
    if (label === undefined) break;
    path.push(label);
  }
  return path;
}

/** Says where reading stopped. */
export function leftover(scanner: Scanner, citation: string): Unparsed {
  const tail = scanner.rest.replace(/^[ ,;]{1,8}/, '');
  return { kind: 'unparsed', reason: 'leftover', citation, tail };
}
