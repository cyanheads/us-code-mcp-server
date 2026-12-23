/**
 * @fileoverview What the resolver reads from an index, and the rows it gets.
 * @module services/us-code/citation/citation-lookup
 */

import type { NameLookup } from './parse-named-law.js';
import type { SectionRecord } from './section-table.js';
import type { OutlineEntry } from './subdivision.js';

/** A row of the index's `units` table. */
export interface CitationUnit {
  /** As `formatCitation` gives it. */
  readonly citation?: string;
  readonly heading: string;
  /** Position in document order across the Code. */
  readonly id: number;
  readonly identifier?: string;
  /** Unique address, with `~n` when the identifier is shared. */
  readonly key: string;
  /** OLRC element name. */
  readonly kind: string;
  /** Printed number without the section sign. */
  readonly num?: string;
  /** Id of the enclosing unit. Absent for a title or an appendix. */
  readonly parent?: number;
  /** `current`, or OLRC's own value: `repealed`, `transferred`, `unknown`. */
  readonly status: string;
  /** Lower-case title number: `42`, `18a`. */
  readonly title: string;
}

/** Where OLRC's own heading or note on a placeholder points. */
export interface PlaceholderTarget {
  readonly citation: string;
  readonly from: 'codification_note' | 'heading';
  readonly key?: string;
}

/** A note under a unit. */
export interface CitationNote {
  /** As printed. */
  readonly heading?: string;
  readonly id: number;
  /** Number callers select it by, from 1. */
  readonly number: number;
  /** OLRC's topic: `priorProvisions`. */
  readonly topic?: string;
}

/** The reads the resolver needs. All are synchronous and come from one index. */
export interface CitationLookup {
  /** Units directly under a unit, in document order. */
  children(unitId: number): readonly CitationUnit[];
  readonly names: NameLookup;
  /** Text of a note, by its `id`. */
  noteContent(noteId: number): { readonly text: string } | undefined;
  /** Notes directly under a unit, in document order. */
  notes(unitId: number): readonly CitationNote[];
  /** Marked subdivisions of a unit, in document order. Empty when it has none. */
  outline(unitId: number): readonly OutlineEntry[];
  /** Where a placeholder points. Empty when it points nowhere. */
  pointsTo(unitId: number): readonly PlaceholderTarget[];
  readonly references: {
    /** How many stored references cite a section number, whether or not the section exists. */
    countByNumber(title: string, sectionNumber: string): number;
  };
  /**
   * Citations of the sections of a title whose amendment notes say that they had this number before,
   * in document order.
   */
  renumberedSections(title: string, sectionNumber: string): readonly string[];
  /**
   * Hits of the notes search `"<title>:<number>"` on topic `historicalAndRevision`. For the acts of
   * the former title 5 appendix the notes print a short name in place of a title: `FACA \u{a7} 10`.
   */
  revisionNoteCount(title: string, sectionNumber: string): number;
  /**
   * Every section number of a title. Empty for a title without any. The resolver builds a lookup
   * table from the array and keeps it for as long as the same array comes back, so an
   * implementation should return one array per title.
   */
  sectionRecords(title: string): readonly SectionRecord[];
  /** Statutory text of a unit. Empty when it has none. */
  text(unitId: number): string;
  unitById(unitId: number): CitationUnit | undefined;
  unitByKey(key: string): CitationUnit | undefined;
  /** Unit with this path on the official site, such as `/us/usc/t28/s1932-1/`. */
  unitByUrlPath(path: string): CitationUnit | undefined;
  /** Units that carry this identifier, in document order. */
  unitsByIdentifier(identifier: string): readonly CitationUnit[];
}
