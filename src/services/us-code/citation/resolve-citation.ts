/**
 * @fileoverview Finds the provisions a parsed citation names, and says what to do when it names
 * none, or more than one.
 * @module services/us-code/citation/resolve-citation
 */

import { CODE_CITATION } from './citation-grammar.js';
import type { CitationLookup, CitationUnit } from './citation-lookup.js';
import { findCommitteeNote, printedCommitteeNotes } from './committee-note.js';
import {
  formatArticle,
  formatCode,
  formatPath,
  formatRule,
  formatSection,
  formatSectionNumbers,
} from './format-citation.js';
import { guidance } from './guidance.js';
import type { HeadedCitation } from './headed-citation.js';
import { headingTest, wordingsOf } from './match-heading.js';
import { withoutArticle } from './military-code.js';
import { type Spelling, spellingOf } from './normalize-citation.js';
import { parseCitation, parseHeaded } from './parse-citation.js';
import { citesSectionOfAct, parseNamedLaw } from './parse-named-law.js';
import type { CommitteeNote, ParsedCitation } from './parsed-citation.js';
import type { Resolution, ResolvedCitation, ResolvedUnit } from './resolved-citation.js';
import {
  isSectionNumber,
  listNames,
  SECTION_NUMBER_SOURCE,
  type SectionNumbers,
  sectionNumbers,
  sortKey,
} from './section-number.js';
import type { SectionRange, SectionTable } from './section-table.js';
import { answerUnits, select } from './select-provision.js';
import { listSetAside, NOTHING_SET_ASIDE, splitSignal } from './set-aside.js';
import {
  type Numbering,
  pathsOf,
  restOfRange,
  type SettledItem,
  settleList,
} from './settle-list.js';
import { notFound, UnitFinder } from './unit-finder.js';

/** One answer in a sequence, and the citations that would give it and everything after it. */
interface Answer {
  remainder(): readonly string[];
  readonly result: ResolvedCitation;
}

/** Rules of a set, or articles, with the answer for a number that none of them has. */
interface Numbered extends Numbering {
  missing(number: string): Resolution;
}

/** Citations for the items of a list from a position on. `instead` stands for the item there. */
type ListFrom = (position: number, instead?: readonly SettledItem[]) => readonly string[];

/** A citation once the words behind it were compared with headings. */
interface SettledCitation {
  readonly citation: ParsedCitation;
  /** Set when the heading picks one of the units that the citation names. */
  readonly resolution?: Resolution;
}

/** Where an item stands in its list, and what its answers need of the rest. */
interface ListPlace {
  readonly isLast: boolean;
  readonly listFrom: ListFrom;
  /** The whole citation. */
  readonly parsed: ParsedCitation;
  readonly position: number;
  /** The item as a citation of its own. */
  readonly written: string;
}

/** `A prior section 332`, `Prior sections 8038 to 8040`, `Another section 2247`. */
const PRIOR_SECTIONS = new RegExp(
  `(?:prior|another|other) sections? (${SECTION_NUMBER_SOURCE}(?:(?:, and |, or |, | and | or | to )${SECTION_NUMBER_SOURCE})*)`,
  'giu',
);

/** Words that cite another provision, and not only name a law. */
const CITES = new RegExp(
  String.raw`${CODE_CITATION.source}|(?<![a-z])(?:rule|section) \d|\u{a7} ?\d`,
  'iu',
);

/** Resolves citations against one index. */
class Resolver {
  readonly #finder: UnitFinder;
  readonly #lookup: CitationLookup;
  /** Of the citation spoken of last. Every answer to a list quotes the same words of it. */
  #spelling: { readonly input: string; readonly spelling: Spelling } | undefined;

  constructor(lookup: CitationLookup) {
    this.#finder = new UnitFinder(lookup);
    this.#lookup = lookup;
  }

  /** Answers a citation: once, or once per provision for a list, a range, or several citations. */
  *answer(given: ParsedCitation): Generator<Answer> {
    const { citation: parsed, resolution } = this.settle(given);
    if (resolution) {
      yield this.#whole(parsed, resolution);
      return;
    }
    switch (parsed.kind) {
      case 'several':
        for (const [position, part] of parsed.parts.entries()) {
          for (const { remainder, result } of this.answer(part)) {
            const later = () => parsed.parts.slice(position + 1).map(({ input }) => input);
            yield { result, remainder: () => [...remainder(), ...later()] };
          }
        }
        return;
      case 'sections':
        yield* this.#sections(parsed);
        return;
      case 'rules':
        yield* this.#numbered(parsed, {
          cite: (list) => formatRule(parsed.set, list),
          missing: () => notFound(guidance.noSuchUnit(this.#finder.ruleRoot(parsed.set)?.key)),
          unitsOf: (number) => this.#finder.rules(parsed.set, number),
        });
        return;
      case 'articles':
        yield* this.#numbered(parsed, {
          cite: formatArticle,
          missing: (number) => this.#finder.noSuchArticle(number),
          unitsOf: (number) => this.#finder.articles(number),
        });
        return;
      default:
        yield this.#whole(parsed, this.#single(parsed));
    }
  }

  /** Words of a citation as they were written, to quote them. */
  #written(input: string, words: string): string {
    if (this.#spelling?.input !== input) this.#spelling = { input, spelling: spellingOf(input) };
    return this.#spelling.spelling.last(words);
  }

  /** The one answer to all of a citation. */
  #whole({ input, setAside }: ParsedCitation, resolution: Resolution): Answer {
    const result = this.#result(input, resolution, { input, setAside }, true);
    return { result, remainder: () => [input] };
  }

  #single(
    parsed: Exclude<
      ParsedCitation,
      { readonly kind: 'articles' | 'rules' | 'sections' | 'several' }
    >,
  ): Resolution {
    switch (parsed.kind) {
      case 'unparsed':
        return { outcome: 'unparsed', units: [], guidance: [this.#unparsed(parsed)] };
      case 'url': {
        const unit = this.#lookup.unitByUrlPath(parsed.path);
        if (unit) return answerUnits(this.#lookup, [{ unit, matchedBy: 'key' }], parsed.path);
        return this.#finder.key(parsed.path.replaceAll('-', '\u{2013}').replace(/\/$/, ''));
      }
      case 'key':
        return this.#finder.key(parsed.key);
      case 'title':
        return this.#finder.title(parsed.title);
      case 'chapter':
        return this.#finder.chapter(parsed);
      case 'appendix':
        return this.#finder.appendix(parsed);
      case 'appendix_act':
        return this.#finder.appendixAct(parsed);
      case 'plan':
        return this.#finder.plan(parsed);
      case 'habeas_rule':
        return this.#finder.habeasRule(parsed);
      case 'rule':
        return this.#finder.rule(parsed);
      default:
        return parsed satisfies never;
    }
  }

  #unparsed(parsed: Extract<ParsedCitation, { readonly kind: 'unparsed' }>): string {
    if (parsed.reason !== 'law') {
      const named = this.#namedLaw(parsed.input);
      if (named !== undefined) return named;
    }
    switch (parsed.reason) {
      case 'leftover':
        return guidance.leftover(this.#written(parsed.input, parsed.tail), parsed.citation);
      case 'lead':
        return guidance.lead(this.#written(parsed.input, parsed.lead), parsed.citation);
      case 'no_title':
        return guidance.noTitleNumber(parsed.number);
      case 'no_rule_set':
        return guidance.noRuleSet(parsed.rule);
      case 'regulation':
        return guidance.regulation;
      case 'law': {
        const trimmed = parsed.input.trim();
        const target = splitSignal(trimmed)?.body ?? trimmed;
        return parsed.wholeLaw === undefined
          ? guidance.sectionOfAct(target)
          : guidance.wholeLaw(parsed.wholeLaw);
      }
      case 'unknown_form':
        return guidance.unknownForm;
      case 'other_heading': {
        const { citation, headings, input, words } = parsed;
        const written = this.#written(input, words);
        return guidance.otherHeading(written, citation, headings, CITES.test(words));
      }
      default:
        return parsed satisfies never;
    }
  }

  /** What to do with a citation that gives a law by its name, when `uscode_find_references` knows it. */
  #namedLaw(input: string): string | undefined {
    const trimmed = input.trim();
    const body = splitSignal(trimmed)?.body ?? trimmed;
    const named = parseNamedLaw(body);
    if (!named) return;
    if (citesSectionOfAct(named, this.#lookup.names)) return guidance.sectionOfAct(body);
    return named.kind === 'with_law' ? guidance.wholeLaw(named.law.citation) : undefined;
  }

  /** Adds what was set aside to an answer. A closing `note` or `et seq.` is about the last one. */
  #result(
    input: string,
    { guidance: own, outcome, units }: Resolution,
    { input: whole, setAside }: Pick<ParsedCitation, 'input' | 'setAside'>,
    last: boolean,
    hasEtSeq = last && setAside.etSeq,
  ): ResolvedCitation {
    const { committeeNote, edition, note } = setAside;
    const all = [...own];
    const [first] = units;
    if (last && first && note) {
      const isThere = units.some(({ unit }) => this.#lookup.notes(unit.id).length > 0);
      all.push(isThere ? guidance.note : guidance.noNotes(first.unit.citation ?? first.unit.key));
    }
    if (last && first && committeeNote) all.push(this.#committeeNote(first.unit, committeeNote));
    if (first && hasEtSeq) {
      const parent = this.#finder.parent(first.unit);
      if (parent) all.push(guidance.etSeq(parent.key));
    }
    // Notes and `et seq.` have been spoken of above.
    const parts = listSetAside(withoutNotes(setAside));
    if (parts.length > 0) {
      all.push(guidance.setAside(parts.map((part) => this.#written(whole, part))));
    }
    if (edition !== undefined) all.push(...this.#priorProvisions(units));
    return { input, outcome, units, ...(all.length > 0 && { guidance: all.join(' ') }) };
  }

  /** Which notes of a rule carry what a citation says of the committee's. */
  #committeeNote({ citation, id, key }: CitationUnit, asked: CommitteeNote): string {
    const printed = printedCommitteeNotes(this.#lookup.notes(id));
    const note = findCommitteeNote(printed, asked);
    if (note) return guidance.committeeNote(note);
    const { isProposed, year } = asked;
    const which = isProposed ? 'on proposed rules' : year && `of ${year}`;
    return guidance.committeeNotes(citation ?? key, which, printed);
  }

  /** For an edition: what a note says about the time before a unit had its number. */
  #priorProvisions(units: readonly ResolvedUnit[]): string[] {
    const isReused = units.flatMap(({ unit }) => {
      const note = this.#lookup.notes(unit.id).find(({ topic }) => topic === 'priorProvisions');
      if (!note) return [];
      const text = this.#lookup.noteContent(note.id)?.text ?? '';
      const own = sectionNumbers(unit.identifier ?? '')?.numbers ?? [];
      const lists = [...text.matchAll(PRIOR_SECTIONS)].map(([, list = '']) => list);
      return [own.some((number) => lists.some((list) => listNames(list, number)))];
    });
    return isReused.length > 0 ? [guidance.priorProvisions(isReused.includes(true))] : [];
  }

  /* --------------------------------- Headings ---------------------------------- */

  /**
   * Reads the words behind a citation that is refused for them. When they are the heading of what it
   * names, they say nothing more and the citation stands. That goes before several citations in one
   * text, because a heading can cite a provision itself. Anything else comes back as it is, or as
   * refused for its heading.
   */
  settle(parsed: ParsedCitation): SettledCitation {
    if (parsed.kind !== 'unparsed' && parsed.kind !== 'several') return { citation: parsed };
    const { input } = parsed;
    const readings = parseHeaded(input);
    for (const reading of readings) {
      const settled = this.#matchHeading(reading);
      if (settled) return { ...settled, citation: { ...settled.citation, input } };
    }
    // The first is the likeliest one.
    const [reading] = readings;
    if (parsed.kind === 'several' || !reading?.isAnnounced) return { citation: parsed };
    return { citation: this.#otherHeading(reading, input) ?? parsed };
  }

  /** The citation without its heading. Undefined when the words are none. */
  #matchHeading(reading: HeadedCitation): SettledCitation | undefined {
    const { citation, isCut } = reading;
    const { outcome, units = [] } = this.#headed(citation) ?? {};
    if (units.length === 0) return;
    for (const { setAside, words } of wordingsOf(reading)) {
      const isHeading = headingTest(words, isCut);
      const named = units.filter((each) => headingsOf(each).some(isHeading));
      const [first] = named;
      if (!first) continue;
      const settled = { ...citation, setAside };
      const isPlaceholder = this.#severalNumbers(citation) !== undefined;
      const items = citation.kind === 'sections' ? citation.items : [];
      if (!isPlaceholder && (named.length === units.length || items.length > 1)) {
        return { citation: settled };
      }
      const name = first.unit.citation ?? first.unit.key;
      const path = items[0]?.kind === 'section' ? items[0].path : [];
      const resolution =
        outcome === 'found' || outcome === 'ambiguous'
          ? answerUnits(this.#lookup, named, name)
          : select(
              this.#lookup,
              named.map(({ matchedBy, unit }) => ({ matchedBy, unit })),
              path,
              name,
            );
      return { citation: settled, resolution };
    }
    return;
  }

  /** What to say of words that are announced as a heading and are another one. */
  #otherHeading({ citation, words }: HeadedCitation, input: string): ParsedCitation | undefined {
    const headed = this.#headed(citation);
    if (!headed || headed.outcome === 'unparsed') return;
    // Without a unit there is nothing to compare, and the number is what is wrong.
    if (headed.units.length === 0) return { ...citation, input };
    // Behind `note` they can be the heading of the note.
    if (citation.setAside.note || citation.setAside.committeeNote) return;
    const headings = headed.units.flatMap(({ subdivision, unit }) => [
      ...(subdivision?.heading === undefined ? [] : [subdivision.heading]),
      unit.heading,
    ]);
    return {
      kind: 'unparsed',
      reason: 'other_heading',
      citation: citation.input,
      headings: [...new Set(headings)],
      input,
      setAside: NOTHING_SET_ASIDE,
      words,
    };
  }

  /**
   * What a heading behind a citation can belong to: the units with its one number, or the placeholder
   * that OLRC prints for exactly its numbers. Undefined when it names several units.
   */
  #headed(citation: ParsedCitation): Pick<ResolvedCitation, 'outcome' | 'units'> | undefined {
    const numbers = this.#severalNumbers(citation);
    if (citation.kind !== 'sections') {
      return numbers ? undefined : this.answer(citation).next().value?.result;
    }
    const table = this.#finder.table(citation.title);
    if (!numbers) {
      // Less than an answer, which looks for other sections that had the number.
      const [item] = citation.items;
      if (item?.kind !== 'section') return;
      const units = this.#finder.sectionsNumbered(table, item.number);
      if (units.length === 0) return { outcome: 'not_found', units };
      return select(this.#lookup, units, citation.items.length > 1 ? [] : item.path, '');
    }
    const [first] = numbers.numbers;
    if (first === undefined) return;
    const units = this.#finder.sectionUnits(
      numbers.range ? table.enclosing(first) : table.named(first),
    );
    const placeholder = units.find(({ unit }) => isFor(unit, numbers));
    return placeholder && { outcome: 'found', units: [placeholder] };
  }

  /** The numbers of a list or a range. Undefined for one number, whatever is cited of it. */
  #severalNumbers(citation: ParsedCitation): SectionNumbers | undefined {
    const { kind } = citation;
    if (kind !== 'sections' && kind !== 'rules' && kind !== 'articles') return;
    const { items } = citation;
    const [first] = items;
    if (first?.kind === 'range' && items.length === 1) {
      return { numbers: [first.from, first.to], range: true };
    }
    const numbers = items.flatMap((item) => {
      if (item.kind === 'range') return [item.from, item.to];
      return item.kind === 'section' ? [item.number] : [];
    });
    if (new Set(numbers.map((number) => number.toLowerCase())).size > 1) {
      const isPlain = items.every((item) => item.kind === 'section' && item.path.length === 0);
      return { numbers: isPlain ? numbers : [], range: false };
    }
    if (kind !== 'sections' || first?.kind !== 'section' || first.path.length > 0) return;
    const table = this.#finder.table(citation.title);
    if (table.named(first.number).length > 0) return;
    const range = table.readDashRange(first.number, citation.plural);
    return range && { numbers: [range.from, range.to], range: true };
  }

  /* --------------------------------- Sections ---------------------------------- */

  /**
   * Says where an earlier section with the number of a live one is now. A placeholder says itself
   * where its text went.
   */
  #reusedNumber(title: string, number: string, units: readonly ResolvedUnit[]): string[] {
    if (!units.some(({ unit }) => unit.status === 'current')) return [];
    const own = new Set(units.map(({ unit }) => unit.citation));
    const others = this.#lookup.renumberedSections(title, number).filter((now) => !own.has(now));
    return others.length > 0 ? [guidance.reusedNumber(number, others)] : [];
  }

  /** Answers a list of sections, one provision at a time. */
  *#sections(parsed: Extract<ParsedCitation, { readonly kind: 'sections' }>): Generator<Answer> {
    const { input, plural, setAside, title } = parsed;
    const exists = this.#finder.titleUnit(title) !== undefined;
    const table = this.#finder.table(title);
    const numbering: Numbering = {
      cite: (number) => formatSection(title, number),
      unitsOf: (number) => this.#finder.sectionsNumbered(table, number),
    };
    const settled = settleList(this.#lookup, parsed.items, numbering);
    if ('refusal' in settled) {
      yield this.#whole(parsed, { outcome: 'unparsed', units: [], guidance: [settled.refusal] });
      return;
    }
    const { items } = settled;
    const write = (some: readonly SettledItem[]) => [formatItems(title, some, plural)];
    const listFrom = this.#listFrom(parsed, items, write);

    for (const [position, item] of items.entries()) {
      const isLast = position === items.length - 1;
      const itemEtSeq = item.kind === 'section' && item.etSeq === true;
      const itemFf = item.kind === 'section' && item.ff === true;
      const hasEtSeq = itemEtSeq || (isLast && setAside.etSeq);
      const hasFf = itemFf || (isLast && setAside.ff === true);
      const written = items.length === 1 ? input : formatItems(title, [item], plural);
      const single = (resolution: Resolution): Answer => ({
        result: this.#result(written, resolution, parsed, isLast, hasEtSeq),
        remainder: () => listFrom(position),
      });

      if (!exists) {
        yield single(this.#finder.noSuchTitle(title));
        continue;
      }
      if (hasFf && this.#endsInLetters(item, table)) {
        const number = lastNumber(item);
        const lines = [guidance.followingOrNumber(formatCode(title), number)];
        yield single({ outcome: 'unparsed', units: [], guidance: lines });
        continue;
      }
      if (item.kind === 'subdivisions') {
        const missing = () => this.#finder.noSuchSection(title, item.number, table, plural);
        const about = { isLast, listFrom, parsed, position, written };
        yield* this.#subdivisions(item, { ...numbering, missing }, about);
        continue;
      }
      let range: SectionRange | undefined;
      if (item.kind === 'range') {
        range = item;
      } else {
        const { number, path } = item;
        const isNamed = table.named(number).length > 0;
        // `1-20` falls inside the placeholder for 1 to 1j, so it is tried as a range before that.
        if (!isNamed && path.length === 0) range = table.readDashRange(number, plural);
        if (!range) {
          const units = numbering.unitsOf(number);
          if (units.length === 0) {
            yield single(this.#finder.noSuchSection(title, number, table, plural));
            continue;
          }
          const selected = select(this.#lookup, units, path, formatSection(title, number));
          const reused = this.#reusedNumber(title, number, units);
          yield single({ ...selected, guidance: [...selected.guidance, ...reused] });
          continue;
        }
      }

      const members = table.between(range);
      if (members.length === 0) {
        yield single(this.#noSuchRange(title, range, table));
        continue;
      }
      const rangeSetAside =
        itemEtSeq && (!isLast || !setAside.etSeq)
          ? {
              ...(isLast ? setAside : withoutNotes(setAside)),
              etSeq: true,
              ...(itemFf && { ff: true as const }),
            }
          : setAside;
      for (const [index, unitId] of members.entries()) {
        const unit = this.#finder.sectionUnit(unitId);
        if (!unit) continue;
        const read = sectionNumbers(unit.unit.identifier ?? '');
        const rangeEnd = index === members.length - 1;
        yield {
          result: this.#result(
            read ? formatSection(title, read) : unit.unit.key,
            { outcome: 'found', units: [unit], guidance: [] },
            parsed,
            isLast && rangeEnd,
            hasEtSeq && rangeEnd,
          ),
          remainder: () =>
            index === 0
              ? listFrom(position)
              : [
                  ...close(
                    this.#rangeFrom(title, range, members.slice(index), table),
                    rangeSetAside,
                    isLast || itemEtSeq,
                  ),
                  ...listFrom(position + 1),
                ],
        };
      }
    }
  }

  /**
   * Citations that give the items of a list from a position on, or the given ones in place of the
   * item there. The list as a whole is what the caller wrote.
   */
  #listFrom(
    { input, setAside }: ParsedCitation,
    items: readonly SettledItem[],
    write: (items: readonly SettledItem[]) => readonly string[],
  ): ListFrom {
    return (position, instead) => {
      if (position === 0 && !instead) return [input];
      const left = [
        ...(instead ?? items.slice(position, position + 1)),
        ...items.slice(position + 1),
      ];
      if (left.length === 0) return [];
      const last = left.at(-1);
      if (last?.kind === 'section' && last.etSeq) {
        const next =
          setAside.ff && !last.ff ? [...left.slice(0, -1), { ...last, ff: true as const }] : left;
        const { ff: _, ...rest } = setAside;
        return close(write(next), { ...rest, etSeq: false }, true);
      }
      return close(write(left), setAside, true);
    };
  }

  /** Answers a list of rules of one set, or of articles. */
  *#numbered(
    parsed: Extract<ParsedCitation, { readonly kind: 'articles' | 'rules' }>,
    numbering: Numbered,
  ): Generator<Answer> {
    const { input } = parsed;
    const settled = settleList(this.#lookup, parsed.items, numbering);
    if ('refusal' in settled) {
      yield this.#whole(parsed, { outcome: 'unparsed', units: [], guidance: [settled.refusal] });
      return;
    }
    const { items } = settled;
    const listFrom = this.#listFrom(parsed, items, (some) => [numbering.cite(listItems(some))]);
    for (const [position, item] of items.entries()) {
      const isLast = position === items.length - 1;
      const written = items.length === 1 ? input : numbering.cite(listItems([item]));
      // Neither rules nor articles are cited by a range of their numbers.
      if (item.kind === 'range') continue;
      if (item.kind === 'subdivisions') {
        const about = { isLast, listFrom, parsed, position, written };
        yield* this.#subdivisions(item, numbering, about);
        continue;
      }
      const { number, path } = item;
      const units = numbering.unitsOf(number);
      const resolution =
        units.length === 0
          ? numbering.missing(number)
          : select(this.#lookup, units, path, numbering.cite(number));
      yield {
        result: this.#result(written, resolution, parsed, isLast),
        remainder: () => listFrom(position),
      };
    }
  }

  /**
   * Answers each subdivision of a range. When OLRC does not mark both ends, what stands between
   * them is not known, and the end that is not marked gets the one answer.
   */
  *#subdivisions(
    { from, number, to }: Extract<SettledItem, { readonly kind: 'subdivisions' }>,
    { cite, missing, unitsOf }: Numbered,
    { isLast, listFrom, parsed, position, written }: ListPlace,
  ): Generator<Answer> {
    const units = unitsOf(number);
    const between = (start: readonly string[]) => pathsOf(this.#lookup, units, start, to);
    const paths = between(from);
    if (paths.length === 0) {
      const isFromMarked = pathsOf(this.#lookup, units, from, from).length > 0;
      const end =
        units.length > 0 && select(this.#lookup, units, isFromMarked ? to : from, cite(number));
      // A placeholder has nothing to mark, and its own guidance says where to look.
      const hasText = units.some(({ unit }) => this.#lookup.text(unit.id) !== '');
      const resolution = end
        ? { ...end, guidance: [...end.guidance, ...(hasText ? [guidance.unmarkedRange] : [])] }
        : missing(number);
      yield {
        result: this.#result(written, resolution, parsed, isLast),
        remainder: () => listFrom(position),
      };
      return;
    }
    for (const [index, path] of paths.entries()) {
      const isEnd = index === paths.length - 1;
      yield {
        result: this.#result(
          cite(number + formatPath(path)),
          select(this.#lookup, units, path, cite(number)),
          parsed,
          isLast && isEnd,
        ),
        remainder: () =>
          index === 0
            ? listFrom(position)
            : listFrom(position, restOfRange(number, paths.slice(index), to, between)),
      };
    }
  }

  /** Whether `ff` after an item makes another section number of the title, as in \u{a7} 360ff. */
  #endsInLetters(item: SettledItem, table: SectionTable): boolean {
    if (item.kind === 'subdivisions' || (item.kind === 'section' && item.path.length > 0)) {
      return false;
    }
    const number = `${lastNumber(item)}ff`;
    return isSectionNumber(number) && table.names(number);
  }

  #noSuchRange(title: string, { from, to }: SectionRange, table: SectionTable): Resolution {
    const [missing] = this.#finder.noSuchSection(title, from, table, true).guidance;
    return notFound(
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
}

/** Headings that words behind a citation can give: of the subdivision, of the unit, of the article. */
function headingsOf({ subdivision, unit }: ResolvedUnit): string[] {
  return [subdivision?.heading ?? '', unit.heading, withoutArticle(unit.heading)];
}

/** Whether a placeholder stands for exactly these section numbers. */
function isFor({ identifier = '' }: CitationUnit, { numbers, range }: SectionNumbers): boolean {
  const own = sectionNumbers(identifier);
  return (
    own?.range === range &&
    own.numbers.length === numbers.length &&
    own.numbers.every((number, at) => sortKey(number) === sortKey(numbers[at] ?? number))
  );
}

/** What was set aside from a citation, without the words that are about its last provision alone. */
function withoutNotes({
  committeeNote: _,
  ...setAside
}: ParsedCitation['setAside']): ParsedCitation['setAside'] {
  return { ...setAside, etSeq: false, note: false };
}

/** `1981, 1983 to 1985, 1988(b), 1396a(a)(26) to (a)(88)` */
function listItems(items: readonly SettledItem[]): string {
  return items
    .map((item) => {
      switch (item.kind) {
        case 'section': {
          const sequel = item.etSeq ? (item.ff ? ' ff.' : ' et seq.') : '';
          return item.number + formatPath(item.path) + sequel;
        }
        case 'subdivisions':
          return `${item.number}${formatPath(item.from)} to ${formatPath(item.to)}`;
        case 'range':
          return formatSectionNumbers({ numbers: [item.from, item.to], range: true });
        default:
          return item satisfies never;
      }
    })
    .join(', ');
}

/** The number that closes an item. */
function lastNumber(item: SettledItem): string {
  return item.kind === 'range' ? item.to : item.number;
}

/**
 * `42 U.S.C. \u{a7}\u{a7} 1981, 1983 to 1985, 1988(b)`. A list written without the plural mark keeps the
 * single one, because `\u{a7} 1981-82` is a number and `\u{a7}\u{a7} 1981-82` can be a range.
 */
function formatItems(title: string, items: readonly SettledItem[], plural: boolean): string {
  const [first] = items;
  const isOne =
    items.length === 1 && first?.kind !== 'range' && !first?.number.includes('\u{2013}');
  return `${formatCode(title)} ${plural && !isOne ? '\u{a7}\u{a7}' : '\u{a7}'} ${listItems(items)}`;
}

/**
 * Citations that stand for the rest of one, with what was set aside from its end. Words and the
 * edition go with each of them. A closing note or `et seq.` is about the last provision of the whole
 * citation.
 */
function close(
  citations: readonly string[],
  { lead: _, signal: _signal, ...setAside }: ParsedCitation['setAside'],
  endsCitation: boolean,
): string[] {
  return citations.map((citation, position) => {
    const isLast = endsCitation && position === citations.length - 1;
    const closing = isLast ? setAside : withoutNotes(setAside);
    return [citation, ...listSetAside(closing)].join(' ');
  });
}

/** A citation once the words behind it were compared with the heading of what it names. */
export function settleHeading(parsed: ParsedCitation, lookup: CitationLookup): ParsedCitation {
  return new Resolver(lookup).settle(parsed).citation;
}

/** Answers to a batch of citations, and the citations left for another call. */
export interface ResolvedBatch {
  /** Citations that were not reached. The unread part of a range is one range. */
  readonly deferred: readonly string[];
  /** In input order. */
  readonly results: readonly ResolvedCitation[];
}

/** Most answers of one call. A list of numbers that do not exist holds no provision to stop at. */
const MAX_RESULTS = 200;

/**
 * Answers citations in order until `maxUnits` provisions are taken, or 200 citations answered. An
 * ambiguous citation is never split: when it does not fit it is left whole for the next call,
 * unless it comes first, in which case it is answered whole so that every call makes progress.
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
      const isFull =
        results.length >= MAX_RESULTS ||
        taken >= maxUnits ||
        (taken > 0 && taken + result.units.length > maxUnits);
      if (isFull) {
        return { results, deferred: [...remainder(), ...citations.slice(position + 1)] };
      }
      results.push(result);
      taken += result.units.length;
    }
  }
  return { results, deferred: [] };
}
