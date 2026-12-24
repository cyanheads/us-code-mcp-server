/**
 * @fileoverview What a citation says, before any data is looked at.
 * @module services/us-code/citation/parsed-citation
 */

import type { RuleSet } from './court-rules.js';
import type { ChapterPart } from './format-citation.js';
import type { SectionRange } from './section-table.js';

/** One item of a list of sections, or of rules or articles, which are listed the same way. */
export type ListItem =
  | {
      readonly kind: 'section';
      /** Whether `et seq.` or `ff.` follows this item inside a list. */
      readonly etSeq?: true;
      /** Set when the item's `et seq.` was written `ff.`, which can also be letters of the number. */
      readonly ff?: true;
      /** May hold a range written with a dash (`78a-78qq`), which only the data can tell apart. */
      readonly number: string;
      readonly path: readonly string[];
    }
  | ({ readonly kind: 'range' } & SectionRange)
  | {
      /**
       * Another subdivision of the section named last, as written: `(7)(C)` after `552(b)(6) and`.
       * Labels can leave open which level goes on, and only the data can tell.
       */
      readonly kind: 'subdivision';
      /** Whether it is the end of a range that the item before it opens. */
      readonly isEnd: boolean;
      readonly labels: readonly string[];
    };

/** An advisory committee's note that a citation of a rule points to. */
export interface CommitteeNote {
  /** Whether it is the note on the proposed rules, which OLRC prints without a year. */
  readonly isProposed: boolean;
  /** Year of the amendment, or of the adoption of the rule. */
  readonly year?: string;
}

/** Parts of a citation that are understood and not acted on. */
export interface SetAside {
  /** Set on rules alone. */
  readonly committeeNote?: CommitteeNote;
  /** Parenthetical as written: `(2018 ed.)`. */
  readonly edition?: string;
  readonly etSeq: boolean;
  /** Set when `et seq.` was written `ff.`, which can also be letters of the section number. */
  readonly ff?: true;
  /** Words in front of the citation: `Clean Air Act`, `See`. */
  readonly lead?: string;
  readonly note: boolean;
  /** Leading signal standing in front of a law-name `lead`: `See` in `See Clean Air Act, 42 U.S.C. § 7401`. */
  readonly signal?: string;
  /** Everything else, as written: `(Title IX)`, `as amended`, `#tab_1` of a link. */
  readonly words?: readonly string[];
}

/** Why a string was not read, with what the answer needs to say so. */
export type Unparsed = { readonly kind: 'unparsed' } & (
  | { readonly reason: 'regulation' | 'unknown_form' }
  | {
      readonly reason: 'law';
      /** The law in its printed form, when none of its sections is named. */
      readonly wholeLaw?: string;
    }
  | {
      readonly reason: 'leftover';
      /** What was read before the reader stopped. */
      readonly citation: string;
      readonly tail: string;
    }
  | {
      readonly reason: 'lead';
      /** The citation that stands behind words that can change what it names. */
      readonly citation: string;
      readonly lead: string;
    }
  | { readonly reason: 'no_title'; readonly number: string }
  | {
      /** Set once the heading was looked up: the words behind the citation are not it. */
      readonly reason: 'other_heading';
      readonly citation: string;
      /** What the words can be compared with, one or more. */
      readonly headings: readonly string[];
      readonly words: string;
    }
  | {
      readonly reason: 'no_rule_set';
      /** `12(b)(6)` */
      readonly rule: string;
    }
);

export type HabeasSection = '2254' | '2255';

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
      readonly items: readonly ListItem[];
      /** Written with `§§` or `sections`. */
      readonly plural: boolean;
      readonly title: string;
    }
  | { readonly kind: 'title'; readonly title: string }
  | {
      readonly kind: 'chapter';
      /** Units inside the chapter, outermost first. Absent when the chapter itself is meant. */
      readonly below?: readonly ChapterPart[];
      readonly chapter: string;
      readonly title: string;
    }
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
  | {
      readonly kind: 'plan';
      readonly number: number;
      readonly section?: { readonly number: string; readonly path: readonly string[] };
      readonly year: string;
    }
  | {
      /** A rule for habeas corpus cases, which the Code prints in the notes of a section. */
      readonly kind: 'habeas_rule';
      /** Absent when none is named, or several. */
      readonly rule?: string;
      /** Section of title 28 that holds the notes. */
      readonly section: HabeasSection;
    }
  | {
      readonly kind: 'rule';
      readonly path: readonly string[];
      readonly rule: string;
      readonly set: RuleSet;
    }
  | {
      /** Several rules of one set, or several subdivisions of a rule. */
      readonly kind: 'rules';
      readonly items: readonly ListItem[];
      readonly set: RuleSet;
    }
  | {
      /** Articles of the Uniform Code of Military Justice, one or more. */
      readonly kind: 'articles';
      readonly items: readonly ListItem[];
    }
  | {
      /** Several citations in one text, each with what is set aside from it alone. */
      readonly kind: 'several';
      /** One can be refused for the words behind it, when those can be its heading. */
      readonly parts: readonly ParsedCitation[];
    }
  | Unparsed;

export type ParsedCitation = CitationReading & {
  /** The citation as given. */
  readonly input: string;
  readonly setAside: SetAside;
};
