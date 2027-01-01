/**
 * @fileoverview Lists the provisions that cite a section, or the places that name a law or one of
 * its sections.
 * @module mcp-server/tools/definitions/find-references.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline, markdownLink } from '@cyanheads/mcp-ts-core/utils';
import type { CitationUnit } from '../../../services/us-code/citation/citation-lookup.js';
import {
  formatLaw,
  formatLawSection,
  formatPath,
  formatSection,
} from '../../../services/us-code/citation/format-citation.js';
import { count, wereSetAside } from '../../../services/us-code/citation/guidance.js';
import { spellingOf } from '../../../services/us-code/citation/normalize-citation.js';
import { parseCitation } from '../../../services/us-code/citation/parse-citation.js';
import {
  citesLaw,
  type LawCitation,
  formatScopedLaw as lawCitationOf,
  parseLawCitation,
} from '../../../services/us-code/citation/parse-law-citation.js';
import { parseNamedLaw } from '../../../services/us-code/citation/parse-named-law.js';
import type {
  ListItem,
  ParsedCitation,
} from '../../../services/us-code/citation/parsed-citation.js';
import {
  resolveCitations,
  settleHeading,
} from '../../../services/us-code/citation/resolve-citation.js';
import type { ResolvedUnit } from '../../../services/us-code/citation/resolved-citation.js';
import { suggestRange } from '../../../services/us-code/citation/section-table.js';
import { listSetAside, splitSignal } from '../../../services/us-code/citation/set-aside.js';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import { outsideEdition } from '../../../services/us-code/release-point.js';
import { REVISED_STATUTES } from '../../../services/us-code/schema.js';
import type {
  ReferenceFilter,
  ReferencePlace,
  ReleaseInfo,
  SectionReferenceCounts,
  SectionTarget,
} from '../../../services/us-code/types.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { lawUrl } from '../../../services/us-code/uslm/source-credit.js';
import {
  changePage,
  changesByLaw,
  formatChanges,
  laterChangesField,
} from '../shared/later-changes.js';
import {
  clampLimit,
  endPage,
  formatNextOffset,
  limitField,
  nextOffsetField,
  offsetField,
} from '../shared/limits.js';
import {
  isCredited,
  POPULAR_UNAVAILABLE,
  readNamedTarget,
  showName,
  suggestNames,
} from '../shared/named-target.js';
import { formatRelease, ReleaseSchema, releaseOf, staleNotices } from '../shared/release.js';
import { readScope, withinField } from '../shared/scope.js';
import {
  code,
  fenced,
  formatNoteReference,
  formatNotice,
  formatUnitRow,
  listKeys,
  NoteReferenceSchema,
  toUnitRow,
  unitRowFields,
} from '../shared/unit-summary.js';

const DEFAULT_ROWS = 25;
const MAX_ROWS = 1500;

const PLACES = {
  any: undefined,
  text: 'text',
  notes: 'note',
  source_credit: 'source_credit',
  heading: 'heading',
} as const satisfies Record<string, ReferencePlace | undefined>;

const TargetSchema = z.object({
  kind: z.enum(['section', 'law']).describe('Whether target was read as a section or as a law.'),
  citation: z.string().describe('What was looked up, in citation form.'),
  exists: z
    .boolean()
    .optional()
    .describe(
      'Whether the Code has a section with this number today. False for a placeholder. Absent for a law.',
    ),
  key: z
    .string()
    .optional()
    .describe(
      'Key of the section or subdivision, or of the placeholder that stands for it. Absent for a law, and when the Code has no such unit or several.',
    ),
  heading: z.string().optional().describe('Heading of the section, as printed.'),
  url: z
    .string()
    .optional()
    .describe('Official page of the section on uscode.house.gov, or of the law on govinfo.gov.'),
});

type TargetInfo = z.infer<typeof TargetSchema>;

const ReferenceSchema = z
  .object({
    ...unitRowFields,
    foundIn: z
      .enum(['text', 'note', 'source_credit', 'heading'])
      .describe(
        'Where the reference stands. For a law, source_credit means it enacted or amended the provision, and heading means the heading of a repealed provision names it, as a rule because it made the repeal.',
      ),
    subdivision: z
      .string()
      .optional()
      .describe('Subdivision that holds the reference, for example (c)(3).'),
    note: NoteReferenceSchema.optional().describe('Note that holds the reference.'),
    cites: z
      .string()
      .describe(
        'What is cited: the section with its subdivision, or a range that includes it, such as 5 U.S.C. §§ 551 to 559. For a law, the first part of it named there as printed, or the law when no part is named.',
      ),
    basis: z
      .enum(['link', 'wording'])
      .describe(
        'link: OLRC linked the citation. wording: it was read from the words, as every range around the target is.',
      ),
    snippet: z.string().describe('Words around the reference. For heading, the heading.'),
  })
  .describe('One place that refers to the target');

/* ------------------------------------ Target ------------------------------------ */

type Target =
  | {
      readonly kind: 'law';
      readonly info: TargetInfo;
      readonly law: LawCitation;
      readonly notices: readonly string[];
      /** Other laws to ask when this one has not enacted the section, for a law found by its name. */
      readonly olderLaws: readonly string[];
    }
  | {
      readonly kind: 'section';
      readonly info: TargetInfo;
      readonly notices: readonly string[];
      readonly section: SectionTarget;
    }
  | {
      readonly kind: 'refused';
      readonly hint?: string;
      readonly message: string;
      readonly reason: 'target_not_citable' | 'target_unparsed';
    };

type LawTarget = Extract<Target, { readonly kind: 'law' }>;

/** Address of a section and what is below it. Placeholders for several numbers do not match. */
const SECTION_KEY = /^\/us\/usc\/t(\d{1,2})\/s([^/~ .]+)(?:~\d+)?(?:\/(.+))?$/i;

/** A section's key or URL as a citation, so that a number without a section is read as well. */
function readAddress(reading: ParsedCitation, index: UsCodeIndex): ParsedCitation {
  if (reading.kind !== 'key' && reading.kind !== 'url') return reading;
  const address =
    reading.kind === 'key'
      ? reading.key
      : (index.unitByUrlPath(reading.path)?.key ?? reading.path.replace(/\/$/, ''));
  const match = SECTION_KEY.exec(address);
  if (!match) return reading;
  const [, title = '', number = '', path = ''] = match;
  const cited = formatSection(title, number) + formatPath(path.replace(/~\d+/g, ''));
  return { ...parseCitation(cited), setAside: reading.setAside };
}

/** Notice naming what was stripped from the input before looking up `target`. */
function setAsideNotices(words: readonly string[], input: string, target: string): string[] {
  if (words.length === 0) return [];
  const spelling = spellingOf(input);
  return [
    `${wereSetAside(words.map((part) => spelling.last(part)))}: only ${target} is looked up.`,
  ];
}

function lawTarget(
  law: LawCitation,
  { notices, olderLaws }: Pick<LawTarget, 'notices' | 'olderLaws'> = { notices: [], olderLaws: [] },
): LawTarget {
  const url = lawUrl(law.law);
  return {
    kind: 'law',
    law,
    notices,
    olderLaws,
    info: { kind: 'law', citation: lawCitationOf(law), ...(url !== undefined && { url }) },
  };
}

/** What the Code has under a section number and path today. */
function locate(
  title: string,
  number: string,
  labels: readonly string[],
  index: UsCodeIndex,
):
  | {
      readonly carriers: readonly CitationUnit[];
      readonly path: string;
      readonly units: readonly ResolvedUnit[];
    }
  | undefined {
  const whole = resolveCitations([formatSection(title, number)], index, 1);
  const [answer] = whole.results;
  if (!answer || whole.results.length > 1 || whole.deferred.length > 0) return;
  const carriers = answer.units.map(({ unit }) => unit);
  if (labels.length === 0) return { carriers, path: '', units: answer.units };

  const cited = formatSection(title, number) + formatPath(labels);
  const [deepest] = resolveCitations([cited], index, 1).results;
  // Labels are stored in the case OLRC prints. What it does not mark stays as given.
  const printed = deepest?.units[0]?.subdivision?.path.split('/') ?? [];
  return {
    carriers,
    path: [...printed, ...labels.slice(printed.length)].join('/'),
    units: deepest?.outcome === 'found' || deepest?.outcome === 'ambiguous' ? deepest.units : [],
  };
}

/** The refusal of a target that lists several provisions. */
function severalTargets(noun: 'provision' | 'section' | 'subdivision'): Target {
  return {
    kind: 'refused',
    reason: 'target_unparsed',
    message: `target names more than one ${noun}. Ask for one at a time.`,
  };
}

/** Whether a list goes on inside one section: `552(b)(6), (7)(C)`. */
const staysInSection = (items: readonly ListItem[]): boolean =>
  items.length > 1 && items.slice(1).every(({ kind }) => kind === 'subdivision');

function sectionTarget(
  { items, setAside, title }: Extract<ParsedCitation, { readonly kind: 'sections' }>,
  input: string,
  index: UsCodeIndex,
): Target {
  const [item] = items;
  const located =
    items.length === 1 && item?.kind === 'section'
      ? locate(title, item.number, item.path, index)
      : undefined;
  if (item?.kind !== 'section' || !located) {
    return severalTargets(staysInSection(items) ? 'subdivision' : 'section');
  }
  const { carriers, path, units } = located;
  const lower = item.number.toLowerCase();
  const sectionNumber =
    carriers.map(({ num }) => num).find((num) => num?.toLowerCase() === lower) ?? item.number;
  const section = formatSection(title, sectionNumber);
  const citation = section + formatPath(path);
  const exists = carriers.some(({ status }) => status === 'current');

  const ownSetAside =
    item.etSeq && !setAside.etSeq
      ? { ...setAside, etSeq: true, ...(item.ff && { ff: true as const }) }
      : setAside;
  const notices = setAsideNotices(listSetAside(ownSetAside), input, citation);
  if (exists && units.length === 0) {
    notices.push(`${section} has no ${formatPath(path)} marked today.`);
  }
  if (units.length > 1) {
    const choices = units.map(({ subdivision, unit }) => ({
      heading: subdivision?.heading ?? unit.heading,
      key: subdivision?.key ?? unit.key,
    }));
    notices.push(
      `${citation} names ${units.length} provisions: ${listKeys(choices)}. The references do not say which is meant.`,
    );
  }

  const [carrier] = carriers;
  const only = carriers.length === 1 && carrier ? index.summary(carrier.id) : undefined;
  const [unit] = units;
  const key =
    units.length === 1
      ? (unit?.subdivision?.key ?? unit?.unit.key)
      : exists
        ? undefined
        : only?.key;
  return {
    kind: 'section',
    notices,
    section: { title, sectionNumber, path, ownUnits: carriers.map(({ id }) => id) },
    info: {
      kind: 'section',
      citation,
      exists,
      ...(key !== undefined && { key }),
      ...(only && { heading: only.heading }),
      ...(only?.sourceUrl !== undefined && { url: only.sourceUrl }),
    },
  };
}

/** `§§`, a section sign for each of two numbers, or `sections` before a number. */
const SEVERAL_SECTIONS = /\u{a7}[^\u{a7}]*\u{a7}|\b(?:sections|secs\.?) ?\d/iu;

/** Refuses what is neither a section, a law, nor a name of one, with the names it can stand for. */
function refuseUnread(
  input: string,
  reading: ParsedCitation,
  guidance: string | undefined,
  index: UsCodeIndex,
): Target {
  let why = guidance;
  // The recovery says what the general guidance says, for this tool.
  if (
    reading.kind === 'unparsed' &&
    (reading.reason === 'law' || reading.reason === 'unknown_form')
  ) {
    const body = splitSignal(input.trim())?.body ?? input;
    const named = parseNamedLaw(body);
    why = undefined;
    if (SEVERAL_SECTIONS.test(input)) why = 'A target is one section: ask for one at a time.';
    else if (named?.kind === 'name_only') {
      const name = named.readings.at(-1)?.name ?? '';
      // Words that cite a law are none: the `(b) of Pub. L. 93-112` of `section 504(a), (b) of ...`.
      if (!citesLaw(name)) {
        const suggested = suggestNames(named, body, index);
        const unavailable = !getIndexManager().tables.popular;
        if (suggested)
          return {
            kind: 'refused',
            reason: 'target_unparsed',
            ...suggested,
            ...(unavailable && {
              message: `${suggested.message.replace('OLRC gives no law', 'The indexed Code gives no law')} ${POPULAR_UNAVAILABLE}`,
            }),
          };
        if (unavailable) why = POPULAR_UNAVAILABLE;
        else if (named.section !== undefined) {
          why = `OLRC gives no law the name "${showName(name, input)}".`;
        }
      }
    }
  }
  return {
    kind: 'refused',
    reason: 'target_unparsed',
    message: `"${input}" was not read as a section or a law.${why === undefined ? '' : ` ${why}`}`,
  };
}

/**
 * Reads a target as a section or a law. Only what is neither is looked up among the names of laws, so
 * that a name never takes the place of a citation.
 */
function readTarget(input: string, index: UsCodeIndex): Target {
  const law = parseLawCitation(input);
  if (law) return lawTarget(law);
  const signaled = splitSignal(input.trim());
  if (signaled) {
    const signaledLaw = parseLawCitation(signaled.body);
    if (signaledLaw) {
      return lawTarget(signaledLaw, {
        notices: setAsideNotices([signaled.signal], input, lawCitationOf(signaledLaw)),
        olderLaws: [],
      });
    }
  }
  const reading = readAddress(settleHeading(parseCitation(input), index), index);
  if (reading.kind === 'several') return severalTargets('provision');
  const [answer] = resolveCitations([input], index, 1).results;
  // `§ 300 ff.` is read as a section, and refused when § 300ff exists as well.
  const isRefused = answer?.outcome === 'unparsed';
  if (reading.kind === 'sections' && !isRefused) return sectionTarget(reading, input, index);
  const isList = reading.kind === 'articles' || reading.kind === 'rules';
  if (isList && reading.items.length > 1 && !isRefused) {
    return severalTargets(staysInSection(reading.items) ? 'subdivision' : 'provision');
  }

  const unit = answer?.units[0]?.unit;
  // OLRC prints two acts in the title 18 appendix, and refers to their sections by public law.
  const act = unit?.citation === undefined ? reading : parseCitation(unit.citation);
  if (act.kind === 'appendix_act') {
    const actLaw: LawCitation = {
      citation: formatLaw(act.law),
      law: act.law,
      setAside: act.path.length > 0 ? [formatPath(act.path)] : [],
      ...(act.section !== undefined && { section: act.section }),
    };
    return lawTarget(actLaw, {
      notices: setAsideNotices(listSetAside(reading.setAside), input, lawCitationOf(actLaw)),
      olderLaws: [],
    });
  }
  if (!unit) {
    const named =
      reading.kind === 'unparsed'
        ? readNamedTarget(signaled ? signaled.body : input, index, getIndexManager().tables.popular)
        : undefined;
    if (!named) return refuseUnread(input, reading, answer?.guidance, index);
    if ('law' in named) {
      const setAside = [...(signaled ? [signaled.signal] : []), ...(named.setAside ?? [])];
      const notices = [
        ...setAsideNotices(setAside, input, lawCitationOf(named.law)),
        ...named.notices,
      ];
      return lawTarget(named.law, { ...named, notices });
    }
    return { kind: 'refused', reason: 'target_unparsed', ...named };
  }
  // A section found by something else than its number, such as the article its heading prints.
  if (act.kind === 'sections' && act.items.length === 1 && act.items[0]?.kind === 'section') {
    const [cited] = reading.kind === 'articles' ? reading.items : [];
    const path =
      cited?.kind === 'section' ? cited.path : answer?.units[0]?.subdivision?.path.split('/');
    const items = [{ ...act.items[0], path: path ?? [] }];
    return sectionTarget({ ...act, items, setAside: reading.setAside }, input, index);
  }
  const name = unit.citation ?? unit.key;
  if (unit.kind === 'section' && !unit.title.endsWith('a')) {
    const [first = ''] = (unit.num ?? '').split(/ to |, /);
    return {
      kind: 'refused',
      reason: 'target_not_citable',
      message: `${name} is a placeholder for several section numbers.`,
      hint: `Ask for one of its numbers alone, for example ${formatSection(unit.title, first)}.`,
    };
  }
  return {
    kind: 'refused',
    reason: 'target_not_citable',
    message: `${name} (${unit.heading}) is not a section, and OLRC links citations of sections only.`,
  };
}

/* ------------------------------------ Notices ------------------------------------ */

const CODE_ONLY = 'Covers references inside the Code only.';
const RANGE_IN_A_LAW =
  'A range such as §§ 101–105 of a law is listed under every whole number in it, and a number with a letter, such as § 103A, only where it is printed.';
const NAMED_AS_A_WHOLE =
  'Places that name the Revised Statutes without a section or a title are not listed.';

/** How many of the rows cite a range that the target stands inside. */
function rangesAround({ path, sectionNumber }: SectionTarget, ranges: number): string[] {
  if (ranges === 0) return [];
  const cite = ranges === 1 ? 'cites' : 'cite';
  return [`${ranges} of them ${cite} a range that includes § ${sectionNumber}${formatPath(path)}.`];
}

/** What the list covers, and how a printed range counts in it. */
function coverage(
  target: Exclude<Target, { readonly kind: 'refused' }>,
  { ranges = 0 }: Partial<SectionReferenceCounts>,
): string[] {
  if (target.kind === 'section') return [CODE_ONLY, ...rangesAround(target.section, ranges)];
  const { law, section } = target.law;
  if (section !== undefined) return [CODE_ONLY, RANGE_IN_A_LAW];
  return law === REVISED_STATUTES ? [CODE_ONLY, NAMED_AS_A_WHOLE] : [CODE_ONLY];
}

/** A classification row concerns the law, even when the indexed text does not mention it. */
function editionNotice({ citation, law }: LawCitation, release: ReleaseInfo): string | undefined {
  const reason = outsideEdition(law, release);
  if (!reason) return;
  return `${citation} is ${reason === 'excluded' ? 'left out of' : 'later than'} this release point, so its changes are not in the indexed text.`;
}

/** Names of the arguments that narrowed the list, and what is there without them. */
function filterNotice(filters: readonly string[], total: number): string | undefined {
  if (filters.length === 0 || total === 0) return;
  const them = total === 1 ? 'it' : 'them';
  const names = filters.join(' and ');
  return `${count(total, 'reference')} without ${names}. Omit ${filters.length === 1 ? 'it' : 'those'} to see ${them}.`;
}

interface ListState {
  readonly filter: ReferenceFilter;
  /** Arguments that narrow the list. */
  readonly filters: readonly string[];
  readonly index: UsCodeIndex;
  readonly total: number;
}

function sectionNotices(
  { info, notices, section }: Extract<Target, { readonly kind: 'section' }>,
  { filter, filters, index, total }: ListState,
): string[] {
  const all = [...notices];
  if (!info.exists) {
    all.push('No section has this number today.');
    if (total > 0) all.push('Provisions that still cite it are listed.');
    const { ownUnits, sectionNumber, title } = section;
    const range = ownUnits.length === 0 ? suggestRange(sectionNumber) : undefined;
    if (range) {
      const first = formatSection(title, range.from);
      all.push(`If you meant a range, ask for one section of it, such as ${first}.`);
    }
  }
  if (section.path !== '') {
    const whole = index.references.countToWholeSection(section, filter);
    if (whole > 0) {
      all.push(
        `${whole} more ${whole === 1 ? 'cites' : 'cite'} § ${section.sectionNumber} as a whole; drop the subdivision to see ${whole === 1 ? 'it' : 'them'}.`,
      );
    }
  }
  if (total === 0 && filters.length > 0) {
    const filtered = filterNotice(filters, index.references.countToSection(section, {}).total);
    if (filtered !== undefined) all.push(filtered);
  }
  return all;
}

/** Where to find a section that the law of a name did not enact, when an older law did. */
function olderLawNotices(
  { info, law: { law, section }, olderLaws }: LawTarget,
  { filter, index, total: found }: ListState,
): string[] {
  if (section === undefined || olderLaws.length === 0) return [];
  if (isCredited(law, section, index)) return [];
  const notCredited = found > 0 ? `No source credit names ${info.citation}. ` : '';
  return olderLaws.flatMap((older) => {
    const { total } = index.references.countToLaw({ law: older, section }, filter);
    return total === 0
      ? []
      : [
          `${notCredited}The name stands under a provision that ${formatLaw(older)} enacted: "${formatLawSection(older, section)}" has ${count(total, 'reference')}.`,
        ];
  });
}

function lawNotices(target: LawTarget, state: ListState): string[] {
  const { law, notices } = target;
  const { filters, index, total } = state;
  const all = [...notices];
  if (law.setAside.length > 0) {
    all.push(
      `${law.setAside.join(' and ')} ${law.setAside.length === 1 ? 'was' : 'were'} set aside. The lookup matches divisions, Roman-numbered titles and sections only.`,
    );
  }
  const edition = editionNotice(law, index.release);
  if (edition !== undefined) all.push(edition);
  const older = law.scope ? [] : olderLawNotices(target, state);
  if (total > 0) return [...all, ...older];

  const filtered = filterNotice(filters, index.references.countToLaw(law, {}).total);
  if (filtered !== undefined) return [...all, filtered, ...older];
  // Every filter is off here, so that no place that names the law is missed.
  const whole = index.references.countToLaw({ law: law.law }, {}).total;
  if (law.scope && whole > 0) {
    all.push(
      `No place explicitly names ${target.info.citation}. Ask for "${law.citation}" to see the law as a whole.`,
    );
  } else if (law.section !== undefined && whole > 0) {
    const names = whole === 1 ? '1 place names' : `${whole} places name`;
    const others =
      law.law === REVISED_STATUTES
        ? 'a section or a title of the Revised Statutes, none of them'
        : 'this law, none of them its';
    all.push(
      `${names} ${others} § ${law.section}. Drop ${['the section', ...filters].join(' and ')} to see them.`,
    );
  } else if (edition === undefined) {
    all.push(
      'Nothing in the Code names this law. A law that was not codified leaves no trace here.',
    );
  }
  return [...all, ...older];
}

/* ------------------------------------ Definition ------------------------------------ */

export const findReferencesTool = tool('uscode_find_references', {
  title: 'uscode_find_references',
  description:
    'Find where the Code cites a section, what a law did to the Code, or where a section of an act is codified. target is a section or subdivision ("47 U.S.C. § 230", "26 USC 501(c)(3)"), a law ("Pub. L. 117-228", "June 6, 1934, ch. 404"), or a section of a law, by the name of the act or by its law ("Clean Air Act § 111", "Pub. L. 93-112, § 504", "R.S. § 1979"). For a section, returns each citing provision with the subdivision that cites it, whether the citation is in the text or a note, and the words around it. A citation of a range, such as sections 551 through 559, counts for each section in it. For a law, returns the sections whose source credit names it (enacted or amended), the placeholders whose heading names it (repealed), and the text and notes that mention it. Citations OLRC linked are marked link; citations read from the wording are marked wording. Covers the Code only, not regulations or cases. For laws outside the edition, laterChanges pages through OLRC classification rows even when the reference count is zero. The in, within and current_only filters apply only to references. Check the notice for names from OLRC’s Popular Name Table.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    target: z
      .string()
      .min(1)
      .describe(
        'A Code section or subdivision by citation or key, including a former number, or a law. For a division, Roman-numbered title or section of a law, its full act name works too ("Title VII of the Civil Rights Act of 1964", "Pub. L. 116-260, div. BB, title I, § 102"). A division or title matches only where printed.',
      ),
    in: z
      .enum(['any', 'text', 'notes', 'source_credit', 'heading'])
      .default('any')
      .describe(
        'Where the reference stands. text: statutory text. notes: OLRC’s notes. For laws only, source_credit: sections the law enacted or amended, and heading: placeholders it repealed.',
      ),
    within: withinField(),
    current_only: z
      .boolean()
      .default(false)
      .describe('Leave out placeholders, and with them the sections a law repealed.'),
    limit: limitField(DEFAULT_ROWS, MAX_ROWS),
    offset: offsetField(),
  }),

  output: z.object({
    release: ReleaseSchema,
    target: TargetSchema.describe('What target was read as.'),
    laterChanges: laterChangesField,
    references: z
      .array(ReferenceSchema)
      .describe(
        'Places that refer to the target, in the order of the Code. For a law, one per unit and place.',
      ),
    nextOffset: nextOffsetField(),
  }),

  enrichment: {
    totalCount: z.number().int().describe('References on all pages.'),
    citingUnitCount: z
      .number()
      .int()
      .describe('Sections and other units that hold those references.'),
    selfReferenceCount: z
      .number()
      .int()
      .optional()
      .describe('References of the section to itself, which are left out. Absent for a law.'),
    notice: z.string().describe('What the list covers, what it leaves out, and what to call next.'),
  },
  enrichmentTrailer: {
    citingUnitCount: { label: 'Citing units' },
    selfReferenceCount: { label: 'References to itself, left out' },
    notice: { render: formatNotice },
  },

  errors: [
    {
      reason: 'target_unparsed',
      code: JsonRpcErrorCode.ValidationError,
      when: 'target is neither one section nor a law, or is a name that leads to no one law',
      recovery:
        'Give a section such as 47 U.S.C. § 230, a law such as Pub. L. 117-228, or a section of a law, by the full name of the act or by its law: "Clean Air Act § 111", "Pub. L. 93-112, § 504". To find the name or the law of an act, call uscode_search_sections with in: "names".',
    },
    {
      reason: 'target_not_citable',
      code: JsonRpcErrorCode.ValidationError,
      when: 'target is a title, chapter, court rule, or plan, which OLRC does not link',
      recovery:
        'For a title or chapter, call uscode_browse_titles on it and ask for one of its sections. Court rules and plans have no list of references; search for their wording with uscode_search_sections, for example "rule 12" "Civil Procedure".',
    },
    {
      reason: 'within_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'within names no unit',
      recovery:
        'Call uscode_browse_titles with no unit to list titles, then pass a key it returns as within. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy.',
      thrownBy: 'service',
    },
    {
      reason: 'limit_too_large',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Above the cap with clamping off',
      recovery: 'Ask for 1500 rows or fewer and continue with offset.',
      thrownBy: 'service',
    },
    {
      reason: 'index_building',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'The index is being downloaded or built, for the first time or because the one before was damaged or lost',
      retryable: true,
      recovery:
        'Call the same tool again with the same arguments. Each call waits up to 25 seconds for the index to finish.',
      thrownBy: 'service',
    },
    {
      reason: 'index_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'No index can be read: the last attempt to build one failed, or the file could not be read',
      retryable: true,
      recovery:
        'Call the same tool again in one minute to start another attempt. If it repeats, report the message to whoever runs the server.',
      thrownBy: 'service',
    },
  ],

  async handler({ current_only, in: place, limit, offset, target: input, within }, ctx) {
    const page = { cap: MAX_ROWS, limit, offset };
    const rows = clampLimit(page, 'uscode_find_references', ctx);
    const index = await getIndexManager().acquire(ctx.signal);
    const target = readTarget(input, index);
    if (target.kind === 'refused') {
      const { hint, message, reason } = target;
      throw ctx.fail(reason, message, hint === undefined ? undefined : { recovery: { hint } });
    }
    const scope = readScope(within, index);
    const foundIn = PLACES[place];
    const filter: ReferenceFilter = {
      currentOnly: current_only,
      ...(foundIn !== undefined && { foundIn }),
      ...(scope && { within: scope.units }),
    };

    const window = { limit: rows, offset };
    const [counts, references] =
      target.kind === 'section'
        ? [
            index.references.countToSection(target.section, filter),
            index.references.toSection(target.section, filter, window),
          ]
        : index.references.lawPage(target.law, filter, window);

    const later =
      target.kind === 'law'
        ? changesByLaw(target.law, index, getIndexManager().tables.classification)
        : { rows: [], notices: [] };
    const laterChanges = changePage(later.rows, index, window);
    const { nextOffset, notices } = endPage(
      page,
      Math.max(references.length, laterChanges.length),
      Math.max(counts.total, later.rows.length),
    );
    const state: ListState = {
      filter,
      filters: [
        ...(foundIn === undefined ? [] : ['in']),
        ...(scope ? ['within'] : []),
        ...(current_only ? ['current_only'] : []),
      ],
      index,
      total: counts.total,
    };
    ctx.enrich.total(counts.total);
    ctx.enrich({
      citingUnitCount: counts.citingUnits,
      ...(target.kind === 'section' && { selfReferenceCount: counts.selfReferences }),
    });
    ctx.enrich.notice(
      [
        ...coverage(target, counts),
        ...('divisions' in counts && counts.divisions.length
          ? [`Divisions named: ${counts.divisions.join(', ')}.`]
          : []),
        ...('omitted' in counts && counts.omitted
          ? [
              `${count(counts.omitted, 'place')} omitted because the citation does not specify the requested division or title.`,
            ]
          : []),
        ...staleNotices(),
        ...later.notices,
        ...notices,
        ...(scope?.notices ?? []),
        ...(target.kind === 'section' ? sectionNotices(target, state) : lawNotices(target, state)),
      ].join(' '),
    );

    return {
      release: releaseOf(index.release),
      target: target.info,
      ...(later.rows.length > 0 && { laterChanges }),
      references: references.map((reference) => {
        const { basis, cites, foundIn: where, note, snippet, subdivision, unit } = reference;
        return {
          ...toUnitRow(unit),
          foundIn: where,
          ...(subdivision !== undefined && { subdivision }),
          ...(note !== undefined && { note: { ...note } }),
          cites: cites ?? target.info.citation,
          basis,
          snippet,
        };
      }),
      ...(nextOffset !== undefined && { nextOffset }),
    };
  },

  format: ({ nextOffset, references, release, target, laterChanges }) => {
    const lines = [
      `## References to ${escapeMarkdownInline(target.citation)}`,
      [
        target.kind,
        ...(target.exists === undefined ? [] : [`exists today: ${target.exists}`]),
        ...(target.key === undefined ? [] : [`key ${code(target.key)}`]),
        ...(target.heading === undefined ? [] : [escapeMarkdownInline(target.heading)]),
        ...(target.url === undefined ? [] : [markdownLink('Official page', target.url)]),
      ].join(' · '),
      '',
    ];
    for (const reference of references) {
      const { basis, cites, foundIn, note, snippet, subdivision } = reference;
      lines.push(
        ...formatUnitRow(reference),
        [
          `Found in ${foundIn}`,
          ...(subdivision === undefined ? [] : [`at ${escapeMarkdownInline(subdivision)}`]),
          ...(note ? [formatNoteReference(note)] : []),
          `cites ${escapeMarkdownInline(cites)}`,
          `basis ${basis}`,
        ].join(' · '),
        fenced(snippet),
        '',
      );
    }
    lines.push(
      ...formatChanges(laterChanges),
      ...formatNextOffset(nextOffset),
      formatRelease(release),
    );
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
