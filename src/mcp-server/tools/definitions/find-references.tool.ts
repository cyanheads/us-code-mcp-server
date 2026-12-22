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
  formatPath,
  formatSection,
} from '../../../services/us-code/citation/format-citation.js';
import { wereSetAside } from '../../../services/us-code/citation/guidance.js';
import { parseCitation } from '../../../services/us-code/citation/parse-citation.js';
import {
  type LawCitation,
  parseLawCitation,
} from '../../../services/us-code/citation/parse-law-citation.js';
import type { ParsedCitation } from '../../../services/us-code/citation/parsed-citation.js';
import { resolveCitations } from '../../../services/us-code/citation/resolve-citation.js';
import type { ResolvedUnit } from '../../../services/us-code/citation/resolved-citation.js';
import { listSetAside } from '../../../services/us-code/citation/set-aside.js';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import type {
  LawReferenceTarget,
  ReferenceFilter,
  ReferencePlace,
  ReleaseInfo,
  SectionTarget,
} from '../../../services/us-code/types.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { lawUrl } from '../../../services/us-code/uslm/source-credit.js';
import { clampLimit, endPage, limitField, nextOffsetField, offsetField } from '../shared/limits.js';
import { formatRelease, ReleaseSchema, releaseOf, staleNotices } from '../shared/release.js';
import { readScope, withinField } from '../shared/scope.js';
import {
  code,
  fenced,
  formatNoteReference,
  formatNotice,
  formatUnitRow,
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
        'Where the reference stands. For a law, source_credit means it enacted or amended the provision, and heading means it repealed or moved it.',
      ),
    subdivision: z
      .string()
      .optional()
      .describe('Subdivision that holds the reference, for example (c)(3).'),
    note: NoteReferenceSchema.optional().describe('Note that holds the reference.'),
    cites: z
      .string()
      .describe(
        'What is cited: the section with its subdivision, or the first part of the law named there as printed, or the law when no part is named.',
      ),
    basis: z
      .enum(['link', 'wording'])
      .describe('link: OLRC linked the citation. wording: it was read from the words.'),
    snippet: z.string().describe('Words around the reference. For heading, the heading.'),
  })
  .describe('One place that refers to the target');

/* ------------------------------------ Target ------------------------------------ */

type Target =
  | { readonly kind: 'law'; readonly info: TargetInfo; readonly law: LawCitation }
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

/** Address of a section and what is below it. Placeholders for several numbers do not match. */
const SECTION_KEY = /^\/us\/usc\/t(\d{1,2})\/s([^/~ .]+)(?:~\d+)?(?:\/(.+))?$/i;

/** A key or a URL of a section as a citation, so that a number without a section is read as well. */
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

function lawTarget(law: LawCitation): Target {
  const url = lawUrl(law.law);
  const section = law.section === undefined ? '' : `, § ${law.section}`;
  return {
    kind: 'law',
    law,
    info: { kind: 'law', citation: law.citation + section, ...(url !== undefined && { url }) },
  };
}

const describeUnits = (units: readonly { readonly heading: string; readonly key: string }[]) =>
  units.map(({ heading, key }) => `${key} (${heading})`).join('; ');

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

function sectionTarget(
  { items, setAside, title }: Extract<ParsedCitation, { readonly kind: 'sections' }>,
  index: UsCodeIndex,
): Target {
  const [item] = items;
  const located =
    items.length === 1 && item?.kind === 'section'
      ? locate(title, item.number, item.path, index)
      : undefined;
  if (item?.kind !== 'section' || !located) {
    return {
      kind: 'refused',
      reason: 'target_unparsed',
      message: 'target names more than one section. Ask for one at a time.',
    };
  }
  const { carriers, path, units } = located;
  const lower = item.number.toLowerCase();
  const sectionNumber =
    carriers.map(({ num }) => num).find((num) => num?.toLowerCase() === lower) ?? item.number;
  const section = formatSection(title, sectionNumber);
  const citation = section + formatPath(path);
  const exists = carriers.some(({ status }) => status === 'current');

  const notices: string[] = [];
  const leftOut = listSetAside(setAside);
  if (leftOut.length > 0) notices.push(`${wereSetAside(leftOut)}: only ${citation} is looked up.`);
  if (!exists) {
    notices.push('No section has this number today. Provisions that still cite it are listed.');
  } else if (units.length === 0) {
    notices.push(`${section} has no ${formatPath(path)} marked today.`);
  }
  if (units.length > 1) {
    const choices = units.map(({ subdivision, unit }) => ({
      heading: subdivision?.heading ?? unit.heading,
      key: subdivision?.key ?? unit.key,
    }));
    notices.push(
      `${citation} names ${units.length} provisions: ${describeUnits(choices)}. The references do not say which is meant.`,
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

function readTarget(input: string, index: UsCodeIndex): Target {
  const law = parseLawCitation(input);
  if (law) return lawTarget(law);
  const reading = readAddress(parseCitation(input), index);
  const [answer] = resolveCitations([input], index, 1).results;
  // `§ 300 ff.` is read as a section, and refused when § 300ff exists as well.
  const isRefused = answer?.outcome === 'unparsed';
  if (reading.kind === 'sections' && !isRefused) return sectionTarget(reading, index);

  const unit = answer?.units[0]?.unit;
  // OLRC prints two acts in the title 18 appendix, and refers to their sections by public law.
  const act = unit?.citation === undefined ? reading : parseCitation(unit.citation);
  if (act.kind === 'appendix_act') {
    return lawTarget({
      citation: formatLaw(act.law),
      law: act.law,
      setAside: act.path.length > 0 ? [formatPath(act.path)] : [],
      ...(act.section !== undefined && { section: act.section }),
    });
  }
  if (!unit) {
    // The recovery says what the general guidance says, for this tool.
    const isGeneral =
      reading.kind === 'unparsed' &&
      (reading.reason === 'law' || reading.reason === 'unknown_form');
    const why = isGeneral || answer?.guidance === undefined ? '' : ` ${answer.guidance}`;
    return {
      kind: 'refused',
      reason: 'target_unparsed',
      message: `"${input}" was not read as a section or a law.${why}`,
    };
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

const ALWAYS =
  'Covers references inside the Code only. A range of sections is listed under its first and last section.';

const PUBLIC_LAW = /(\d+)[-\u{2013}](\d+)/gu;

/** Why a law's changes are not in this edition. */
function editionNotice(
  { citation, law }: LawCitation,
  { currentThrough, releasePoint }: ReleaseInfo,
): string | undefined {
  const [, exclusions = ''] = currentThrough.split(/\bexcept\b/i);
  const isLeftOut = [...exclusions.matchAll(PUBLIC_LAW)].some(
    ([, congress, number]) => `${congress}-${number}` === law,
  );
  if (isLeftOut)
    return `${citation} is left out of this release point, so its changes are not here.`;
  const [congress = Number.NaN, number = Number.NaN] = /^\d+-\d+$/.test(law)
    ? law.split('-').map(Number)
    : [];
  const [, lastCongress, lastNumber] = /^(\d+)-(\d+)/.exec(releasePoint) ?? [];
  const isLater =
    congress > Number(lastCongress) ||
    (congress === Number(lastCongress) && number > Number(lastNumber));
  return isLater
    ? `${citation} is later than this release point, so its changes are not here.`
    : undefined;
}

/** Names of the arguments that narrowed the list, and what is there without them. */
function filterNotice(filters: readonly string[], total: number): string | undefined {
  if (filters.length === 0 || total === 0) return;
  const [references, them] = total === 1 ? ['1 reference', 'it'] : [`${total} references`, 'them'];
  const names = filters.join(' and ');
  return `${references} without ${names}. Omit ${filters.length === 1 ? 'it' : 'those'} to see ${them}.`;
}

interface ListState {
  readonly filter: ReferenceFilter;
  /** Arguments that narrow the list. */
  readonly filters: readonly string[];
  readonly index: UsCodeIndex;
  readonly total: number;
}

function sectionNotices(
  { notices, section }: Extract<Target, { readonly kind: 'section' }>,
  { filter, filters, index, total }: ListState,
): string[] {
  const all = [...notices];
  if (section.path !== '') {
    const whole = index.wholeSectionReferenceCount(section, filter);
    if (whole > 0) {
      all.push(
        `${whole} more ${whole === 1 ? 'cites' : 'cite'} § ${section.sectionNumber} as a whole; drop the subdivision to see ${whole === 1 ? 'it' : 'them'}.`,
      );
    }
  }
  if (total === 0 && filters.length > 0) {
    const unfiltered = index.sectionReferenceCounts(section, {}).total;
    all.push(...[filterNotice(filters, unfiltered)].filter((notice) => notice !== undefined));
  }
  return all;
}

function lawNotices(law: LawCitation, { filters, index, total }: ListState): string[] {
  const all: string[] = [];
  if (law.setAside.length > 0) {
    all.push(
      `${law.setAside.join(' and ')} ${law.setAside.length === 1 ? 'was' : 'were'} set aside: a law is matched down to its sections, not its titles or subdivisions.`,
    );
  }
  const edition = editionNotice(law, index.release);
  if (edition !== undefined) all.push(edition);
  if (total > 0) return all;

  const target = toLawTarget(law);
  const filtered = filterNotice(filters, index.lawReferenceCounts(target, {}).total);
  if (filtered !== undefined) return [...all, filtered];
  // Every filter is off here, so that no place that names the law is missed.
  const whole = index.lawReferenceCounts({ law: law.law }, {}).total;
  if (law.section !== undefined && whole > 0) {
    const names = whole === 1 ? '1 place names' : `${whole} places name`;
    all.push(
      `${names} this law, none of them its § ${law.section}. Drop ${['the section', ...filters].join(' and ')} to see them.`,
    );
  } else if (edition === undefined) {
    all.push(
      'Nothing in the Code names this law. A law that was not codified leaves no trace here.',
    );
  }
  return all;
}

const toLawTarget = ({ law, section }: LawCitation): LawReferenceTarget => ({
  law,
  ...(section !== undefined && { section }),
});

/* ------------------------------------ Definition ------------------------------------ */

export const findReferencesTool = tool('uscode_find_references', {
  title: 'uscode_find_references',
  description:
    'Find where the Code cites a section, what a law did to the Code, or where a section of an act is codified. target is a section or subdivision ("47 U.S.C. § 230", "26 USC 501(c)(3)"), a law ("Pub. L. 117-228", "June 6, 1934, ch. 404"), or a section of a law ("Pub. L. 93-112, § 504"). For a section, returns each citing provision with the subdivision that cites it, whether the citation is in the text or a note, and the words around it. For a law, returns the sections whose source credit names it (enacted or amended), the placeholders whose heading names it (repealed), and the text and notes that mention it. Citations OLRC linked are marked link; citations read from the wording are marked wording. Covers the Code only, not regulations or cases.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    target: z
      .string()
      .min(1)
      .describe(
        'A section or subdivision, by citation or key, a law, or a section of a law. A section number that the Code no longer has works too.',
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
      when: 'target is neither one section nor a law',
      recovery:
        'Give a section such as 47 U.S.C. § 230 or a law such as Pub. L. 117-228. For a named act, find its law with uscode_search_sections in: "names", and add the section to that law: "Pub. L. 93-112, § 504".',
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
        'Call uscode_browse_titles with no unit to list titles, then pass a key it returns as within.',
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
      when: 'The first index is being downloaded or built',
      retryable: true,
      recovery:
        'Call the same tool again with the same arguments. Each call waits up to 25 seconds for the index to finish.',
      thrownBy: 'service',
    },
    {
      reason: 'index_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'No index exists and the last attempt to build one failed',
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
      if (reason === 'target_unparsed') throw ctx.fail('target_unparsed', message);
      throw ctx.fail(
        'target_not_citable',
        message,
        hint === undefined ? undefined : { recovery: { hint } },
      );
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
            index.sectionReferenceCounts(target.section, filter),
            index.sectionReferences(target.section, filter, window),
          ]
        : [
            index.lawReferenceCounts(toLawTarget(target.law), filter),
            index.lawReferences(toLawTarget(target.law), filter, window),
          ];

    const { nextOffset, notices } = endPage(page, references.length, counts.total);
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
        ALWAYS,
        ...staleNotices(),
        ...notices,
        ...(scope?.notices ?? []),
        ...(target.kind === 'section'
          ? sectionNotices(target, state)
          : lawNotices(target.law, state)),
      ].join(' '),
    );

    return {
      release: releaseOf(index.release),
      target: target.info,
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

  format: ({ nextOffset, references, release, target }) => {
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
    if (nextOffset !== undefined) lines.push(`Next page: offset ${nextOffset}`, '');
    lines.push(formatRelease(release));
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
