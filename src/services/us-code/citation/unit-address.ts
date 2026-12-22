/**
 * @fileoverview What a unit of the Code is called: the facts the index builder has in hand when it
 * writes a unit's citation and its link to the official site.
 * @module services/us-code/citation/unit-address
 */

/** An enclosing unit, as far as citations and links need it. */
export interface UnitAncestor {
  readonly heading: string;
  readonly identifier?: string;
  readonly kind: string;
  readonly num?: string;
}

/** What the index builder knows about a unit when it names and links it. */
export interface UnitAddress {
  /** Title first. Empty for a title or an appendix. */
  readonly ancestors: readonly UnitAncestor[];
  readonly heading: string;
  /** Raw USLM identifier. A placeholder's holds a space-joined list or an `A...B` range. */
  readonly identifier?: string;
  /** OLRC element name. */
  readonly kind: string;
  /** Printed number without the section sign. */
  readonly num?: string;
  /**
   * 1 for the first unit with this address, 2 for the second, in document order. Units share an
   * address when {@link firstIdentifier} gives the same value for both: 10 U.S.C. 2891 and the
   * placeholder for 2891 and 2892 do, although their identifiers differ.
   */
  readonly occurrence: number;
  /** Lower-case title number: `42`, `18a`. */
  readonly title: string;
}

/** First identifier of a list or range, which is the address the official site gives the unit. */
export function firstIdentifier(identifier: string): string {
  const [first = identifier] = identifier.split(/ |\.\.\./, 1);
  return first;
}
