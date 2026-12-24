/**
 * @fileoverview Reads citations of the federal rules: civil, criminal, evidence, appellate,
 * bankruptcy, and the two sets of supplemental rules.
 * @module services/us-code/citation/parse-rule-citation
 */

import { CODE, JOINT, leftover } from './citation-grammar.js';
import type { RuleSet } from './court-rules.js';
import { formatRule } from './format-citation.js';
import type { CitationReading, ListItem } from './parsed-citation.js';
import { type ListGrammar, readList } from './read-list.js';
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
    names,
    before: new RegExp(String.raw`${names},? ?(?:rules? |r\. ?|\u{a7} ?)?`, 'iuy'),
    after: new RegExp(`,? ?(?:of )?(?:the )?${names}$`, 'iuy'),
  };
});

/** What a citation of a rule by the name of its set opens with. */
export const RULE_OPENING = String.raw`(?:${RULE_SETS.map(({ names }) => names).join('|')}|supp(?:lemental|\.)? ?(?:admiralty )?r(?:ules?|\.)|(?:social security|soc\. ?sec\.|admiralty) (?:supp|r(?:ules?|\.) ))`;

const RULE_WORD = /rules? /iuy;
const RULE_JOINT = new RegExp(String.raw`${JOINT}(?:rules? |r\. ?|\u{a7} ?)?`, 'iuy');
/** Stops before `28 U.S.C.`, which opens another citation. */
const NUMBERED = new RegExp(
  String.raw`(\d{1,4}(?:\.\d{1,2})?[A-Za-z]?)(?![0-9A-Za-z]| ?${CODE})`,
  'iuy',
);
const LETTERED = /([A-G])(?![0-9A-Za-z\u{2013}])/iuy;
const IS_LETTERED = new RegExp(`(?=${LETTERED.source})`, 'iuy');

const SUPPLEMENTAL = /supp|social security|soc\. ?sec|admiralty/i;
/** Printed after the number to tell the two sets apart: `Supp. Rule 5 (Social Security)`. */
const SET_IN_PARENTHESES = / \((?:social security|admiralty)\)/i;
/** The first rule of a text, with what stands right before it: `Rule`, `R.`, or the set's name. */
const FIRST_RULE =
  /(?:rules?|r\.|supp\.|supplemental|soc\. ?sec\.|social security(?: actions?)?|admiralty(?: (?:or|and) maritime(?: claims?)?)?(?: and asset forfeiture(?: actions?)?)?),? (?=(?:\d{1,4}(?:\.\d{1,2})?[A-Za-z]?|[A-G])(?![0-9A-Za-z\u{2013}]))/iu;
const AFTER_NUMBER =
  /,? ?(?:of )?(?:the )?(?:fed[a-z.]* ?r[a-z.]* ?(?:of )?civ[a-z.]* ?p[a-z.]* ?)?(?:supp|social security|soc\.|admiralty)/iuy;
/** The name of the Social Security set ends in a citation of its own. */
const SET_CITATION = new RegExp(String.raw`under 42 ?${CODE} ?(?:\u{a7} ?)?405 ?\(g\)`, 'iu');
/** Civil-rules prefix that may open a supplemental-rule citation. */
const CIVIL_PREFIX =
  /(?:fed(?:eral|\.)? ?r(?:ules?|\.)? ?(?:of )?civ(?:il|\.)? ?p(?:rocedure|roc\.?|\.)?|f\.? ?r\.? ?c\.? ?p\.?|civil),? /iuy;
/** First word of a supplemental rule set name. */
const SUPP_OPENER =
  /(?:supp(?:lemental|\.)?|social security|soc\.? ?sec\.?|admiralty|adm\.?)(?![a-z])/iuy;
/** Remaining recognized words inside a supplemental rule set name before the first rule number. */
const SUPP_WORD = new RegExp(
  String.raw`(?:, | )(?:${SET_CITATION.source}|(?:supp(?:lemental|\.)?|rules?|r\.|for|of|or|and|certain|social|security|soc\.?|sec\.?|actions?|admiralty|adm\.?|maritime|claims?|asset|forfeiture)(?![a-z]))`,
  'iuy',
);
const SUPP_END = /,? $/uy;
const RULE_TOKEN = /^(?:rules?|r\.),? $/i;

interface RuleList {
  readonly items: readonly ListItem[];
  /** The last rule read, in citation form. */
  readonly last: string;
  readonly set: RuleSet;
}

/**
 * Reads the rules of a set: `12(b)(6), 12(c), and Rule 56(a)`. The admiralty rules are lettered and
 * every other rule is numbered, so a letter after the name of the civil rules, or of the
 * supplemental ones, is an admiralty rule.
 */
function readRules(scanner: Scanner, named: RuleSet): RuleList | undefined {
  const isLettered = scanner.take(IS_LETTERED) !== undefined;
  if (isLettered && named !== 'Civil' && named !== 'SocialSecurity') return;
  const set = isLettered ? 'Admiralty' : named;
  const grammar: ListGrammar = {
    cite: (rule) => formatRule(set, rule),
    joint: RULE_JOINT,
    number: isLettered ? LETTERED : NUMBERED,
    takesRanges: false,
  };
  const { items, last } = readList(scanner, grammar);
  return last === undefined ? undefined : { items, last, set };
}

function reading({ items, set }: RuleList): CitationReading {
  const printed = items.map((item) =>
    item.kind === 'section' && set === 'Admiralty'
      ? { ...item, number: item.number.toUpperCase() }
      : item,
  );
  const [first] = printed;
  return printed.length === 1 && first?.kind === 'section'
    ? { kind: 'rule', set, rule: first.number, path: first.path }
    : { kind: 'rules', set, items: printed };
}

/** Whether words around the name of a set cite something else, which a reading would drop. */
function citesMore(words: string): boolean {
  return /\d/.test(words.replace(SET_CITATION, '')) || FIRST_RULE.test(words);
}

/** Whether words before `FIRST_RULE` consist only of recognized supplemental rule-set names. */
function isSupplementalLead(lead: string, isRuleWord: boolean): boolean {
  if (lead === '') return true;
  const scanner = new Scanner(lead);
  const hasCivil = scanner.take(CIVIL_PREFIX) !== undefined;
  if (!scanner.take(SUPP_OPENER)) return hasCivil && !isRuleWord && scanner.done;
  while (scanner.take(SUPP_WORD)) {
    // Sticky matches advance strictly.
  }
  scanner.take(SUPP_END);
  return scanner.done;
}

/**
 * Reads the supplemental rules. The first one stands right after `Rule` at the start (`Rule 6 of
 * the Supplemental Rules for Social Security Actions`) or after the name of the set (`Supp. R. Soc.
 * Sec. 6`), which can have other words around it.
 */
function readSupplementalRules(text: string): CitationReading | undefined {
  if (!SUPPLEMENTAL.test(text)) return;
  const scanner = new Scanner(text.replace(SET_IN_PARENTHESES, ''));
  const first = FIRST_RULE.exec(scanner.text);
  if (!first) return;
  if (!isSupplementalLead(scanner.text.slice(0, first.index), RULE_TOKEN.test(first[0]))) return;
  scanner.position = first.index + first[0].length;
  if (citesMore(scanner.text.slice(0, scanner.position))) return;
  const list = readRules(scanner, 'SocialSecurity');
  if (!list) return;
  if (scanner.done) return reading(list);
  const isNamedAfter = /^rules? $/i.test(first[0]) && first.index === 0;
  if (isNamedAfter && scanner.take(AFTER_NUMBER)) {
    return citesMore(scanner.rest) ? undefined : reading(list);
  }
  return;
}

/** Reads `Rule 12(b)(6)`, which five sets of rules could mean. */
export function readBareRule(text: string): CitationReading | undefined {
  const scanner = new Scanner(text);
  if (!scanner.take(RULE_WORD)) return;
  const start = scanner.position;
  if (!readRules(scanner, 'Civil') || !scanner.done) return;
  return { kind: 'unparsed', reason: 'no_rule_set', rule: text.slice(start) };
}

/**
 * Reads rules of one set: `Fed. R. Civ. P. 12(b)(6), 12(c)`, `FRE 702`, `Rule 12 of the Federal
 * Rules of Civil Procedure`, `Supp. R. E(4)(f)`. Undefined when the text names no rule set, or no
 * rule in it.
 */
export function readRuleCitation(text: string): CitationReading | undefined {
  const supplemental = readSupplementalRules(text);
  if (supplemental) return supplemental;

  const scanner = new Scanner(text);
  if (scanner.take(RULE_WORD)) {
    const start = scanner.position;
    const list = readRules(scanner, 'Civil');
    const named = list && RULE_SETS.find(({ after }) => scanner.take(after));
    if (!named) return;
    scanner.position = start;
    const own = readRules(scanner, named.set);
    return own && reading(own);
  }
  for (const { before, set } of RULE_SETS) {
    scanner.position = 0;
    if (!scanner.take(before)) continue;
    const list = readRules(scanner, set);
    if (!list) return;
    return scanner.done ? reading(list) : leftover(scanner, list.last);
  }
  return;
}
