/**
 * @fileoverview Paths of units on uscode.house.gov. A path is built only for the forms the site
 * was seen to answer.
 * @module services/us-code/citation/source-url
 */

import { type RuleSet, ruleNumberOf, ruleSetOf } from './court-rules.js';
import { sectionNumbers } from './section-number.js';
import { firstIdentifier, type UnitAddress } from './unit-address.js';

const ORIGIN = 'https://uscode.house.gov';

/** Path of a rule set. The supplemental rules have a group of their own inside the civil rules. */
const RULE_PATH = {
  Admiralty: 'Civil/admiralty',
  App: 'App',
  Bankr: 'Bankr',
  Civil: 'Civil',
  Crim: 'Crim',
  Evid: 'Evid',
  SocialSecurity: 'Civil/socialSecurity',
} satisfies Record<RuleSet, string>;

/** Kinds that divide a rule set. The site puts their identifier's last segment in the path. */
const RULE_GROUPS: ReadonlySet<string> = new Set(['title', 'article', 'part']);

function rulePath(unit: UnitAddress): string | undefined {
  const set = ruleSetOf(unit);
  const rule = ruleNumberOf(unit.identifier);
  if (!set || !rule) return;
  const parent = unit.ancestors.at(-1);
  const group =
    parent?.identifier && RULE_GROUPS.has(parent.kind)
      ? `${parent.identifier.slice(parent.identifier.lastIndexOf('/') + 1)}/`
      : '';
  return `/us/usc/t${unit.title}/courtRules/${RULE_PATH[set]}/${group}rule${rule}/`;
}

/**
 * Path of a unit on the official site, such as `/us/usc/t42/s1983/`. Undefined for units the site
 * has no page for: chapters and other hierarchy units, appellate forms, and appendix placeholders
 * without an identifier.
 */
export function sourceUrlPath(unit: UnitAddress): string | undefined {
  const { ancestors, identifier, kind, occurrence, title } = unit;
  switch (kind) {
    case 'section': {
      if (!identifier) return;
      const address = firstIdentifier(identifier).replaceAll('\u{2013}', '-');
      const repeat = occurrence > 1 && sectionNumbers(identifier) ? `-${occurrence - 1}` : '';
      return `${address}${repeat}/`;
    }
    case 'courtRule':
      return rulePath(unit);
    case 'reorganizationPlan':
      return identifier && `${identifier.replace('/reorgPlan/', '/reorgPlans/')}/`;
    case 'title':
    case 'appendix':
      return ancestors.length === 0 ? `/us/usc/t${title}/` : undefined;
    default:
      return;
  }
}

/** Full address of a stored path. */
export function sourceUrl(urlPath: string): string {
  return ORIGIN + urlPath;
}
