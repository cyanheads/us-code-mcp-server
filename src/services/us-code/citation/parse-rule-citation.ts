/**
 * @fileoverview Reads citations of the federal rules: civil, criminal, evidence, appellate,
 * bankruptcy, and the two sets of supplemental rules.
 * @module services/us-code/citation/parse-rule-citation
 */

import { CODE, JOINT, leftover } from './citation-grammar.js';
import type { RuleSet } from './court-rules.js';
import { formatRule } from './format-citation.js';
import { normalizeCitation, openingOfLast } from './normalize-citation.js';
import type { CitationReading, ListItem } from './parsed-citation.js';
import { readList } from './read-list.js';
import {
  IS_ENCLOSED_SET,
  isSupplemental,
  joinRuleSets,
  type NamedRuleSet,
  OF_SET,
  takeRuleSetName,
} from './rule-set-name.js';
import { Scanner } from './scanner.js';

const RULE_WORD = /rules? /iuy;
/** Between the name of a set and a rule. */
const BEHIND_NAME = /,? ?(?:rules? |r\. ?|\u{a7} ?)?/iuy;
/** The same behind a name without a word for rules: `Social Security 6`. */
const BEHIND_SUBJECT = /,? /uy;
/** In front of a numbered rule inside a list. A lettered one is of the same set by either name. */
const OWN_RULE_WORD = /(?<![a-z])r(?:ules?|\.) ?\d/i;
/** Between a rule and the name of its set. */
const BEHIND_RULE = new RegExp(OF_SET, 'iuy');

const RULE_JOINT = new RegExp(String.raw`${JOINT}(?:rules? |r\. ?|\u{a7} ?)?`, 'iuy');
/** Stops before `28 U.S.C.`, which opens another citation. */
const NUMBERED = new RegExp(
  String.raw`(\d{1,4}(?:\.\d{1,2})?[A-Za-z]?)(?![0-9A-Za-z]| ?${CODE})`,
  'iuy',
);
const LETTERED = /([A-G])(?![0-9A-Za-z\u{2013}])/iuy;
const IS_LETTERED = new RegExp(`(?=${LETTERED.source})`, 'iuy');

/**
 * The set of a rule by its label. The admiralty rules are lettered and every other rule is
 * numbered, so a letter behind the name of the civil rules, or of the supplemental ones, is an
 * admiralty rule. A name that says one supplemental set keeps to it, whatever the label.
 */
function setOf(named: NamedRuleSet, isLettered: boolean): RuleSet | undefined {
  switch (named) {
    case 'Admiralty':
    case 'SocialSecurity':
      return named;
    case 'Civil':
      return isLettered ? 'Admiralty' : named;
    case 'Supplemental':
      return isLettered ? 'Admiralty' : 'SocialSecurity';
    default:
      return isLettered ? undefined : named;
  }
}

interface RuleList {
  readonly isLettered: boolean;
  readonly items: readonly ListItem[];
  /** The last rule read, in citation form. */
  readonly last: string;
}

/** Reads the rules of a set: `12(b)(6), 12(c), and Rule 56(a)`. */
function readRules(scanner: Scanner, named: NamedRuleSet): RuleList | undefined {
  const isLettered = scanner.take(IS_LETTERED) !== undefined;
  const set = setOf(named, isLettered);
  if (!set) return;
  const { items, last } = readList(scanner, {
    cite: (rule) => formatRule(set, rule),
    endOfPath: IS_ENCLOSED_SET,
    joint: RULE_JOINT,
    number: isLettered ? LETTERED : NUMBERED,
    takesRanges: false,
  });
  return last === undefined ? undefined : { isLettered, items, last };
}

function reading(set: RuleSet, items: readonly ListItem[]): CitationReading {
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

/** Reads `Rule 12(b)(6)`, which five sets of rules could mean. */
export function readBareRule(text: string): CitationReading | undefined {
  const scanner = new Scanner(text);
  if (!scanner.take(RULE_WORD)) return;
  const start = scanner.position;
  if (!readRules(scanner, 'Civil') || !scanner.done) return;
  return { kind: 'unparsed', reason: 'no_rule_set', rule: text.slice(start) };
}

/** A text, and the set that a parenthesis at its end names: `Rule 702 (Fed. R. Evid.)`. */
interface EnclosedSet {
  readonly body: string;
  readonly set: NamedRuleSet;
}

function splitEnclosedSet(text: string): EnclosedSet | undefined {
  const open = openingOfLast(text);
  if (!open || text.charAt(open - 1) !== ' ') return;
  const scanner = new Scanner(text.slice(open + 1, -1));
  const name = takeRuleSetName(scanner);
  // `(Supp.)` can be what is left of an edition.
  if (!name || !scanner.done || (name.set === 'Supplemental' && !name.saysRules)) return;
  return { body: text.slice(0, open - 1), set: name.set };
}

/** Reads rules with the name of their set in front, behind, or both, and none in parentheses. */
function readNamedRules(text: string, enclosed?: NamedRuleSet): CitationReading | undefined {
  const scanner = new Scanner(text);
  const front = takeRuleSetName(scanner);
  const opens = scanner.take(front ? (front.saysRules ? BEHIND_NAME : BEHIND_SUBJECT) : RULE_WORD);
  const listStart = scanner.position;
  // Without a name in front, the kind of label says as much as is needed to read the list.
  const list = opens && readRules(scanner, front?.set ?? 'Civil');
  if (!list) return;

  const names = front ? [front.set] : [];
  const listEnd = scanner.position;
  if (!scanner.done && scanner.take(BEHIND_RULE)) {
    const behind = takeRuleSetName(scanner);
    if (behind) names.push(behind.set);
  }
  if (enclosed) names.push(enclosed);
  // `Supp. R. 5 and Rule 4 of the FRCP` names two sets, where `Supp. R. 5 of the FRCP` names one.
  const goesOnElsewhere = OWN_RULE_WORD.test(text.slice(listStart, listEnd));
  if (front && isSupplemental(front.set) && names.at(-1) === 'Civil' && goesOnElsewhere) return;
  const [first, ...others] = names;
  const named = others.reduce<NamedRuleSet | undefined>(
    (joined, name) => joined && joinRuleSets(joined, name),
    first,
  );
  const set = named && setOf(named, list.isLettered);
  if (set && scanner.done) return reading(set, list.items);
  if (!front || enclosed || isSupplemental(front.set)) return;
  scanner.position = listEnd;
  return leftover(scanner, list.last);
}

/**
 * Reads rules of one set: `Fed. R. Civ. P. 12(b)(6), 12(c)`, `FRE 702`, `Rule 12 of the Federal
 * Rules of Civil Procedure`, `Supp. R. E(4)(f)`, `Rule 6 (Social Security)`. Undefined when the text
 * names no rule set, or no rule in it.
 */
export function readRuleCitation(text: string): CitationReading | undefined {
  const enclosed = splitEnclosedSet(text);
  return (enclosed && readNamedRules(enclosed.body, enclosed.set)) ?? readNamedRules(text);
}

/**
 * Reads a text that is the name of a set and nothing more. Undefined for one without a word for
 * rules, which can name something else: `Social Security`, `Admiralty`.
 */
export function readRuleSetName(input: string): NamedRuleSet | undefined {
  const scanner = new Scanner(normalizeCitation(input));
  const name = takeRuleSetName(scanner);
  return name?.saysRules && scanner.done ? name.set : undefined;
}
