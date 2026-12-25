/**
 * @fileoverview The names of the sets of federal rules, and which set each means: `Fed. R. Civ. P.`,
 * `FRE`, `Supplemental Rules for Admiralty or Maritime Claims and Asset Forfeiture Actions`. States,
 * agencies, and other courts have rules under names that share most of these words, so a name is
 * read only when every word of it is known.
 * @module services/us-code/citation/rule-set-name
 */

import { CODE, MARK } from './citation-grammar.js';
import type { RuleSet } from './court-rules.js';
import type { Scanner } from './scanner.js';

/** What a name can mean. `Supplemental` is both sets of supplemental rules. */
export type NamedRuleSet = RuleSet | 'Supplemental';

/** The name of a set, as it was read. */
export interface RuleSetName {
  /** Whether it has a word for rules, or is initials. `Social Security 6` cites a rule without. */
  readonly saysRules: boolean;
  readonly set: NamedRuleSet;
}

/* ------------------------------------- Words -------------------------------------- */

/** Closes a word. Nothing has to stand behind a period: `Fed.R.Civ.P.Supp.R.` */
const END = String.raw`(?:(?<=\.)|(?![a-z]))`;
const FEDERAL = String.raw`fed(?:eral|\.)`;
/** `normalizeCitation` drops a period at the end of a text. */
const RULE = String.raw`r(?:ules?|\.|$)`;
const FEDERAL_RULES = String.raw`fed(?:eral|\.)? ?r(?:ules?|\.)? ?(?:of )?`;
const INITIALS = String.raw`f\.? ?r\.? ?`;
const PROCEDURE = String.raw`p(?:rocedure|roc?\.?|\.)?`;
const SOCIAL_SECURITY = String.raw`(?:social security|soc\.? ?sec\.?)`;
/** Reads `Supp'l` too, which `normalizeCitation` leaves without its apostrophe. */
const SUPPLEMENTAL = String.raw`supp(?:lemental|l?\.?)`;
/** Words that tell a supplemental set from every other. */
export const SUPPLEMENTAL_SET = `(?:${SUPPLEMENTAL}|${SOCIAL_SECURITY}|admiralty)${END}`;

/** Between a rule and the name of its set: `Rule 12 of the`, `Rule 12, `, `Rule 12: `. */
export const OF_SET = String.raw`(?:,? ?(?:of|in|under|from) (?:the )?|[,;:] ?|\u{2013}| )`;

/* --------------------------------- Numbered sets ---------------------------------- */

export const CIVIL_RULES = String.raw`(?:${FEDERAL_RULES}civ(?:il|\.)? ?${PROCEDURE}|${INITIALS}c(?:iv)?\.? ?p\.?)${END}`;
/**
 * Only federal courts have bankruptcy rules, and the number of a local one goes on: `Bankr. R.
 * 3007-1`. `Civ. R. 12`, `Crim. R. 11`, `Evid. R. 702`, and `App. R. 4` are rules of Ohio.
 */
const BANKRUPTCY_RULES = String.raw`(?:${FEDERAL} )?bankr\.? ${RULE}(?!,? ?\d{4}\u{2013}\d)`;

/** Spelled out or abbreviated, as initials, and as `Civil Rule`. */
const NUMBERED_SETS = (
  [
    ['Civil', CIVIL_RULES, 'civil'],
    [
      'Crim',
      String.raw`${FEDERAL_RULES}crim(?:inal|\.)? ?${PROCEDURE}|${INITIALS}cr(?:im)?\.? ?p\.?`,
      'criminal',
    ],
    ['Evid', String.raw`${FEDERAL_RULES}evid(?:ence|\.)?|${INITIALS}e(?:vid)?\.?`, 'evidence'],
    [
      'App',
      String.raw`${FEDERAL_RULES}app(?:ellate|\.)? ?${PROCEDURE}|${INITIALS}a(?:pp)?\.? ?p\.?`,
      'appellate',
    ],
    [
      'Bankr',
      // Without `P.`, `Fed. R. Bank` can be a Federal Reserve Bank.
      String.raw`${FEDERAL_RULES}bank(?:r(?:uptcy)?)?\.? ?${PROCEDURE}|${INITIALS}b(?:ankr)?\.? ?p\.?|${BANKRUPTCY_RULES}`,
      'bankruptcy',
    ],
  ] as const satisfies readonly (readonly [RuleSet, string, string])[]
).map(([set, names, adjective]) => {
  const source = `(?:${names}|(?:${FEDERAL} )?${adjective} rules?)${END}`;
  return { set, name: new RegExp(source, 'iuy'), source };
});

/** Stands before the initials of a set in parentheses, which are as short as a label: `702 (FRE)`. */
export const IS_ENCLOSED_SET = new RegExp(
  String.raw`(?= ?\((?:${NUMBERED_SETS.map(({ source }) => source).join('|')})\))`,
  'iuy',
);

/* ------------------------------- Supplemental sets -------------------------------- */

/** The words of a supplemental set's name, by what they say of it. */
const WORDS = {
  /** The civil rules, with their word for rules. */
  civilRules: `(?:(?:of|to) (?:the )?)?${CIVIL_RULES}`,
  rules: RULE,
  supplemental: SUPPLEMENTAL,
  socialSecurity: String.raw`${SOCIAL_SECURITY}(?: actions?)?|under (?:42 ?${CODE} ?)?(?:${MARK} ?)?405 ?\(g\)`,
  admiralty: String.raw`admiralty|mar(?:itime|\.)(?: claims?| cls?\.?)?|asset forfeiture(?: actions?)?|asset|forfeiture`,
  /** They name a set only beside a word for rules: `Supp. Claims 5` cites none. */
  loose: String.raw`adm\.?|claims?|cls?\.|actions?|${FEDERAL}|(?:of )?civ(?:il|\.) ?${PROCEDURE}|civ(?:il|\.)(?= (?:${RULE}|asset|forfeiture)${END})`,
  /** Read behind the subject of a set, whose name they go on with. */
  cases: 'cases?|proceedings?',
  /** No name ends with one. */
  joint: `(?:and|or|&)(?! (?:the )?${CIVIL_RULES})|for|of|to|the|in|certain|governing`,
} as const;
type Word = keyof typeof WORDS;
const WORD_KINDS = Object.keys(WORDS) as readonly Word[];

const WORD = new RegExp(
  `(?:${WORD_KINDS.map((kind) => `(?<${kind}>${WORDS[kind]})`).join('|')})${END}`,
  'iuy',
);
const BETWEEN_WORDS = String.raw`(?:, ?| |(?<=\.))`;
const NEXT_WORD = new RegExp(BETWEEN_WORDS, 'iuy');
const OPENING_WORD = String.raw`(?:${SUPPLEMENTAL_SET}|adm\.?${END})`;
const IS_OPENING_WORD = new RegExp(`(?=${OPENING_WORD})`, 'iuy');

const ARTICLE = /the /iuy;
const IS_FEDERAL = new RegExp(`${FEDERAL} `, 'iuy');
const BARE_CIVIL = /civil,? /iuy;
const OPENING_PARENTHESIS = / \(/uy;
const CLOSING_PARENTHESIS = /\)/uy;
/** Between the name of the civil rules and that of a supplemental set. */
const BEHIND_CIVIL = /[,:]? |(?<=\.)/uy;

const WORDS_BEFORE_RULES = [
  WORDS.supplemental,
  SOCIAL_SECURITY,
  WORDS.admiralty,
  `adm\\.?|claims?|civ(?:il|\\.)|${FEDERAL}|and|or|&`,
].join('|');
/**
 * What a citation that gives its set first opens with. A supplemental name counts up to its word
 * for rules, with at most four between: `Supplemental Admiralty and Maritime Claims Rule`. No rule
 * has a number like that of a ruling of the Social Security Administration, `Soc. Sec. R. 96-8p`.
 */
export const RULE_SET_OPENING = String.raw`(?:the )?(?:${NUMBERED_SETS.map(({ source }) => source).join('|')}|(?:${FEDERAL} )?${OPENING_WORD}(?:${BETWEEN_WORDS}(?:${WORDS_BEFORE_RULES})${END}){0,4}?${BETWEEN_WORDS}${RULE}${END}(?! ?\d{1,4}\u{2013}))`;

/**
 * Reads the name of one supplemental set, or of both. One that says neither subject, or says both,
 * means both sets.
 *
 * @param isPart whether the name of the civil rules stands in front, which has a word for rules.
 */
function takeSupplementalName(scanner: Scanner, isPart: boolean): RuleSetName | undefined {
  const start = scanner.position;
  const hasArticle = scanner.take(ARTICLE) !== undefined;
  const isFederal = scanner.take(IS_FEDERAL) !== undefined;
  const said = new Set<Word>();
  let end = scanner.position;
  let goesOn = scanner.take(IS_OPENING_WORD) !== undefined;
  while (goesOn) {
    const groups = scanner.take(WORD)?.groups;
    const kind = WORD_KINDS.find((each) => groups?.[each] !== undefined);
    if (!kind) break;
    if (kind === 'cases' && !said.has('socialSecurity') && !said.has('admiralty')) break;
    // `Supplemental Rules, Fed. R. Civ. P. 12` cites a civil rule.
    // At the end the comma is one of the name.
    if (kind === 'civilRules' && scanner.text.charAt(end) === ',' && !scanner.done) break;
    said.add(kind);
    if (kind !== 'joint') end = scanner.position;
    goesOn = scanner.take(NEXT_WORD) !== undefined;
  }
  scanner.position = end;

  const saysRules = isPart || said.has('rules') || said.has('civilRules');
  const isAdmiralty = said.has('admiralty');
  const isSocialSecurity = said.has('socialSecurity');
  const isNamed = isAdmiralty || isSocialSecurity || said.has('supplemental');
  // `12 Fed. Supp. 5` is a page of the Federal Supplement.
  const needsRules = hasArticle || isFederal || said.has('loose') || said.has('cases');
  if (!isNamed || (needsRules && !saysRules)) {
    scanner.position = start;
    return;
  }
  if (isAdmiralty === isSocialSecurity) return { saysRules, set: 'Supplemental' };
  return { saysRules, set: isAdmiralty ? 'Admiralty' : 'SocialSecurity' };
}

/* ------------------------------------- Names -------------------------------------- */

function takeName(scanner: Scanner): RuleSetName | undefined {
  const start = scanner.position;
  scanner.take(ARTICLE);
  const numbered = NUMBERED_SETS.find(({ name }) => scanner.take(name))?.set;
  if (numbered && numbered !== 'Civil') return { saysRules: true, set: numbered };
  // The supplemental rules are a part of the civil ones: `Fed. R. Civ. P. Supp. R. G`.
  const end = numbered ? scanner.position : start;
  const isJoined = scanner.take(numbered ? BEHIND_CIVIL : BARE_CIVIL) !== undefined;
  if (!isJoined) scanner.position = end;
  const part =
    isJoined || !numbered ? takeSupplementalName(scanner, numbered !== undefined) : undefined;
  if (part) return part;
  scanner.position = end;
  return numbered && { saysRules: true, set: numbered };
}

/** Reads the name of a set where the scanner stands, and another one of it in parentheses. */
export function takeRuleSetName(scanner: Scanner): RuleSetName | undefined {
  const name = takeName(scanner);
  if (!name) return;
  const end = scanner.position;
  if (scanner.take(OPENING_PARENTHESIS)) {
    const other = takeName(scanner);
    const set = other && scanner.take(CLOSING_PARENTHESIS) && joinRuleSets(name.set, other.set);
    if (set) return { saysRules: name.saysRules || other.saysRules, set };
  }
  scanner.position = end;
  return name;
}

/** Whether a name means the supplemental rules: one of the two sets, or both. */
export function isSupplemental(set: NamedRuleSet): boolean {
  return set === 'Admiralty' || set === 'SocialSecurity' || set === 'Supplemental';
}

/**
 * The set that two names of one citation mean, in the order they stand in. Undefined when the second
 * is no name of the first set: `Fed. R. Civ. P. 5 (Social Security)`.
 */
export function joinRuleSets(first: NamedRuleSet, second: NamedRuleSet): NamedRuleSet | undefined {
  if (first === second) return first;
  if (!isSupplemental(first)) return;
  if (second === 'Civil' || second === 'Supplemental') return first;
  return first === 'Supplemental' && isSupplemental(second) ? second : undefined;
}
