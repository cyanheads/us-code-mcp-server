/**
 * @fileoverview Reads a chapter and the units below it, from either end: `ch. 7, subch. XVIII, pt. A`
 * or `part A of subchapter XVIII of chapter 7`.
 * @module services/us-code/citation/parse-chapter
 */

import type { ChapterPart } from './format-citation.js';
import type { Scanner } from './scanner.js';

const CHAPTER =
  /ch(?:apters?|\.)? ?(\d{1,5}[A-Za-z]{0,3}(?:\u{2013}\d{1,3})?)(?![0-9A-Za-z\u{2013}])/iuy;
const PART_SOURCE = String.raw`(div(?:ision)?|subch(?:apter|ap)?|subp(?:ar)?t|p(?:ar)?t)(?:\. ?| )([0-9A-Za-z]{1,12}(?:\u{2013}[0-9A-Za-z]{1,4})?)(?![0-9A-Za-z\u{2013}])`;
const PART_BEFORE = new RegExp(`${PART_SOURCE}(?: of (?:the )?|, ?)`, 'iuy');
const PART_AFTER = new RegExp(`,? ?${PART_SOURCE}`, 'iuy');

/** A chapter and what is named inside it, outermost first. */
export interface ChapterReading {
  readonly below?: readonly ChapterPart[];
  readonly chapter: string;
}

function kindOf(word: string): ChapterPart['kind'] {
  const lower = word.toLowerCase();
  if (lower.startsWith('d')) return 'division';
  if (lower.startsWith('subc')) return 'subchapter';
  return lower.startsWith('s') ? 'subpart' : 'part';
}

function takeParts(scanner: Scanner, pattern: RegExp): ChapterPart[] {
  const parts: ChapterPart[] = [];
  for (let part = scanner.take(pattern); part; part = scanner.take(pattern)) {
    parts.push({ kind: kindOf(part[1] ?? ''), number: part[2] ?? '' });
  }
  return parts;
}

/** Reads a chapter, or leaves the scanner where it was. */
export function readChapter(scanner: Scanner): ChapterReading | undefined {
  const start = scanner.position;
  const before = takeParts(scanner, PART_BEFORE);
  const chapter = scanner.take(CHAPTER)?.[1];
  if (chapter === undefined) {
    scanner.position = start;
    return;
  }
  const below = before.length > 0 ? before.reverse() : takeParts(scanner, PART_AFTER);
  return { chapter, ...(below.length > 0 && { below }) };
}
