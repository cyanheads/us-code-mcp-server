/**
 * @fileoverview Inputs that name a part of the Code: `within`, which limits a search or a list, and
 * the `unit` that is browsed.
 * @module mcp-server/tools/shared/scope
 */

import { z } from '@cyanheads/mcp-ts-core';
import { notFound } from '@cyanheads/mcp-ts-core/errors';
import { resolveCitations } from '../../../services/us-code/citation/resolve-citation.js';
import type { ResolvedCitation } from '../../../services/us-code/citation/resolved-citation.js';
import type { UnitScope } from '../../../services/us-code/types.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { nameUnit } from './unit-summary.js';

export const withinField = () =>
  z
    .string()
    .optional()
    .describe(
      'Part of the Code to cover: a title ("Title 42", "42", "18a" for the title 18 appendix), a chapter or a unit below it ("42 U.S.C. ch. 21", "42 U.S.C. ch. 21, subch. VI"), or a key from another answer. Omit to cover the whole Code.',
    );

/** The value of an optional text input, or nothing when it is blank. */
export function given(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

/** What an input that names one part of the Code leads to. */
export type NamedUnits = Pick<ResolvedCitation, 'guidance' | 'units'>;

/**
 * Units that a citation or key names, all of them when they share a number. A bare number is a title.
 * Empty for a list, a range, and a label that does not exist.
 */
export function findUnits(input: string, index: UsCodeIndex): NamedUnits {
  const citation = /^\d{1,2}$/.test(input) ? `Title ${Number(input)}` : input;
  const { deferred, results } = resolveCitations([citation], index, 1);
  const [answer] = results;
  // Each section of a range is answered under its own citation, even the only one there is.
  const isOne = results.length === 1 && deferred.length === 0 && answer?.input === citation;
  if (!isOne) return { units: [] };
  switch (answer.outcome) {
    case 'found':
    case 'ambiguous':
      return answer;
    case 'not_found':
      return { units: [], ...(answer.guidance !== undefined && { guidance: answer.guidance }) };
    default:
      return { units: [] };
  }
}

/** The part of the Code an answer is limited to. */
export interface Scope {
  /** What was covered, for a sentence. */
  readonly name: string;
  readonly notices: readonly string[];
  readonly units: readonly UnitScope[];
}

/**
 * Reads `within`. Undefined when it is blank, which means the whole Code.
 *
 * @throws {McpError} `within_not_found` when it names nothing.
 */
export function readScope(within: string | undefined, index: UsCodeIndex): Scope | undefined {
  const input = given(within);
  if (input === undefined) return;
  const { guidance, units: named } = findUnits(input, index);
  if (named.length === 0) {
    const why = guidance === undefined ? '' : ` ${guidance}`;
    throw notFound(`within "${input}" names no single part of the Code.${why}`, {
      reason: 'within_not_found',
    });
  }
  // Two subdivisions with one label are in one section, which is the smallest part there is.
  const units = [...new Map(named.map(({ unit }) => [unit.id, unit])).values()];
  const name = units.map(nameUnit).join(' and ');
  const notices: string[] = [];
  if (named.some(({ subdivision }) => subdivision !== undefined)) {
    notices.push(`within goes down to whole sections, so all of ${name} was covered.`);
  }
  if (units.length > 1) {
    const list = units.map((unit) => `${unit.key} (${unit.heading})`).join('; ');
    notices.push(`within names ${units.length} units, all of them covered: ${list}.`);
  }
  return { name, notices, units: units.flatMap(({ id }) => index.scope(id) ?? []) };
}
