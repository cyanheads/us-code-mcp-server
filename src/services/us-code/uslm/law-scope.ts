/**
 * @fileoverview Which printed titles and divisions govern each section of an indexed law.
 * @module services/us-code/uslm/law-scope
 */

import type { LawScope } from '../types.js';
import { provisionSections } from './law-links.js';

/** OLRC sometimes prints a corrected numeral in brackets, or a title in parentheses. */
const LEVEL =
  /\b(of )?(?:(?:division|div\.) ([A-Z]+)\b|(?:title|tit\.) \(?([IVXLCDM]+|\d+)\b\)?(?: \[([IVXLCDM]+)\])?|titles I–(I{2,3})\b)/gi;
const SECTION = /§|\bsections? /i;

interface Frame {
  readonly children: Map<number, Frame>;
  text: string;
}

/** Keep bracketed numbers in their list, but read an embedded provision under its own headings. */
function nested(provision: string): Frame {
  const stack: Frame[] = [];
  let frame: Frame = { text: '', children: new Map() };
  const close = () => {
    const parent = stack.pop();
    if (!parent) return;
    /**
     * An editorial designation at the start applies to the rest of this frame, e.g.
     * § 1 [[div. A], title XI, § 1101(a)] or [title II], § 2105(b).
     */
    if (!parent.text && /^(?:div\. [A-Z]+|title [IVXLCDM]+)$/i.test(frame.text)) {
      parent.text = frame.text;
    } else if (
      frame.children.size ||
      SECTION.test(frame.text) ||
      /\b(?:tit|div)/i.test(frame.text)
    ) {
      parent.children.set(parent.text.length, frame);
      parent.text += '\0';
    } else parent.text += `[${frame.text}]`;
    frame = parent;
  };
  for (const char of provision) {
    if (char === '[') {
      stack.push(frame);
      frame = { text: '', children: new Map() };
    } else if (char === ']') close();
    else frame.text += char;
  }
  // Some credits stop inside a second level of brackets.
  while (stack.length) close();
  return frame;
}

/**
 * Read each run under one designation, restoring the enclosing one after a bracket. A reverse
 * citation closes its run with the title and division. A former heading before the first section
 * qualifies the heading alone. Behind a section it starts an older designation of that section.
 */
function collect(
  frame: Frame,
  parent: LawScope,
  section: string | undefined,
  found: LawScope[],
): void {
  const { text, children } = frame;
  let scope = parent;
  let start = 0;
  let reverse = false;
  let alternatives: string[] = [];
  const finish = (end: number, followedByTitle = false) => {
    const words = text.slice(start, end);
    for (const [at, child] of children) {
      if (at >= start && at < end) collect(child, scope, section, found);
    }
    if (!SECTION.test(words) && followedByTitle && !scope.title) return;
    if (!words.trim() && !scope.title && !scope.division) return;
    if (section) {
      const current =
        words
          .replace(/,? formerly,? (?:(?:§ )?[\d(][^,]*|subch\. [IVXLCDM]+)/gi, '')
          .split(/\bformerly\b/i, 1)[0] ?? '';
      if (!provisionSections(current.replaceAll('\0', ''))?.includes(`,${section},`)) return;
    }
    found.push(scope);
    for (const title of alternatives) found.push({ ...scope, title });
  };
  for (const match of text.matchAll(LEVEL)) {
    const [label, of, division, title, corrected, range] = match;
    const before = text.slice(start, match.index);
    if (/formerly $/i.test(before)) {
      if (!SECTION.test(before)) start = match.index + label.length;
      continue;
    }
    reverse = !!of || (reverse && !!division && before.endsWith(' '));
    if (!reverse) {
      finish(match.index, !division);
      start = match.index + label.length;
    }
    if (division) {
      scope = reverse ? { ...scope, division } : { division };
      if (!reverse) alternatives = [];
    } else if (title || range) {
      scope = { ...scope, title: title ?? 'I' };
      alternatives = corrected ? [corrected] : [];
      if (range) {
        for (let i = 2; i <= range.length; i++) alternatives.push('I'.repeat(i));
      }
    }
  }
  finish(text.length);
}

/** Explicit designations for the whole provision or for a single lower-case section number. */
export function lawScopes(provision: string | null, section?: string): LawScope[] {
  if (!provision) return [{}];
  const found: LawScope[] = [];
  collect(
    provision.includes('[') ? nested(provision) : { text: provision, children: new Map() },
    {},
    section,
    found,
  );
  return found;
}
