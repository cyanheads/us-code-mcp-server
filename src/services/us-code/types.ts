/**
 * @fileoverview Types shared by the index builder, the index, and the tools.
 * @module services/us-code/types
 */

/** The edition of the Code an index holds. */
export interface ReleaseInfo {
  /** What the text is current through, in OLRC's words, exclusions included. */
  readonly currentThrough: string;
  /** OLRC's name for the edition: `119-162not155`. */
  readonly releasePoint: string;
}

/** How far a build is. */
export interface BuildProgress {
  /** Files indexed so far. */
  readonly done: number;
  readonly total: number;
}

/** What a finished build holds. */
export interface BuildResult {
  /** Names of the title files, in the order indexed. */
  readonly files: readonly string[];
  /** References that OLRC linked. */
  readonly linkedReferences: number;
  readonly names: number;
  readonly notes: number;
  readonly sections: number;
  readonly units: number;
  /** References read from the wording. */
  readonly wordingReferences: number;
}

/** An entry of a source credit as `texts.credits` stores it. */
export interface StoredCreditEntry {
  readonly date?: string;
  /** Key of the law. */
  readonly law?: string;
  readonly provision?: string;
  readonly statutes: readonly string[];
}

/** An enclosing unit as a caller sees it. */
export interface UnitAncestorSummary {
  readonly heading: string;
  readonly key: string;
  /** Printed number: `Title 42`, `CHAPTER 21`. Absent on a unit without one. */
  readonly label?: string;
}

/** What every list says about a unit. */
export interface UnitSummary {
  /** Title first. Empty for a title or an appendix. */
  readonly ancestors: readonly UnitAncestorSummary[];
  readonly citation?: string;
  readonly heading: string;
  readonly id: number;
  readonly key: string;
  readonly kind: string;
  readonly label?: string;
  /** Ancestors in one line, title first. Empty for a title or an appendix. */
  readonly location: string;
  /** Notes directly under the unit. */
  readonly noteCount: number;
  /** Whether the unit's title has been enacted as law. */
  readonly positiveLaw: boolean;
  /** Sections, rules, and plans inside, placeholders included. 0 for one of those itself. */
  readonly sectionCount: number;
  readonly sourceUrl?: string;
  /** `current`, or OLRC's own value. */
  readonly status: string;
  readonly title: string;
}

/** A title or an appendix. */
export interface TitleInfo {
  readonly name: string;
  /** `42`, `18a` */
  readonly number: string;
  readonly positiveLaw: boolean;
}

/** An editorial footnote. `[^1]` in the text calls the one with marker `1`. */
export interface FootnoteInfo {
  readonly marker: string;
  readonly text: string;
}

/** One law of a source credit. */
export interface CreditEntryInfo {
  /** `YYYY-MM-DD` */
  readonly date?: string;
  /** `Pub. L. 111–203`, `June 6, 1934, ch. 404`, `R.S.` */
  readonly law?: string;
  readonly provision?: string;
  readonly statutesAtLarge: readonly { readonly citation: string; readonly url?: string }[];
  readonly url?: string;
}

export interface SourceCreditInfo {
  /** Empty for a court rule, whose credit names no law. */
  readonly entries: readonly CreditEntryInfo[];
  readonly text: string;
}

/** A subdivision, or a level that a list of subdivisions belongs to. */
export interface SubdivisionInfo {
  readonly characters: number;
  readonly heading?: string;
  /** Position in the unit's outline. */
  readonly index: number;
  readonly key: string;
  /** `(c)(3)` */
  readonly label: string;
}

/** An ancestor's own words around a selected subdivision. */
export interface ContextLevel {
  readonly label: string;
  /** Marked parts are replaced by a line that holds `…`. */
  readonly text: string;
}

/** A note as listed. */
export interface NoteInfo {
  readonly characters: number;
  readonly group?: string;
  readonly heading?: string;
  readonly id: number;
  readonly number: number;
  readonly topic?: string;
}

/** Notes in which OLRC tells of changes that the text of a provision does not show. */
export interface UnshownChanges {
  readonly notes: readonly NoteInfo[];
  /** Whose notes they are: the provision, or a unit around it. */
  readonly unit: { readonly citation?: string; readonly id: number; readonly key: string };
}

/** A note as read. */
export interface NoteContent {
  readonly footnotes: readonly FootnoteInfo[];
  readonly text: string;
}

/** Units a search or list is limited to: ids of units, and of the notes under them. */
export interface UnitScope {
  readonly id: number;
  readonly last: number;
  readonly notes?: { readonly first: number; readonly last: number };
}

/** Rows to return, and rows to skip first. */
export interface PageRequest {
  readonly limit: number;
  readonly offset: number;
}

export type SearchCorpus = 'names' | 'notes' | 'text';

/** A search, with its query in FTS5 syntax. */
export interface SearchRequest {
  readonly match: string;
  /** Only these note topics, in OLRC's spelling. Empty for all. */
  readonly noteTopics?: readonly string[];
  /** Ranks and marks the hits in place of `match`. Each hit must match it too. */
  readonly ranking?: string;
  /** Empty for the whole Code. */
  readonly within?: readonly UnitScope[];
}

export type NoteReference = Pick<NoteInfo, 'heading' | 'number' | 'topic'>;

export interface SearchHit {
  /** Printed form of the law OLRC credits with `name`. */
  readonly law?: string;
  /** Name of a law, in a search of names. */
  readonly name?: string;
  readonly note?: NoteReference;
  readonly snippet?: string;
  readonly unit: UnitSummary;
}

export type ReferencePlace = 'heading' | 'note' | 'source_credit' | 'text';

export interface ReferenceFilter {
  /** Leave out placeholders. */
  readonly currentOnly?: boolean;
  /** Only this place. */
  readonly foundIn?: ReferencePlace;
  /** Empty for the whole Code. */
  readonly within?: readonly UnitScope[];
}

/** Counts of the rows about a section. */
export interface SectionReferenceCounts extends ReferenceCounts {
  /** Rows of a range that the target stands inside. */
  readonly ranges: number;
}

/** A section, or a subdivision of one, that provisions cite. */
export interface SectionTarget {
  /**
   * Units that carry the number. Their citations of it are self-references. When there are none,
   * the number was never used, and stands inside no range.
   */
  readonly ownUnits: readonly number[];
  /** `c/3`, or empty for the whole section. */
  readonly path: string;
  readonly sectionNumber: string;
  readonly title: string;
}

/** Only levels explicitly named in the citation, in upper case. */
export interface LawScope {
  readonly division?: string;
  readonly title?: string;
}

/** A law, or a part of one, that provisions name. */
export interface LawReferenceTarget {
  /** `117-228`, `1934-06-06/404`, `rs` for the Revised Statutes. */
  readonly law: string;
  readonly scope?: LawScope;
  readonly section?: string;
}

export interface ReferenceRow {
  readonly basis: 'link' | 'wording';
  /**
   * What is cited: `26 U.S.C. § 501(c)(3)`, a range around the target such as `5 U.S.C. §§ 551 to
   * 559`, or the provision of the law as printed.
   */
  readonly cites?: string;
  readonly foundIn: ReferencePlace;
  readonly note?: NoteReference;
  readonly snippet: string;
  /** Citing subdivision: `(c)(3)`. */
  readonly subdivision?: string;
  readonly unit: UnitSummary;
}

export interface ReferenceCounts {
  readonly citingUnits: number;
  /** Citations of a section by itself, which are left out of the rows. */
  readonly selfReferences: number;
  readonly total: number;
}
