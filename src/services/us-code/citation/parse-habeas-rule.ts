/**
 * @fileoverview Reads citations of the rules for habeas corpus cases, which are cited by the
 * section of title 28 they follow. No unit of the Code holds them, so the reading leads to guidance
 * only and can be generous.
 * @module services/us-code/citation/parse-habeas-rule
 */

import { CODE, CODE_CITATION, JOINT, MARK } from './citation-grammar.js';
import type { CitationReading, HabeasSection } from './parsed-citation.js';
import { CIVIL_RULES, OF_SET } from './rule-set-name.js';
import { Scanner } from './scanner.js';

const SECTION = String.raw`(?:${MARK} ?)?(225[45])(?![0-9A-Za-z\u{2013}(])`;
const FOLLOWING = String.raw`foll?(?:owing|\.)?(?![a-z])`;
const TITLE = `(?:28 ?${CODE},? ?|title 28,? )?`;

/** What the names of these rules open with: `Federal Rules Governing`, `Habeas Rules Governing`. */
export const HABEAS_RULES = String.raw`(?:the )?(?:${CIVIL_RULES},? )?(?:(?:fed(?:eral|\.)|u\.? ?s\.?|united states) )?(?:habeas(?: corpus)? )?rules? governing `;
/** `Rules Governing Section 2254 Cases`, and the longer names of the same rules. */
const NAMED = new RegExp(
  String.raw`^${HABEAS_RULES}[^0-9\u{a7}]{0,60}(?:28 ?${CODE} ?)?${SECTION}`,
  'iu',
);
/** `28 U.S.C. foll. \u{a7} 2254`, which says that the rules are meant and not the section. */
const FOLLOWS = new RegExp(`^${TITLE}${FOLLOWING},? ?${SECTION}`, 'iu');
/** `Rule 11 of the `, `Rules 4 and 9 of the `, `Rule 4 (` before `Rules Governing ...`. */
const RULE_START = /^r(?:ules?|\.) ?\d{1,2}(?:\([0-9a-z]{1,7}\))*/iuy;
/** Stops before `28 U.S.C.`, which says where the rules are printed. */
const RULE_MORE = new RegExp(
  String.raw`(?:${JOINT}|\u{2013})(?:r(?:ules?|\.) ?)?\d{1,2}(?!\d| ?${CODE})(?:\([0-9a-z]{1,7}\))*`,
  'iuy',
);
const RULE_OF = new RegExp(String.raw`(?:,? ?\(|${OF_SET})`, 'iuy');
const PLACE = `${TITLE}(?:${FOLLOWING},? ?)?${SECTION}`;
/** `28 U.S.C. § 2254 (` before `Rules Governing ...`. With a comma the section is cited too. */
const PLACED_OPEN = new RegExp(String.raw`${PLACE}(?: ?\(|:? )`, 'iuy');
/** The same between a rule and the name of its set, where the section is cited for nothing else. */
const RULE_PLACED = new RegExp(String.raw`${PLACE}(?:,? ?\(|[,:]? )`, 'iuy');
/** `28 U.S.C. foll. \u{a7} 2254`, `28 U.S.C. \u{a7} 2254, Rule 9`, `\u{a7} 2254 Rule 9`. */
const PLACED = new RegExp(
  String.raw`^${TITLE}(?<before>${FOLLOWING},? ?)?${SECTION}(?:,? ?\(?(?<after>${FOLLOWING}|r(?:ules?|\.) ?\d))?`,
  'iu',
);
const SHORT = /^habeas(?: corpus)? rules? \d/i;
/** One rule. After `Rules` there are several. */
const RULE = /(?<![a-z])r(?:ule|\.) ?(\d{1,2})(?![0-9A-Za-z.])/i;

function namedSection(text: string): string | undefined {
  const direct = NAMED.exec(text)?.[1];
  if (direct) return direct;
  const scanner = new Scanner(text);
  if (scanner.take(PLACED_OPEN)) return NAMED.exec(scanner.rest)?.[1];
  if (scanner.take(RULE_START)) {
    while (scanner.take(RULE_MORE)) {
      // Sticky matches advance strictly.
    }
    if (scanner.take(RULE_OF)) {
      const { rest } = scanner;
      scanner.take(RULE_PLACED);
      return (NAMED.exec(scanner.rest) ?? FOLLOWS.exec(rest))?.[1];
    }
  }
  return;
}

function sectionOf(text: string): string | undefined {
  const named = namedSection(text);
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
