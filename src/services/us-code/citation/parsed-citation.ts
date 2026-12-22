/**
 * @fileoverview What a citation says, before any data is looked at.
 * @module services/us-code/citation/parsed-citation
 */

import type { RuleSet } from './court-rules.js';
import type { SectionRange } from './section-table.js';

/** One section, or everything between two, in a list of sections. */
export type SectionItem =
  | {
      readonly kind: 'section';
      /** May hold a range written with a dash (`78a-78qq`), which only the data can tell apart. */
      readonly number: string;
      readonly path: readonly string[];
    }
  | ({ readonly kind: 'range' } & SectionRange);

/** Parts of a citation that are understood and not acted on. */
export interface SetAside {
  /** Parenthetical as written: `(2018 ed.)`. */
  readonly edition?: string;
  readonly etSeq: boolean;
  readonly note: boolean;
}

/** Why a string was not read, with what the answer needs to say so. */
export type Unparsed = { readonly kind: 'unparsed' } & (
  | { readonly reason: 'law' | 'regulation' | 'unknown_form' }
  | {
      readonly reason: 'leftover';
      /** What was read before the reader stopped. */
      readonly citation: string;
      readonly tail: string;
    }
  | { readonly reason: 'no_title'; readonly number: string }
);

/** What a citation names. Titles are lower-case numbers: `42`, `18a`. */
export type CitationReading =
  | {
      /** Path on uscode.house.gov, with a slash at both ends. */
      readonly kind: 'url';
      readonly path: string;
    }
  | {
      /** A key, or an OLRC identifier with or without a subdivision path. */
      readonly kind: 'key';
      readonly key: string;
    }
  | {
      readonly kind: 'sections';
      readonly items: readonly SectionItem[];
      /** Written with `§§` or `sections`. */
      readonly plural: boolean;
      readonly title: string;
    }
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'chapter'; readonly chapter: string; readonly title: string }
  | {
      readonly kind: 'appendix';
      /** Position of an act in the title 18 appendix: 3 for `App. 3` and `App. III`. */
      readonly item?: number;
      readonly path: readonly string[];
      readonly section?: string;
      readonly title: string;
    }
  | {
      /** An act that an appendix prints in full, cited by its public law. */
      readonly kind: 'appendix_act';
      /** `96-456` */
      readonly law: string;
      readonly path: readonly string[];
      readonly section?: string;
      readonly title: string;
    }
  | { readonly kind: 'plan'; readonly number: number; readonly year: string }
  | {
      readonly kind: 'rule';
      readonly path: readonly string[];
      readonly rule: string;
      readonly set: RuleSet;
    }
  | Unparsed;

export type ParsedCitation = CitationReading & {
  /** The citation as given. */
  readonly input: string;
  readonly setAside: SetAside;
};
