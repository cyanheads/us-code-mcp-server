/**
 * @fileoverview The sets of court rules in the title 11, 18, and 28 appendices, and how to tell
 * which set a rule belongs to.
 * @module services/us-code/citation/court-rules
 */

import type { UnitAddress } from './unit-address.js';

/** A set of rules that numbers its own rules. */
export type RuleSet = 'Admiralty' | 'App' | 'Bankr' | 'Civil' | 'Crim' | 'Evid' | 'SocialSecurity';

const SET_BY_SEGMENT = new Map<string, RuleSet>([
  ['App', 'App'],
  ['Civil', 'Civil'],
  ['Crim', 'Crim'],
  ['Evid', 'Evid'],
]);

/**
 * Rule set of a `courtRule`, or of the unit that holds a whole set. The two sets of supplemental
 * rules share the civil rules' identifiers (`…/Civil/rule5` names two rules), so only the heading of
 * the enclosing level tells them apart. Bankruptcy identifiers name no set at all.
 */
export function ruleSetOf(
  unit: Pick<UnitAddress, 'ancestors' | 'identifier' | 'title'>,
): RuleSet | undefined {
  if (unit.title === '11a') return 'Bankr';
  for (const { kind, heading } of unit.ancestors) {
    if (kind !== 'level') continue;
    if (/social security/i.test(heading)) return 'SocialSecurity';
    if (/admiralty/i.test(heading)) return 'Admiralty';
  }
  const segment = /\/courtRules\/(\w+)(?:\/|$)/.exec(unit.identifier ?? '')?.[1];
  return segment === undefined ? undefined : SET_BY_SEGMENT.get(segment);
}

/** Rule number at the end of a rule's identifier: `5`, `12.1`, `71A`, `E`. */
export function ruleNumberOf(identifier: string | undefined): string | undefined {
  return /\/rule([0-9A-Za-z.]+)$/.exec(identifier ?? '')?.[1];
}
