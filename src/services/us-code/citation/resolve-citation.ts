/**
 * @fileoverview Finds the provisions a parsed citation names, and says what to do when it names
 * none, or more than one.
 * @module services/us-code/citation/resolve-citation
 */

import { toRoman } from './citation-grammar.js';
import { type RuleSet, ruleNumberOf, ruleSetOf } from './court-rules.js';
import {
  formatCode,
  formatPath,
  formatRule,
  formatSection,
  formatSectionNumbers,
} from './format-citation.js';
import { guidance } from './guidance.js';
import { parseCitation } from './parse-citation.js';
import type { ParsedCitation, SectionItem } from './parsed-citation.js';
import { countUnmarked, findMisplaced } from './printed-labels.js';
import { isSectionNumber, sectionNumbers, sortKey } from './section-number.js';
import {
  type SectionRange,
  type SectionRecord,
  SectionTable,
  suggestRange,
} from './section-table.js';
import {
  childIndices,
  matchKeyPath,
  matchPath,
  type OutlineEntry,
  type PathMatch,
  subdivisionKeys,
} from './subdivision.js';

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

/** The reads the resolver needs. All are synchronous and come from one index. */
export interface CitationLookup {
  /** Units directly under a unit, in document order. */
  children(unitId: number): readonly CitationUnit[];
  /** Marked subdivisions of a unit, in document order. Empty when it has none. */
  outline(unitId: number): readonly OutlineEntry[];
  /** Where a placeholder points. Empty when it points nowhere. */
  pointsTo(unitId: number): readonly PlaceholderTarget[];
  /** How many stored references cite a section number, whether or not the section exists. */
  referenceCount(title: string, sectionNumber: string): number;
  /** Hits of the notes search `"<title>:<number>"` on topic `historicalAndRevision`. */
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
interface Resolution {
  readonly guidance: readonly string[];
  readonly outcome: CitationOutcome;
  readonly units: readonly ResolvedUnit[];
}

/** One answer in a sequence, and the citations that would give it and everything after it. */
interface Answer {
  remainder(): readonly string[];
  readonly result: ResolvedCitation;
}

/** Units that hold statutory text. The other kinds hold units. */
const PROVISION_KINDS: ReadonlySet<string> = new Set([
  'courtRule',
  'reorganizationPlan',
  'section',
]);

/** Appendix that prints each rule set. */
const RULE_TITLES = {
  Admiralty: '28a',
  App: '28a',
  Bankr: '11a',
  Civil: '28a',
  Crim: '18a',
  Evid: '28a',
  SocialSecurity: '28a',
} satisfies Record<RuleSet, string>;

/** A key nests at most eight levels of subdivision, and never needs more tries than this. */
const MAX_KEY_LEVELS = 12;

const tables = new WeakMap<readonly SectionRecord[], SectionTable>();

/** Resolves citations against one index. */
class Resolver {
  readonly #lookup: CitationLookup;

  constructor(lookup: CitationLookup) {
    this.#lookup = lookup;
  }

  /** Answers a citation: once, or once per provision for a list or a range. */
  *answer(parsed: ParsedCitation): Generator<Answer> {
    if (parsed.kind === 'sections') {
      yield* this.#sections(parsed);
      return;
    }
    const { input } = parsed;
    const result = this.#result(input, this.#single(parsed), parsed.setAside, true);
    yield { result, remainder: () => [input] };
  }

  #single(parsed: Exclude<ParsedCitation, { readonly kind: 'sections' }>): Resolution {
    switch (parsed.kind) {
      case 'unparsed':
        return { outcome: 'unparsed', units: [], guidance: [this.#unparsed(parsed)] };
      case 'url': {
        const unit = this.#lookup.unitByUrlPath(parsed.path);
        if (unit) return this.#units([{ unit, matchedBy: 'key' }], parsed.path);
        return this.#key(parsed.path.replaceAll('-', '\u{2013}').replace(/\/$/, ''));
      }
      case 'key':
        return this.#key(parsed.key);
      case 'title':
        return this.#title(parsed.title);
      case 'chapter':
        return this.#chapter(parsed.title, parsed.chapter);
      case 'appendix':
        return this.#appendix(parsed);
      case 'appendix_act':
        return this.#appendixAct(parsed);
      case 'plan':
        return this.#plan(parsed.number, parsed.year);
      case 'rule':
        return this.#rule(parsed);
      default:
        return parsed satisfies never;
    }
  }

  #unparsed(parsed: Extract<ParsedCitation, { readonly kind: 'unparsed' }>): string {
    switch (parsed.reason) {
      case 'leftover':
        return guidance.leftover(parsed.tail, parsed.citation);
      case 'no_title':
        return guidance.noTitleNumber(parsed.number);
      case 'regulation':
        return guidance.regulation;
      case 'law':
        return guidance.sectionOfAct(parsed.input.trim());
      case 'unknown_form':
        return guidance.unknownForm;
      default:
        return parsed satisfies never;
    }
  }

  /** Adds what was set aside to an answer. A closing `note` or `et seq.` is about the last one. */
  #result(
    input: string,
    { guidance: own, outcome, units }: Resolution,
    { edition, etSeq, note }: ParsedCitation['setAside'],
    last: boolean,
  ): ResolvedCitation {
    const all = [...own];
    const [first] = units;
    if (last && first && note) all.push(guidance.note);
    if (last && first && etSeq) {
      const parent = this.#parent(first.unit);
      if (parent) all.push(guidance.etSeq(parent.key));
    }
    if (edition !== undefined) all.push(guidance.edition(edition));
    return { input, outcome, units, ...(all.length > 0 && { guidance: all.join(' ') }) };
  }

  #parent({ parent }: CitationUnit): CitationUnit | undefined {
    return parent === undefined ? undefined : this.#lookup.unitById(parent);
  }

  #titleUnit(title: string): CitationUnit | undefined {
    return this.#lookup.unitByKey(`/us/usc/t${title}`);
  }

  /** Units of one kind in a title, found by walking down to them. */
  #unitsOfKind(root: CitationUnit, kind: string): CitationUnit[] {
    const found: CitationUnit[] = [];
    const open = [root];
    for (let unit = open.pop(); unit; unit = open.pop()) {
      if (unit.kind === kind && unit !== root) found.push(unit);
      else if (!PROVISION_KINDS.has(unit.kind) && unit.kind !== 'chapter') {
        open.push(...this.#lookup.children(unit.id));
      }
    }
    return found.sort((a, b) => a.id - b.id);
  }

  /* ------------------------------ Units and paths ------------------------------ */

  #notFound(...lines: string[]): Resolution {
    return { outcome: 'not_found', units: [], guidance: lines };
  }

  #noSuchTitle(title: string): Resolution {
    return this.#notFound(title === '53' ? guidance.reservedTitle : guidance.noSuchTitle);
  }

  /** Answer for an appendix the Code does not have. `appendix` is `46a`. */
  #noSuchAppendix(appendix: string, section?: string): Resolution {
    const title = appendix.slice(0, -1);
    if (!this.#titleUnit(title)) return this.#noSuchTitle(title);
    const notes =
      section === undefined ? 0 : this.#lookup.revisionNoteCount(`${title} App.`, section);
    return this.#notFound(guidance.noSuchAppendix(title, section, notes));
  }

  /** Answer for units named without a path. */
  #units(units: readonly ResolvedUnit[], citation: string): Resolution {
    if (units.length > 1) {
      const choices = units.map(({ unit }) => unit);
      return {
        outcome: 'ambiguous',
        units,
        guidance: [guidance.ambiguousSection(citation, choices)],
      };
    }
    const unit = units[0]?.unit;
    const isContainer =
      unit && !PROVISION_KINDS.has(unit.kind) && this.#lookup.text(unit.id) === '';
    return {
      outcome: 'found',
      units,
      guidance: isContainer ? [guidance.hierarchyUnit(unit.key)] : [],
    };
  }

  /**
   * Answer for a path inside one or more units. The units that have the path win over those that
   * do not. When none has it, the closest level that exists is returned, and the text decides
   * whether the label is printed without markup, or marked in another place.
   */
  #path(
    candidates: readonly ResolvedUnit[],
    labels: readonly string[],
    citation: string,
    match: (outline: readonly OutlineEntry[]) => PathMatch,
  ): Resolution {
    const attempts = candidates.map((candidate) => {
      const outline = this.#lookup.outline(candidate.unit.id);
      return { candidate, outline, match: match(outline) };
    });

    const found = attempts.flatMap(({ candidate, outline, match: { kind, indices } }) =>
      kind === 'found' ? indices.map((index) => this.#subdivision(candidate, outline, index)) : [],
    );
    if (found.length > 1) {
      return {
        outcome: 'ambiguous',
        units: found,
        guidance: [this.#ambiguousPath(found, labels, citation)],
      };
    }
    if (found.length === 1) return { outcome: 'found', units: found, guidance: [] };

    const levels = attempts.flatMap(({ candidate, outline, match: past }) => {
      if (past.kind === 'found') return [];
      const text = this.#lookup.text(candidate.unit.id);
      const parents = past.indices.length > 0 ? past.indices : [undefined];
      return parents.map((parent) => ({
        candidate,
        depth: past.depth,
        isPlaceholder: candidate.unit.status !== 'current' && text === '',
        outline,
        parent,
        text,
        unit: this.#level(candidate, outline, parent),
      }));
    });

    const printed = levels.map(({ depth, outline, parent, text }) =>
      countUnmarked(text, outline, parent, labels.slice(depth)),
    );
    const most = Math.max(...printed);
    if (most > 0) {
      const printing = levels.filter((_, position) => printed[position] === most);
      const lines = printing.map(({ depth, unit }) =>
        guidance.enclosing(
          formatPath(labels.slice(depth, depth + most)),
          nameOf(unit),
          formatPath(labels.slice(depth + most)),
        ),
      );
      return {
        outcome: 'enclosing_provision',
        units: printing.map(({ unit }) => unit),
        guidance: [...new Set(lines)],
      };
    }

    const misplaced = levels.flatMap(({ candidate, depth, outline, parent, text }) => {
      const missing = labels.slice(depth);
      const found = findMisplaced(text, outline, parent, missing);
      if (!found) return [];
      const { count, enclosing, markedAs } = found;
      const above = enclosing === undefined ? 0 : (outline[enclosing]?.[0].split('/').length ?? 0);
      const unit = this.#level(candidate, outline, enclosing);
      const line = guidance.misplaced(
        formatPath(missing.slice(0, 1)),
        formatPath(markedAs),
        formatPath(labels.slice(above, depth + count)),
        nameOf(unit),
        formatPath(labels.slice(depth + count)),
      );
      return [{ line, unit }];
    });
    if (misplaced.length > 0) {
      return {
        outcome: 'enclosing_provision',
        units: misplaced.map(({ unit }) => unit),
        guidance: [...new Set(misplaced.map(({ line }) => line))],
      };
    }

    const depth = Math.max(...levels.map((level) => level.depth));
    const deepest = levels.filter((level) => level.depth === depth);
    const live = deepest.filter(({ isPlaceholder }) => !isPlaceholder);
    const closest = live.length > 0 ? live : deepest;
    const isRepeated = new Set(closest.map(({ unit: { unit } }) => unit)).size > 1;
    const lines = closest.map(({ isPlaceholder, outline, parent, unit: { subdivision, unit } }) => {
      const name = isRepeated ? unit.key : (unit.citation ?? unit.key);
      if (isPlaceholder) {
        const targets = this.#lookup.pointsTo(unit.id).map((target) => target.citation);
        return guidance.placeholder(name, unit.status, [...new Set(targets)]);
      }
      const level = subdivision?.label ?? name;
      const siblings = childIndices(outline, parent).map(
        (index) => `(${outline[index]?.[0].split('/').at(-1)})`,
      );
      return siblings.length > 0
        ? guidance.noSuchLabel(name, formatPath(labels), level, siblings)
        : guidance.noLabels(level, `(${labels[depth]})`);
    });
    return {
      outcome: 'subdivision_not_found',
      units: closest.map(({ unit }) => unit),
      guidance: [...new Set(lines)],
    };
  }

  /** A level of a unit, or the unit itself when no level is given. */
  #level(
    candidate: ResolvedUnit,
    outline: readonly OutlineEntry[],
    index: number | undefined,
  ): ResolvedUnit {
    return index === undefined ? candidate : this.#subdivision(candidate, outline, index);
  }

  #subdivision(
    { matchedBy, unit }: ResolvedUnit,
    outline: readonly OutlineEntry[],
    index: number,
  ): ResolvedUnit {
    const [path, heading] = outline[index] as OutlineEntry;
    const key = subdivisionKeys(unit.key, outline)[index] as string;
    return {
      matchedBy,
      unit,
      subdivision: { index, key, label: formatPath(path), path, ...(heading && { heading }) },
    };
  }

  #ambiguousPath(
    found: readonly ResolvedUnit[],
    labels: readonly string[],
    citation: string,
  ): string {
    const units = new Set(found.map(({ unit }) => unit));
    const label = formatPath(labels);
    if (units.size === 1) return guidance.ambiguousSubdivision(citation, label, found.length);
    return guidance.ambiguousSection(
      citation + label,
      found.map(({ subdivision, unit }) => ({
        heading: subdivision?.heading ?? unit.heading,
        key: subdivision?.key ?? unit.key,
      })),
    );
  }

  /** Answer for units with the path a citation gave, which is often empty. */
  #select(units: readonly ResolvedUnit[], path: readonly string[], citation: string): Resolution {
    if (path.length === 0) return this.#units(units, citation);
    return this.#path(units, path, citation, (outline) => matchPath(outline, path));
  }

  /* --------------------------------- Sections ---------------------------------- */

  #table(title: string): SectionTable {
    const records = this.#lookup.sectionRecords(title);
    let table = tables.get(records);
    if (!table) {
      table = new SectionTable(records);
      tables.set(records, table);
    }
    return table;
  }

  #sectionUnit(unitId: number): ResolvedUnit | undefined {
    const unit = this.#lookup.unitById(unitId);
    if (!unit) return;
    const read = unit.identifier === undefined ? undefined : sectionNumbers(unit.identifier);
    if (read?.range) return { unit, matchedBy: 'range_placeholder' };
    return { unit, matchedBy: (read?.numbers.length ?? 1) > 1 ? 'listed_placeholder' : 'number' };
  }

  #sectionUnits(unitIds: readonly number[]): ResolvedUnit[] {
    return unitIds.flatMap((unitId) => this.#sectionUnit(unitId) ?? []);
  }

  #noSuchSection(title: string, number: string, table: SectionTable, plural: boolean): Resolution {
    const { from, to } = { from: number, to: undefined, ...suggestRange(number) };
    const nearest = table.nearest(number, (unitId) => {
      const unit = this.#lookup.unitById(unitId);
      const read = unit?.identifier === undefined ? undefined : sectionNumbers(unit.identifier);
      return read ? formatSectionNumbers(read) : (unit?.num ?? '');
    });
    const references = this.#lookup.referenceCount(title, number);
    const notes = this.#lookup.revisionNoteCount(title, number);
    const lines = [guidance.noSuchSection(title, number, nearest, references)];
    if (notes > 0) lines.push(guidance.oldNumber(title, number, notes));
    if (!plural && to !== undefined) lines.push(guidance.maybeRange(title, from, to));
    return this.#notFound(...lines);
  }

  /** Answers a list of sections, one provision at a time. */
  *#sections(parsed: Extract<ParsedCitation, { readonly kind: 'sections' }>): Generator<Answer> {
    const { input, items, plural, setAside, title } = parsed;
    const exists = this.#titleUnit(title) !== undefined;
    const table = this.#table(title);

    /** The items from a position on, as one citation. */
    const listFrom = (position: number): readonly string[] => {
      if (position === 0) return [input];
      if (position >= items.length) return [];
      return close([formatItems(title, items.slice(position), plural)], setAside, true);
    };

    for (const [position, item] of items.entries()) {
      const isLast = position === items.length - 1;
      const written = items.length === 1 ? input : formatItems(title, [item], plural);
      const single = (resolution: Resolution): Answer => ({
        result: this.#result(written, resolution, setAside, isLast),
        remainder: () => listFrom(position),
      });

      if (!exists) {
        yield single(this.#noSuchTitle(title));
        continue;
      }
      let range: SectionRange | undefined;
      if (item.kind === 'range') {
        range = item;
      } else {
        const { number, path } = item;
        const named = table.named(number);
        // `1-20` falls inside the placeholder for 1 to 1j, so it is tried as a range before that.
        if (named.length === 0 && path.length === 0) range = table.readDashRange(number, plural);
        if (!range) {
          const units = this.#sectionUnits(named.length > 0 ? named : table.enclosing(number));
          yield single(
            units.length > 0
              ? this.#select(units, path, formatSection(title, number))
              : this.#noSuchSection(title, number, table, plural),
          );
          continue;
        }
      }

      const members = table.between(range);
      if (members.length === 0) {
        yield single(this.#noSuchRange(title, range, table));
        continue;
      }
      for (const [index, unitId] of members.entries()) {
        const unit = this.#sectionUnit(unitId);
        if (!unit) continue;
        const read = sectionNumbers(unit.unit.identifier ?? '');
        yield {
          result: this.#result(
            read ? formatSection(title, read) : unit.unit.key,
            { outcome: 'found', units: [unit], guidance: [] },
            setAside,
            isLast && index === members.length - 1,
          ),
          remainder: () =>
            index === 0
              ? listFrom(position)
              : [
                  ...close(
                    this.#rangeFrom(title, range, members.slice(index), table),
                    setAside,
                    isLast,
                  ),
                  ...listFrom(position + 1),
                ],
        };
      }
    }
  }

  #noSuchRange(title: string, { from, to }: SectionRange, table: SectionTable): Resolution {
    const [missing] = this.#noSuchSection(title, from, table, true).guidance;
    return this.#notFound(
      (missing ?? '').replace(`\u{a7} ${from} `, () => `\u{a7}\u{a7} ${from} to ${to} `),
    );
  }

  /**
   * Citations that give exactly these last members of a range: one range that starts at the first
   * of them. Where a repeated number or a list out of order would make that range reach back, the
   * first member goes by its key instead.
   */
  #rangeFrom(
    title: string,
    { from, to }: SectionRange,
    members: readonly number[],
    table: SectionTable,
  ): string[] {
    const keys: string[] = [];
    for (const [index, member] of members.entries()) {
      const unit = this.#lookup.unitById(member);
      if (!unit) continue;
      const numbers = sectionNumbers(unit.identifier ?? '')?.numbers ?? [];
      const start = numbers.find((number) => sortKey(number) >= sortKey(from));
      if (start !== undefined) {
        const rest = table.between({ from: start, to });
        const same =
          rest.length === members.length - index &&
          rest.every((id, i) => id === members[index + i]);
        if (same) return [...keys, formatSection(title, { numbers: [start, to], range: true })];
      }
      keys.push(unit.key);
    }
    return keys;
  }

  /* ------------------------------ Everything else ------------------------------ */

  #title(title: string): Resolution {
    const unit = this.#titleUnit(title);
    return unit ? this.#units([{ unit, matchedBy: 'number' }], title) : this.#noSuchTitle(title);
  }

  #chapter(title: string, chapter: string): Resolution {
    const root = this.#titleUnit(title);
    if (!root) return this.#noSuchTitle(title);
    const segment = `/ch${chapter.toLowerCase()}`;
    const units = this.#unitsOfKind(root, 'chapter')
      .filter(({ identifier }) => identifier?.toLowerCase().endsWith(segment))
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
    if (units.length === 0) return this.#notFound(guidance.noSuchUnit(root.key));
    return this.#units(units, `${title} U.S.C. ch. ${chapter}`);
  }

  #appendix({
    item,
    path,
    section,
    title,
  }: Extract<ParsedCitation, { readonly kind: 'appendix' }>): Resolution {
    const root = this.#titleUnit(title);
    if (!root) return this.#noSuchAppendix(title, section ?? item?.toString());
    if (item === undefined && section === undefined) {
      return this.#units([{ unit: root, matchedBy: 'number' }], formatCode(title));
    }
    if (title === '5a') return this.#notFound(guidance.title5Appendix);
    if (title === '50a') {
      return this.#notFound(guidance.title50Appendix(section ?? String(item)));
    }
    const nowhere = this.#notFound(guidance.appendixItem(root.key));
    if (title !== '18a') return nowhere;
    // The Code prints no item numbers. The acts stand in the order of the numbers they are cited by.
    const acts = this.#lookup.children(root.id).filter(({ kind }) => kind !== 'courtRules');
    const act = item === undefined ? undefined : acts[item - 1];
    if (item !== undefined && !act) return nowhere;
    if (section === undefined) {
      return act ? this.#units([{ unit: act, matchedBy: 'number' }], act.key) : nowhere;
    }
    const units = (act ? [act] : acts).flatMap(({ id }) => this.#actSections(id, section));
    if (units.length > 0) {
      const name = `${formatCode(title)}${item === undefined ? '' : ` ${item}`} \u{a7} ${section}`;
      return this.#select(units, path, name);
    }
    return act ? this.#notFound(guidance.noSuchUnit(act.key)) : nowhere;
  }

  #appendixAct({
    law,
    path,
    section,
    title,
  }: Extract<ParsedCitation, { readonly kind: 'appendix_act' }>): Resolution {
    const root = this.#titleUnit(title);
    if (!root) return this.#noSuchAppendix(title);
    const [act] = this.#lookup.unitsByIdentifier(`${root.key}/pl/${law.replace('-', '/')}`);
    if (!act) return this.#notFound(guidance.noSuchUnit(root.key));
    if (section === undefined) return this.#units([{ unit: act, matchedBy: 'number' }], act.key);
    const units = this.#actSections(act.id, section);
    if (units.length === 0) return this.#notFound(guidance.noSuchUnit(act.key));
    return this.#select(units, path, units[0]?.unit.citation ?? act.key);
  }

  /** Sections of an appendix act with this number. A placeholder there has only its printed number. */
  #actSections(actId: number, section: string): ResolvedUnit[] {
    const key = sortKey(section);
    return this.#lookup.children(actId).flatMap((unit): ResolvedUnit[] => {
      const [from = '', to] = (unit.num ?? '').split(' to ');
      if (to !== undefined) {
        const encloses =
          isSectionNumber(from) &&
          isSectionNumber(to) &&
          sortKey(from) <= key &&
          key <= sortKey(to);
        return encloses ? [{ unit, matchedBy: 'range_placeholder' }] : [];
      }
      const numbers = from.split(', ');
      if (!numbers.some((number) => isSectionNumber(number) && sortKey(number) === key)) return [];
      return [{ unit, matchedBy: numbers.length > 1 ? 'listed_placeholder' : 'number' }];
    });
  }

  #plan(number: number, year: string): Resolution {
    // OLRC's identifiers number the plans of 1939 and 1940 from I to V, and later ones from 1.
    const units = [String(number), toRoman(number)]
      .filter((form) => form !== undefined)
      .flatMap((form) => this.#lookup.unitsByIdentifier(`/us/usc/t5a/reorgPlan/${year}/${form}`))
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
    if (units.length === 0) return this.#notFound(guidance.noSuchUnit('/us/usc/t5a'));
    return this.#units(units, `Reorganization Plan No. ${number} of ${year}`);
  }

  #rule({ path, rule, set }: Extract<ParsedCitation, { readonly kind: 'rule' }>): Resolution {
    const root = this.#titleUnit(RULE_TITLES[set]);
    const number = rule.toLowerCase();
    const units = (root ? this.#unitsOfKind(root, 'courtRule') : [])
      .filter((unit) => ruleNumberOf(unit.identifier)?.toLowerCase() === number)
      .filter((unit) => this.#ruleSet(unit) === set)
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
    if (units.length === 0) return this.#notFound(guidance.noSuchUnit(root?.key));
    return this.#select(units, path, formatRule(set, rule));
  }

  #ruleSet(unit: CitationUnit): RuleSet | undefined {
    const parent = this.#parent(unit);
    return ruleSetOf({
      ancestors: parent ? [parent] : [],
      title: unit.title,
      ...(unit.identifier !== undefined && { identifier: unit.identifier }),
    });
  }

  /** Resolves a key, an OLRC identifier, or either one with a subdivision path after it. */
  #key(key: string): Resolution {
    const exact = this.#unitsAt(key);
    if (exact.length > 0) return this.#units(exact, key);

    const section = /^\/us\/usc\/t(\d{1,3}a?)\/s([^/~]{1,80})(?:\/(.*))?$/is.exec(key);
    if (section && isSectionNumber(section[2] ?? '')) {
      const [, title = '', number = '', path = ''] = section;
      if (!this.#titleUnit(title)) return this.#noSuchTitle(title);
      const table = this.#table(title);
      const named = table.named(number);
      const units = this.#sectionUnits(named.length > 0 ? named : table.enclosing(number)).map(
        (found): ResolvedUnit =>
          found.matchedBy === 'number' ? { ...found, matchedBy: 'key' } : found,
      );
      if (units.length === 0) return this.#noSuchSection(title, number, table, false);
      return this.#keyPath(units, path, formatSection(title, number));
    }

    let end = key.length;
    for (let level = 0; level < MAX_KEY_LEVELS; level++) {
      end = key.lastIndexOf('/', end - 1);
      if (end <= 0) break;
      const units = this.#unitsAt(key.slice(0, end));
      const [first] = units;
      if (!first) continue;
      const holdsText =
        PROVISION_KINDS.has(first.unit.kind) || this.#lookup.text(first.unit.id) !== '';
      if (!holdsText) return this.#notFound(guidance.noSuchUnit(first.unit.key));
      return this.#keyPath(units, key.slice(end + 1), first.unit.citation ?? first.unit.key);
    }
    return this.#notFound(guidance.noSuchUnit(undefined));
  }

  #unitsAt(address: string): ResolvedUnit[] {
    const unit = this.#lookup.unitByKey(address);
    const units = unit ? [unit] : this.#lookup.unitsByIdentifier(address);
    return units.map((found) => ({ unit: found, matchedBy: 'key' }));
  }

  #keyPath(units: readonly ResolvedUnit[], path: string, citation: string): Resolution {
    if (path === '') return this.#units(units, citation);
    const labels = path.split('/').map((segment) => segment.replace(/~\d{1,3}$/, ''));
    // `~n` that picks nothing is a key from another release point. It must not lead elsewhere.
    const selectable = units.filter(({ unit }) =>
      matchKeyPath(this.#lookup.outline(unit.id), path),
    );
    if (selectable.length === 0) {
      const parent = units[0] && this.#parent(units[0].unit);
      return this.#notFound(guidance.noSuchUnit(parent?.key));
    }
    return this.#path(
      selectable,
      labels,
      citation,
      (outline) => matchKeyPath(outline, path) as PathMatch,
    );
  }
}

/** `(c)(3)`, or the citation of a whole unit. */
function nameOf({ subdivision, unit }: ResolvedUnit): string {
  return subdivision?.label ?? unit.citation ?? unit.key;
}

/**
 * `42 U.S.C. §§ 1981, 1983 to 1985, 1988(b)`. A list written without the plural mark keeps the
 * single one, because `§ 1981-82` is a number and `§§ 1981-82` can be a range.
 */
function formatItems(title: string, items: readonly SectionItem[], plural: boolean): string {
  const [first] = items;
  const isOne =
    items.length === 1 && first?.kind === 'section' && !first.number.includes('\u{2013}');
  const list = items
    .map((item) =>
      item.kind === 'section'
        ? item.number + formatPath(item.path)
        : formatSectionNumbers({ numbers: [item.from, item.to], range: true }),
    )
    .join(', ');
  return `${formatCode(title)} ${plural && !isOne ? '\u{a7}\u{a7}' : '\u{a7}'} ${list}`;
}

/**
 * Citations that stand for the rest of one, with what was set aside from it. The edition goes with
 * each of them. A closing `note` or `et seq.` is about the last provision of the whole citation.
 */
function close(
  citations: readonly string[],
  { edition, etSeq, note }: ParsedCitation['setAside'],
  endsCitation: boolean,
): string[] {
  return citations.map((citation, position) => {
    const isLast = endsCitation && position === citations.length - 1;
    const closing = [edition, isLast && note && 'note', isLast && etSeq && 'et seq.'];
    return [citation, ...closing].filter(Boolean).join(' ');
  });
}

/** Answers to a batch of citations, and the citations left for another call. */
export interface ResolvedBatch {
  /** Citations that were not reached. The unread part of a range is one range. */
  readonly deferred: readonly string[];
  /** In input order. */
  readonly results: readonly ResolvedCitation[];
}

/**
 * Answers citations in order until `maxUnits` provisions are taken. An ambiguous citation is never
 * split: when it does not fit it is left whole for the next call, unless it comes first, in which
 * case it is answered whole so that every call makes progress.
 */
export function resolveCitations(
  citations: readonly string[],
  lookup: CitationLookup,
  maxUnits: number,
): ResolvedBatch {
  const resolver = new Resolver(lookup);
  const results: ResolvedCitation[] = [];
  let taken = 0;
  for (const [position, citation] of citations.entries()) {
    for (const { result, remainder } of resolver.answer(parseCitation(citation))) {
      const isFull = taken >= maxUnits || (taken > 0 && taken + result.units.length > maxUnits);
      if (isFull) {
        return { results, deferred: [...remainder(), ...citations.slice(position + 1)] };
      }
      results.push(result);
      taken += result.units.length;
    }
  }
  return { results, deferred: [] };
}
