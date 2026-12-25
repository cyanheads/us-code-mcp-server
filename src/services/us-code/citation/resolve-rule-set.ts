/**
 * @fileoverview Finds the units that print a set of court rules, by the name of the set.
 * @module services/us-code/citation/resolve-rule-set
 */

import type { CitationLookup, CitationUnit } from './citation-lookup.js';
import { type RuleSet, ruleSetOf } from './court-rules.js';
import { readRuleSetName } from './parse-rule-citation.js';
import type { UnitAncestor } from './unit-address.js';
import { UnitFinder } from './unit-finder.js';

/** The set of a unit, seen from a place inside it or beside it. */
const setOf = ({ identifier, title }: CitationUnit, ancestors: readonly UnitAncestor[]) =>
  ruleSetOf({ ancestors, title, ...(identifier !== undefined && { identifier }) });

function unitsOf(set: RuleSet, lookup: CitationLookup): readonly CitationUnit[] {
  const root = new UnitFinder(lookup).ruleRoot(set);
  const sets = (root ? lookup.children(root.id) : []).filter(({ kind }) => kind === 'courtRules');
  const own = sets.filter((unit) => setOf(unit, []) === set);
  if (own.length > 0) return own;
  // The supplemental sets are levels inside the civil rules, told apart by their headings.
  return sets
    .flatMap(({ id }) => lookup.children(id))
    .filter((unit) => setOf(unit, [unit]) === set);
}

/**
 * Units of the set that a text names, and nothing else: `Fed. R. Evid.`, `FRCP`. Both supplemental
 * sets for a name that means both. Empty for any other text.
 */
export function resolveRuleSet(input: string, lookup: CitationLookup): readonly CitationUnit[] {
  const set = readRuleSetName(input);
  if (!set) return [];
  const sets = set === 'Supplemental' ? (['Admiralty', 'SocialSecurity'] as const) : [set];
  return sets.flatMap((each) => unitsOf(each, lookup));
}
