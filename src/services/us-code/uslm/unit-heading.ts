/**
 * @fileoverview The printed number and heading of a unit, without the brackets OLRC puts around
 * placeholders.
 * @module services/us-code/uslm/unit-heading
 */

import { plainText } from './uslm-node.js';
import type { UslmUnit } from './uslm-reader.js';

/** What a unit is called. */
export interface UnitName {
  readonly heading: string;
  /** Printed number: `§ 1983`, `CHAPTER 21`, `Rule 12`. */
  readonly label?: string;
  /** Number without the word or sign before it: `1983`, `1 to 1j`, `21`. */
  readonly num?: string;
}

/** Drops the first `]` that nothing opened: the end of a bracket that starts before the number. */
function dropUnmatchedBracket(text: string): string {
  let open = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '[') open++;
    else if (text[at] === ']' && --open < 0) return (text.slice(0, at) + text.slice(at + 1)).trim();
  }
  return text;
}

/**
 * Reads the name of a unit. An appendix is named by its number (`Title 5—APPENDIX`), since the
 * heading OLRC gives it is the name of the first item in it.
 */
export function readUnitName({ heading, kind, number }: UslmUnit): UnitName {
  const printed = number && plainText(number).replace(/^\[/, '');
  const label = printed?.replace(/[.\u{2014}]$/u, '');
  const num = number?.attributes.value;
  const ownHeading = heading ? dropUnmatchedBracket(plainText(heading)).replace(/^\. /, '') : '';
  return {
    heading: kind === 'appendix' && label ? label : ownHeading,
    ...(label && { label }),
    ...(num && { num }),
  };
}
