/**
 * @fileoverview The answer to a citation: the units it names, and how each was matched.
 * @module services/us-code/citation/resolved-citation
 */

import type { CitationUnit } from './citation-lookup.js';

export type CitationOutcome =
  | 'ambiguous'
  | 'enclosing_provision'
  | 'found'
  | 'not_found'
  | 'subdivision_not_found'
  | 'unparsed';

/** How a unit was matched. */
export type MatchedBy = 'key' | 'listed_placeholder' | 'number' | 'range_placeholder';

/** The subdivision a citation selects, or the closest level above it that exists. */
export interface ResolvedSubdivision {
  readonly heading?: string;
  /** Position in the unit's outline. */
  readonly index: number;
  readonly key: string;
  /** `(c)(3)` */
  readonly label: string;
  /** `c/3` */
  readonly path: string;
}

export interface ResolvedUnit {
  readonly matchedBy: MatchedBy;
  /** Absent when the whole unit is meant, or when no level of the path exists. */
  readonly subdivision?: ResolvedSubdivision;
  readonly unit: CitationUnit;
}

/** Answer to one citation, or to one provision of a list or range. */
export interface ResolvedCitation {
  readonly guidance?: string;
  readonly input: string;
  readonly outcome: CitationOutcome;
  /** Empty for `not_found` and `unparsed`. */
  readonly units: readonly ResolvedUnit[];
}

/** An answer whose input is known to the caller. */
export interface Resolution {
  readonly guidance: readonly string[];
  /** Set when the provision returned prints the first labels of a path and not all of them. */
  readonly isPartial?: true;
  readonly outcome: CitationOutcome;
  readonly units: readonly ResolvedUnit[];
}
