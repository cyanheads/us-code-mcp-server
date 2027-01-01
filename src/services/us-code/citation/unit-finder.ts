/**
 * @fileoverview Finds the units that the parts of a citation name: titles, chapters, appendices,
 * plans, rules, articles, sections by number, and keys.
 * @module services/us-code/citation/unit-finder
 */

import { PROVISION_KINDS } from '../uslm/uslm-node.js';
import { toRoman } from './citation-grammar.js';
import type { CitationLookup, CitationUnit } from './citation-lookup.js';
import { type RuleSet, ruleNumberOf, ruleSetOf } from './court-rules.js';
import {
  type ChapterPart,
  formatChapter,
  formatCode,
  formatPath,
  formatRule,
  formatSection,
  formatSectionNumbers,
} from './format-citation.js';
import { guidance } from './guidance.js';
import { articleOf } from './military-code.js';
import type { ParsedCitation } from './parsed-citation.js';
import { countInPlanSection } from './plan-section.js';
import type { Resolution, ResolvedUnit } from './resolved-citation.js';
import { isSectionNumber, sectionNumbers, sortKey } from './section-number.js';
import { type SectionRecord, SectionTable, suggestRange } from './section-table.js';
import { answerPath, answerUnits, nameOf, select } from './select-provision.js';
import { matchKeyPath, type PathMatch } from './subdivision.js';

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

/** Acts that the title 5 appendix held, by the short names its revision notes use. */
const TITLE_5_ACTS = [
  { short: 'FACA', name: 'Federal Advisory Committee Act' },
  { short: 'IGA', name: 'Inspector General Act of 1978' },
  { short: 'EGA', name: 'Ethics in Government Act of 1978' },
] as const;

/** Start of the last segment of an identifier: `sch` in `/us/usc/t42/ch21/schVI`. */
const PART_SEGMENTS = {
  division: 'd',
  part: 'pt',
  subchapter: 'sch',
  subpart: 'spt',
} satisfies Record<ChapterPart['kind'], string>;

const HABEAS_RULE = /^Rule (\d{1,2})\. /gm;

/** A key nests at most eight levels of subdivision, and never needs more tries than this. */
const MAX_KEY_LEVELS = 12;

const tables = new WeakMap<readonly SectionRecord[], SectionTable>();

/** An answer without a provision, and what to do next. */
export function notFound(...lines: string[]): Resolution {
  return { outcome: 'not_found', units: [], guidance: lines };
}

/** Finds units in one index. */
export class UnitFinder {
  /** Sections of the Uniform Code of Military Justice in order, once an article was asked for. */
  #militarySections: readonly CitationUnit[] | undefined;
  readonly #lookup: CitationLookup;
  /** By the id of the title and the kind, once they were asked for. */
  readonly #unitsByKind = new Map<string, readonly CitationUnit[]>();

  constructor(lookup: CitationLookup) {
    this.#lookup = lookup;
  }

  parent({ parent }: CitationUnit): CitationUnit | undefined {
    return parent === undefined ? undefined : this.#lookup.unitById(parent);
  }

  titleUnit(title: string): CitationUnit | undefined {
    return this.#lookup.unitByKey(`/us/usc/t${title}`);
  }

  /** Units of one kind in a title, found by walking down to them. */
  #unitsOfKind(root: CitationUnit, kind: string): readonly CitationUnit[] {
    const address = `${root.id} ${kind}`;
    const known = this.#unitsByKind.get(address);
    if (known) return known;
    const found: CitationUnit[] = [];
    const open = [root];
    for (let unit = open.pop(); unit; unit = open.pop()) {
      if (unit.kind === kind && unit !== root) found.push(unit);
      else if (!PROVISION_KINDS.has(unit.kind) && (unit === root || unit.kind !== 'chapter')) {
        open.push(...this.#lookup.children(unit.id));
      }
    }
    found.sort((a, b) => a.id - b.id);
    this.#unitsByKind.set(address, found);
    return found;
  }

  /* ---------------------------------- Misses ----------------------------------- */

  noSuchTitle(title: string): Resolution {
    return notFound(title === '53' ? guidance.reservedTitle : guidance.noSuchTitle);
  }

  /** Answer for an appendix the Code does not have. `appendix` is `46a`. */
  noSuchAppendix(appendix: string, section?: string): Resolution {
    const title = appendix.slice(0, -1);
    if (!this.titleUnit(title)) return this.noSuchTitle(title);
    const notes =
      section === undefined ? [] : this.#lookup.revisionSections(`${title} App.`, section);
    return notFound(guidance.noSuchAppendix(title, section, notes));
  }

  /* --------------------------------- Sections ---------------------------------- */

  table(title: string): SectionTable {
    const records = this.#lookup.sectionRecords(title);
    let table = tables.get(records);
    if (!table) {
      table = new SectionTable(records);
      tables.set(records, table);
    }
    return table;
  }

  sectionUnit(unitId: number): ResolvedUnit | undefined {
    const unit = this.#lookup.unitById(unitId);
    if (!unit) return;
    const read = sectionNumbers(unit.identifier ?? '');
    if (read?.range) return { unit, matchedBy: 'range_placeholder' };
    return { unit, matchedBy: (read?.numbers.length ?? 1) > 1 ? 'listed_placeholder' : 'number' };
  }

  sectionUnits(unitIds: readonly number[]): ResolvedUnit[] {
    return unitIds.flatMap((unitId) => this.sectionUnit(unitId) ?? []);
  }

  /** The units that name a number, or else the range placeholders around it. */
  sectionsNumbered(table: SectionTable, number: string): ResolvedUnit[] {
    const named = table.named(number);
    return this.sectionUnits(named.length > 0 ? named : table.enclosing(number));
  }

  noSuchSection(title: string, number: string, table: SectionTable, plural: boolean): Resolution {
    const nearest = table.nearest(number, (unitId) => {
      const unit = this.#lookup.unitById(unitId);
      const read = sectionNumbers(unit?.identifier ?? '');
      return read ? formatSectionNumbers(read) : (unit?.num ?? '');
    });
    const references = this.#lookup.references.countByNumber(title, number);
    const notes = this.#lookup.revisionSections(title, number);
    const lines = [guidance.noSuchSection(title, number, nearest, references)];
    if (notes.length > 0) lines.push(guidance.oldNumber(title, number, notes));
    const renumbered = this.#lookup.renumberedSections(title, number);
    if (renumbered.length > 0) lines.push(guidance.renumbered(number, renumbered));
    const range = plural ? undefined : suggestRange(number);
    if (range) lines.push(guidance.maybeRange(title, range.from, range.to));
    return notFound(...lines);
  }

  /* ------------------------------ Everything else ------------------------------ */

  title(title: string): Resolution {
    const unit = this.titleUnit(title);
    return unit
      ? answerUnits(this.#lookup, [{ unit, matchedBy: 'number' }], title)
      : this.noSuchTitle(title);
  }

  chapter({
    below = [],
    chapter,
    title,
  }: Extract<ParsedCitation, { readonly kind: 'chapter' }>): Resolution {
    const root = this.titleUnit(title);
    if (!root) return this.noSuchTitle(title);
    const segment = `/ch${chapter.toLowerCase()}`;
    let units = this.#unitsOfKind(root, 'chapter').filter(({ identifier }) =>
      identifier?.toLowerCase().endsWith(segment),
    );
    let holder = root;
    for (const part of below) {
      if (units.length === 1 && units[0]) holder = units[0];
      units = units.flatMap((unit) => this.#partsOf(unit, part));
    }
    if (units.length === 0) return notFound(guidance.noSuchUnit(holder.key));
    return answerUnits(
      this.#lookup,
      units.map((unit) => ({ unit, matchedBy: 'number' })),
      formatChapter(title, chapter, below),
    );
  }

  /** Units of a kind and number inside another, the nearest ones when a level was left out. */
  #partsOf(unit: CitationUnit, { kind, number }: ChapterPart): CitationUnit[] {
    const segment = `/${PART_SEGMENTS[kind]}${number}`.toLowerCase();
    let level = [unit];
    while (level.length > 0) {
      const inside = level.flatMap(({ id }) => this.#lookup.children(id));
      const found = inside.filter(
        (each) => each.kind === kind && each.identifier?.toLowerCase().endsWith(segment),
      );
      if (found.length > 0) return found;
      level = inside.filter((each) => !PROVISION_KINDS.has(each.kind));
    }
    return [];
  }

  appendix({
    item,
    path,
    section,
    title,
  }: Extract<ParsedCitation, { readonly kind: 'appendix' }>): Resolution {
    const root = this.titleUnit(title);
    if (!root) return this.noSuchAppendix(title, section ?? item?.toString());
    if (item === undefined && section === undefined) {
      return answerUnits(this.#lookup, [{ unit: root, matchedBy: 'number' }], formatCode(title));
    }
    if (title === '5a') {
      const acts = TITLE_5_ACTS.flatMap((act) => {
        if (section === undefined) return [];
        const notes = this.#lookup.revisionSections(act.short, section);
        return notes.length ? [{ ...act, notes }] : [];
      });
      return notFound(guidance.title5Appendix(section, acts));
    }
    if (title === '50a') {
      const number = section ?? String(item);
      return notFound(
        guidance.title50Appendix(number, this.#lookup.revisionSections('50 App.', number)),
      );
    }
    const nowhere = notFound(guidance.appendixItem(root.key));
    if (title !== '18a') return nowhere;
    // The Code prints no item numbers. The acts stand in the order in which they are numbered.
    const acts = this.#lookup.children(root.id).filter(({ kind }) => kind !== 'courtRules');
    const act = item === undefined ? undefined : acts[item - 1];
    if (item !== undefined && !act) return nowhere;
    if (section === undefined) {
      return act
        ? answerUnits(this.#lookup, [{ unit: act, matchedBy: 'number' }], act.key)
        : nowhere;
    }
    const units = (act ? [act] : acts).flatMap(({ id }) => this.#actSections(id, section));
    if (units.length > 0) {
      const name = `${formatCode(title)}${item === undefined ? '' : ` ${item}`} \u{a7} ${section}`;
      return select(this.#lookup, units, path, name);
    }
    return act ? notFound(guidance.noSuchUnit(act.key)) : nowhere;
  }

  appendixAct({
    law,
    path,
    section,
    title,
  }: Extract<ParsedCitation, { readonly kind: 'appendix_act' }>): Resolution {
    const root = this.titleUnit(title);
    if (!root) return this.noSuchAppendix(title);
    const [act] = this.#lookup.unitsByIdentifier(`${root.key}/pl/${law.replaceAll('-', '/')}`);
    if (!act) return notFound(guidance.noSuchUnit(root.key));
    if (section === undefined)
      return answerUnits(this.#lookup, [{ unit: act, matchedBy: 'number' }], act.key);
    const units = this.#actSections(act.id, section);
    if (units.length === 0) return notFound(guidance.noSuchUnit(act.key));
    return select(this.#lookup, units, path, units[0]?.unit.citation ?? act.key);
  }

  /** Sections of an appendix act with this number. Its placeholders have only printed numbers. */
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

  plan({ number, section, year }: Extract<ParsedCitation, { readonly kind: 'plan' }>): Resolution {
    // OLRC's identifiers number the plans of 1939 and 1940 from I to V, and later ones from 1.
    const units = [String(number), toRoman(number)]
      .filter((form) => form !== undefined)
      .flatMap((form) => this.#lookup.unitsByIdentifier(`/us/usc/t5a/reorgPlan/${year}/${form}`))
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
    if (units.length === 0) return notFound(guidance.noSuchUnit('/us/usc/t5a'));
    const [found] = units;
    if (!section || !found) {
      return answerUnits(this.#lookup, units, `Reorganization Plan No. ${number} of ${year}`);
    }
    const { number: sectionNumber, path } = section;
    const text = this.#lookup.text(found.unit.id);
    const count = countInPlanSection(text, sectionNumber, path);
    const label = `\u{a7} ${sectionNumber}`;
    const line =
      count === undefined
        ? guidance.noLabels(nameOf(found), label)
        : guidance.enclosing(
            label + formatPath(path.slice(0, count)),
            nameOf(found),
            formatPath(path.slice(count)),
          );
    const outcome = count === undefined ? 'subdivision_not_found' : 'enclosing_provision';
    return { outcome, units, guidance: [line] };
  }

  /** The rules have no unit of their own. The note that prints the one asked for is looked up. */
  habeasRule({
    rule,
    section,
  }: Extract<ParsedCitation, { readonly kind: 'habeas_rule' }>): Resolution {
    const printed = this.table('28')
      .named(section)
      .flatMap((unitId) => this.#lookup.notes(unitId))
      .flatMap(({ id, number }) => {
        const text = this.#lookup.noteContent(id)?.text ?? '';
        return [...text.matchAll(HABEAS_RULE)].map((match) => ({ note: number, rule: match[1] }));
      });
    const note = printed.find((each) => each.rule === rule)?.note;
    const notes = printed.map((each) => each.note);
    return notFound(guidance.habeasRules(section, rule, note, notes));
  }

  rule({ path, rule, set }: Extract<ParsedCitation, { readonly kind: 'rule' }>): Resolution {
    const units = this.rules(set, rule);
    if (units.length === 0) {
      return notFound(guidance.noSuchUnit(this.ruleRoot(set)?.key));
    }
    return select(this.#lookup, units, path, formatRule(set, rule));
  }

  ruleRoot(set: RuleSet): CitationUnit | undefined {
    return this.titleUnit(RULE_TITLES[set]);
  }

  rules(set: RuleSet, rule: string): ResolvedUnit[] {
    const root = this.ruleRoot(set);
    const number = rule.toLowerCase();
    return (root ? this.#unitsOfKind(root, 'courtRule') : [])
      .filter((unit) => ruleNumberOf(unit.identifier)?.toLowerCase() === number)
      .filter((unit) => this.#ruleSet(unit) === set)
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
  }

  #sectionsOfMilitaryCode(): readonly CitationUnit[] {
    if (!this.#militarySections) {
      const title = this.titleUnit('10');
      const chapters = title ? this.#unitsOfKind(title, 'chapter') : [];
      const code = chapters.find(({ identifier }) => identifier?.endsWith('/ch47'));
      this.#militarySections = code ? this.#unitsOfKind(code, 'section') : [];
    }
    return this.#militarySections;
  }

  articles(article: string): ResolvedUnit[] {
    return this.#sectionsOfMilitaryCode()
      .filter(({ heading }) => articleOf(heading) === article.toLowerCase())
      .map((unit): ResolvedUnit => ({ unit, matchedBy: 'number' }));
  }

  /** Names the articles around one that no heading prints, and the sections between them. */
  noSuchArticle(article: string): Resolution {
    const key = sortKey(article);
    const sections = this.#sectionsOfMilitaryCode().map((unit) => ({
      article: articleOf(unit.heading),
      citation: unit.citation ?? unit.key,
    }));
    const isAfter = (each: { readonly article: string | undefined }) =>
      each.article !== undefined && sortKey(each.article) > key;
    const next = sections.findIndex(isAfter);
    const before = sections.slice(0, next < 0 ? undefined : next);
    const previous = before.findLastIndex((each) => each.article !== undefined);
    const nearest = [sections[previous], sections[next]].flatMap((each) =>
      each?.article === undefined ? [] : [{ article: each.article, citation: each.citation }],
    );
    // Behind the last article nothing stands between two of them.
    const between = next < 0 ? [] : before.slice(previous + 1).map(({ citation }) => citation);
    return notFound(guidance.noSuchArticle(article, nearest, between));
  }

  #ruleSet(unit: CitationUnit): RuleSet | undefined {
    const parent = this.parent(unit);
    return ruleSetOf({
      ancestors: parent ? [parent] : [],
      title: unit.title,
      ...(unit.identifier !== undefined && { identifier: unit.identifier }),
    });
  }

  /** Resolves a key, an OLRC identifier, or either one with a subdivision path after it. */
  key(key: string): Resolution {
    const exact = this.#unitsAt(key);
    if (exact.length > 0) return answerUnits(this.#lookup, exact, key);

    const section = /^\/us\/usc\/t(\d{1,3}a?)\/s([^/~]{1,80})(?:\/(.*))?$/is.exec(key);
    if (section && isSectionNumber(section[2] ?? '')) {
      const [, title = '', number = '', path = ''] = section;
      if (!this.titleUnit(title)) return this.noSuchTitle(title);
      const table = this.table(title);
      const units = this.sectionsNumbered(table, number).map(
        (found): ResolvedUnit =>
          found.matchedBy === 'number' ? { ...found, matchedBy: 'key' } : found,
      );
      if (units.length === 0) return this.noSuchSection(title, number, table, false);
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
      if (!holdsText) return notFound(guidance.noSuchUnit(first.unit.key));
      return this.#keyPath(units, key.slice(end + 1), first.unit.citation ?? first.unit.key);
    }
    return notFound(guidance.noSuchUnit(undefined));
  }

  #unitsAt(address: string): ResolvedUnit[] {
    const unit = this.#lookup.unitByKey(address);
    const units = unit ? [unit] : this.#lookup.unitsByIdentifier(address);
    return units.map((found) => ({ unit: found, matchedBy: 'key' }));
  }

  #keyPath(units: readonly ResolvedUnit[], path: string, citation: string): Resolution {
    if (path === '') return answerUnits(this.#lookup, units, citation);
    const labels = path.split('/').map((segment) => segment.replace(/~\d{1,3}$/, ''));
    // `~n` that picks nothing is a key from another release point. It must not lead elsewhere.
    const selectable = units.filter(({ unit }) =>
      matchKeyPath(this.#lookup.outline(unit.id), path),
    );
    if (selectable.length === 0) {
      const parent = units[0] && this.parent(units[0].unit);
      return notFound(guidance.noSuchUnit(parent?.key));
    }
    return answerPath(
      this.#lookup,
      selectable,
      labels,
      citation,
      (outline) => matchKeyPath(outline, path) as PathMatch,
    );
  }
}
