/**
 * @fileoverview Reads citations of the rules for habeas corpus cases, which are cited by the
 * section of title 28 they follow. No unit of the Code holds them, so the reading leads to guidance
 * only and can be generous.
 * @module services/us-code/citation/parse-habeas-rule
 */

import { CODE, CODE_CITATION, MARK } from './citation-grammar.js';
import type { CitationReading, HabeasSection } from './parsed-citation.js';

const SECTION = String.raw`(?:${MARK} ?)?(225[45])(?![0-9A-Za-z\u{2013}(])`;
const FOLLOWING = String.raw`foll?(?:owing|\.)?(?![a-z])`;

/** `Rules Governing Section 2254 Cases`, and the longer names of the same rules. */
const NAMED = new RegExp(
  String.raw`(?<![a-z])rules? governing [^0-9\u{a7}]{0,60}(?:28 ?${CODE} ?)?${SECTION}`,
  'iu',
);
/** `28 U.S.C. foll. \u{a7} 2254`, `28 U.S.C. \u{a7} 2254, Rule 9`, `\u{a7} 2254 Rule 9`. */
const PLACED = new RegExp(
  String.raw`^(?:28 ?${CODE},? ?|title 28,? )?(?<before>${FOLLOWING},? ?)?${SECTION}(?:,? ?\(?(?<after>${FOLLOWING}|r(?:ules?|\.) ?\d))?`,
  'iu',
);
const SHORT = /^habeas(?: corpus)? rules? \d/i;
/** One rule. After `Rules` there are several. */
const RULE = /(?<![a-z])r(?:ule|\.) ?(\d{1,2})(?![0-9A-Za-z.])/i;

function sectionOf(text: string): string | undefined {
  const named = NAMED.exec(text)?.[1];
  if (named) return named;
  const placed = PLACED.exec(text);
  if (placed?.groups?.before || placed?.groups?.after) return placed[2];
  return SHORT.test(text) ? '2254' : undefined;
}

/** The section that a set follows, which is no second citation: `28 U.S.C. foll. \u{a7} 2254`. */
const OWN_SECTION = new RegExp(`28 ?${CODE},? ?(?:${FOLLOWING},? ?)?${SECTION}`, 'giu');

/**
 * Reads a habeas rule, or all of them. Undefined when the text names neither set, or cites another
 * provision of the Code beside it.
 */
export function readHabeasRule(text: string): CitationReading | undefined {
  const section = sectionOf(text) as HabeasSection | undefined;
  if (!section || CODE_CITATION.test(text.replace(OWN_SECTION, ''))) return;
  const rule = RULE.exec(text)?.[1];
  return { kind: 'habeas_rule', section, ...(rule !== undefined && { rule }) };
}
