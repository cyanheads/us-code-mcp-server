/**
 * @fileoverview Reads citations of the federal rules: civil, criminal, evidence, appellate,
 * bankruptcy, and the two sets of supplemental rules.
 * @module services/us-code/citation/parse-rule-citation
 */

import { leftover, readPath } from './citation-grammar.js';
import type { RuleSet } from './court-rules.js';
import { formatPath, formatRule } from './format-citation.js';
import type { CitationReading } from './parsed-citation.js';
import { Scanner } from './scanner.js';

const FEDERAL_RULES = String.raw`fed(?:eral|\.)? ?r(?:ules?|\.)? ?(?:of )?`;
const PROCEDURE = String.raw`p(?:rocedure|roc\.?|\.)?`;

/** Names of the numbered sets: spelled out or abbreviated, as initials, and as `Civil Rule`. */
const RULE_SETS = (
  [
    ['Civil', String.raw`${FEDERAL_RULES}civ(?:il|\.)? ?${PROCEDURE}`, String.raw`c\.?`, 'civil'],
    [
      'Crim',
      String.raw`${FEDERAL_RULES}crim(?:inal|\.)? ?${PROCEDURE}`,
      String.raw`cr(?:im)?\.?`,
      'criminal',
    ],
    ['Evid', String.raw`${FEDERAL_RULES}evid(?:ence|\.)?`, undefined, 'evidence'],
    [
      'App',
      String.raw`${FEDERAL_RULES}app(?:ellate|\.)? ?${PROCEDURE}`,
      String.raw`a\.?`,
      'appellate',
    ],
    [
      'Bankr',
      String.raw`${FEDERAL_RULES}bankr(?:uptcy|\.)? ?${PROCEDURE}`,
      String.raw`b\.?`,
      'bankruptcy',
    ],
  ] as const satisfies readonly (readonly [RuleSet, string, string | undefined, string])[]
).map(([set, name, initial, adjective]) => {
  const initials = initial === undefined ? String.raw`e\.?` : String.raw`${initial} ?p\.?`;
  const names = String.raw`(?:${name}|f\.? ?r\.? ?${initials}|${adjective} rules?)(?![a-z])`;
  return {
    set,
    before: new RegExp(String.raw`${names},? ?(?:rules? |r\. ?|\u{a7} ?)?`, 'iuy'),
    after: new RegExp(`,? ?(?:of )?(?:the )?${names}$`, 'iuy'),
  };
});

const RULE_NUMBER = /(\d{1,4}(?:\.\d{1,2})?[A-Za-z]?|[A-G])(?![0-9A-Za-z\u{2013}])/iuy;
const RULE_WORD = /rule /iuy;

const SUPPLEMENTAL = /supp|social security|soc\. ?sec|admiralty/i;
/** Printed after the number to tell the two sets apart: `Supp. Rule 5 (Social Security)`. */
const SET_IN_PARENTHESES = / \((?:social security|admiralty)\)/i;
/** What stands right before the number: `Rule`, `R.`, or the name of the set. */
const BEFORE_NUMBER =
  /(?:rules?|r\.|supp\.|supplemental|soc\. ?sec\.|social security(?: actions?)?|admiralty(?: (?:or|and) maritime(?: claims?)?)?(?: and asset forfeiture(?: actions?)?)?),? $/i;
const AFTER_NUMBER =
  /,? ?(?:of )?(?:the )?(?:fed[a-z.]* ?r[a-z.]* ?(?:of )?civ[a-z.]* ?p[a-z.]* ?)?(?:supp|social security|soc\.|admiralty)/iuy;

function readRuleNumber(
  scanner: Scanner,
): { readonly path: string[]; readonly rule: string } | undefined {
  const rule = scanner.take(RULE_NUMBER)?.[1];
  return rule === undefined ? undefined : { rule, path: readPath(scanner) };
}

/** The admiralty rules are lettered and the Social Security rules numbered, so no set is needed. */
function supplementalRule(rule: string, path: readonly string[]): CitationReading {
  const set = /\d/.test(rule) ? 'SocialSecurity' : 'Admiralty';
  return { kind: 'rule', set, rule: rule.toUpperCase(), path };
}

/** The civil rules are numbered, so a lettered one can only be an admiralty rule. */
function numberedRule(
  set: RuleSet,
  rule: string,
  path: readonly string[],
): CitationReading | undefined {
  if (/\d/.test(rule)) return { kind: 'rule', set, rule, path };
  return set === 'Civil' ? supplementalRule(rule, path) : undefined;
}

/**
 * Reads the supplemental rules. The number stands right after `Rule` at the start (`Rule 6 of the
 * Supplemental Rules for Social Security Actions`) or closes the citation (`Supp. R. Soc. Sec. 6`).
 */
function readSupplementalRule(text: string): CitationReading | undefined {
  if (!SUPPLEMENTAL.test(text)) return;
  const body = text.replace(SET_IN_PARENTHESES, '');
  const scanner = new Scanner(body);
  if (scanner.take(RULE_WORD)) {
    const first = readRuleNumber(scanner);
    if (first && (scanner.done || scanner.take(AFTER_NUMBER))) {
      return supplementalRule(first.rule, first.path);
    }
  }

  // Step back over the path, label by label, to the space before the rule number.
  let pathStart = body.length;
  while (body.charAt(pathStart - 1) === ')') {
    const open = body.lastIndexOf('(', pathStart - 1);
    if (open < 1) return;
    pathStart = body.charAt(open - 1) === ' ' ? open - 1 : open;
  }
  scanner.position = body.lastIndexOf(' ', pathStart - 1) + 1;
  const before = body.slice(Math.max(0, scanner.position - 60), scanner.position);
  if (!BEFORE_NUMBER.test(before)) return;
  const last = readRuleNumber(scanner);
  return last && scanner.done ? supplementalRule(last.rule, last.path) : undefined;
}

/**
 * Reads a rule: `Fed. R. Civ. P. 12(b)(6)`, `FRE 702`, `Rule 12 of the Federal Rules of Civil
 * Procedure`, `Supp. R. E(4)(f)`. Undefined when the text names no rule set, or no rule in it.
 */
export function readRuleCitation(text: string): CitationReading | undefined {
  const supplemental = readSupplementalRule(text);
  if (supplemental) return supplemental;

  const scanner = new Scanner(text);
  if (scanner.take(RULE_WORD)) {
    const read = readRuleNumber(scanner);
    const named = read && RULE_SETS.find(({ after }) => scanner.take(after));
    return named && numberedRule(named.set, read.rule, read.path);
  }
  for (const { before, set } of RULE_SETS) {
    scanner.position = 0;
    if (!scanner.take(before)) continue;
    const read = readRuleNumber(scanner);
    if (!read) return;
    if (scanner.done) return numberedRule(set, read.rule, read.path);
    return leftover(scanner, formatRule(set, read.rule) + formatPath(read.path));
  }
  return;
}
