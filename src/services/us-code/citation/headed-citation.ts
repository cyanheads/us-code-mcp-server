/**
 * @fileoverview Finds where a citation can end and the heading of its unit begin: `18 U.S.C. \u{a7} 2:
 * Principals`, `Fed. R. Evid. 702 - Testimony by Expert Witnesses`. Whether the words are the
 * heading, only the data can tell.
 * @module services/us-code/citation/headed-citation
 */

import { opensCitation } from './divide-citation.js';
import { isCutShort, leaveOffSite, normalizeCitation } from './normalize-citation.js';
import type { ParsedCitation } from './parsed-citation.js';

/** A citation with words behind it that can be the heading of what it names. */
export interface HeadedCitation {
  /** Its `input` is the text in front of the words. */
  readonly citation: ParsedCitation;
  /**
   * Whether a colon, a dash, or a period stands in front of the words, and they cite nothing
   * themselves. Words behind a comma or a space are seldom a heading.
   */
  readonly isAnnounced: boolean;
  /** Whether an ellipsis closes the words, so that they are only the start of a heading. */
  readonly isCut: boolean;
  readonly words: string;
}

/** How far into a text a citation can reach, with the name of a law in front of it. */
const MAX_REACH = 400;
/** Most places tried as the end of a citation. */
const MAX_ENDS = 16;

/** What can stand between a citation and a heading. No citation holds a colon. */
const JOINTS = /\u{2013}|[.,]? /gu;
/** What a citation ends with in front of a period, a comma, or a space: a number, a label, `App.` */
const CLOSES = /(?:\d[0-9A-Za-z]{0,10}|\)|(?<![a-z])(?:app|rule [a-g]|r\. ?[a-g]))$/i;
const CLOSING_LENGTH = 12;

/** `2\u{2013}percent floor` opens words. `4\u{2013}Payment` is the end of a section number and a heading. */
const OPENS_WITH_NUMBER = /^\d{1,3}\u{2013}\p{Ll}/u;

const NAMES_UNITS: ReadonlySet<ParsedCitation['kind']> = new Set([
  'appendix',
  'appendix_act',
  'articles',
  'chapter',
  'plan',
  'rule',
  'rules',
  'sections',
  'title',
]);

/**
 * Every way to read a text as a citation of the Code with a heading behind it, the likeliest first:
 * the longest citation, unless words that open with a number follow a dash. `42 U.S.C. \u{a7} 1395w-4 -
 * Payment` is \u{a7} 1395w\u{2013}4 before \u{a7} 1395w, and `26 U.S.C. \u{a7} 67 - 2-percent floor` is \u{a7} 67 before
 * \u{a7} 67\u{2013}2.
 *
 * @param readWhole reads a text as one citation or list.
 */
export function readHeaded(
  input: string,
  readWhole: (text: string) => ParsedCitation,
): readonly HeadedCitation[] {
  const text = normalizeCitation(input);
  const isCut = isCutShort(leaveOffSite(input));
  const reach = text.slice(0, MAX_REACH);

  const readAt = (end: number, isStrong: boolean): HeadedCitation | undefined => {
    const words = text.slice(end).replace(/^[ .:,\u{2013}]+/u, '');
    if (!/\p{L}/u.test(words)) return;
    const citation = readWhole(text.slice(0, end));
    if (!NAMES_UNITS.has(citation.kind)) return;
    return { citation, isAnnounced: isStrong && !opensCitation(words), isCut, words };
  };

  const colon = reach.indexOf(':');
  const behindColon = colon > 0 ? readAt(colon, true) : undefined;
  if (behindColon) return [behindColon];

  const found: HeadedCitation[] = [];
  let behindDash: HeadedCitation | undefined;
  let tries = 0;
  let misses = 0;
  for (const { 0: joint, index: end } of reach.matchAll(JOINTS)) {
    const isDash = joint === '\u{2013}';
    if (!isDash && !CLOSES.test(reach.slice(Math.max(0, end - CLOSING_LENGTH), end))) continue;
    // A dash before a number belongs to a longer number, or to a range.
    const isStrong = isDash ? !/\d/.test(text.charAt(end + 1)) : joint.startsWith('.');
    const headed = readAt(end, isStrong);
    if (headed && isDash && OPENS_WITH_NUMBER.test(headed.words)) {
      behindDash = { ...headed, isAnnounced: true };
    } else if (headed) found.unshift(headed);
    // A longer citation goes on right behind a shorter one: `Title 5 section 552`.
    misses = headed ? 0 : misses + 1;
    if (++tries === MAX_ENDS || (found.length > 0 && misses === 2)) break;
  }
  return behindDash ? [behindDash, ...found] : found;
}
