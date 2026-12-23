/**
 * @fileoverview Conditions that queries on an index are put together from, and those that keep one
 * to a part of the Code.
 * @module services/us-code/condition
 */

import type { SQLInputValue } from 'node:sqlite';
import type { UnitScope } from './types.js';

/** A condition and the values it binds. */
export interface Condition {
  readonly sql: string;
  readonly values: readonly SQLInputValue[];
}

/** Leaves nothing out. */
export const EVERYTHING: Condition = { sql: '', values: [] };

/** `AND (column BETWEEN ? AND ? OR …)`, or nothing when the whole Code is meant. */
export function between(
  column: string,
  within: readonly UnitScope[] | undefined,
  range: (scope: UnitScope) => readonly [number, number],
): Condition {
  if (!within?.length) return EVERYTHING;
  return {
    sql: ` AND (${within.map(() => `${column} BETWEEN ? AND ?`).join(' OR ')})`,
    values: within.flatMap(range),
  };
}

/** For a column that holds ids of units. */
export const unitRange = ({ id, last }: UnitScope): readonly [number, number] => [id, last];

/** For a column that holds ids of notes. A unit without notes gets a range that holds none. */
export const noteRange = ({ notes }: UnitScope): readonly [number, number] =>
  notes ? [notes.first, notes.last] : [0, -1];
