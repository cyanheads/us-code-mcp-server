/**
 * @fileoverview Resolves citations and reads the provisions they name: text or an outline, source
 * credit, and notes.
 * @module mcp-server/tools/definitions/get-section.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline, markdownLink } from '@cyanheads/mcp-ts-core/utils';
import { resolveCitations } from '../../../services/us-code/citation/resolve-citation.js';
import type {
  CitationOutcome,
  ResolvedUnit,
} from '../../../services/us-code/citation/resolved-citation.js';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import type { FootnoteInfo, NoteInfo } from '../../../services/us-code/types.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { formatRelease, ReleaseSchema, releaseOf, staleNotices } from '../shared/release.js';
import {
  AncestorSchema,
  code,
  fenced,
  formatAncestor,
  formatNotice,
  formatUnitFacts,
  formatUnitName,
  unitFields,
} from '../shared/unit-summary.js';

/** Provisions one call returns. With `detail: 'full'` it is one. */
const MAX_PROVISIONS = 25;
/** What a provision's text and selected notes may hold together unless `full` is asked for. */
const MAX_CHARACTERS = 40_000;

const DetailSchema = z.enum(['auto', 'outline', 'full']);

const FootnoteSchema = z
  .object({
    marker: z.string().describe('Marker of the footnote: [^11] in the text calls marker 11.'),
    note: z
      .number()
      .int()
      .optional()
      .describe('Number of the note it belongs to. Absent on a footnote to the provision itself.'),
    text: z.string().describe('Words of the footnote.'),
  })
  .describe('An editorial footnote of OLRC');

const SubdivisionSchema = z.object({
  key: z.string().describe('Key of the subdivision. Pass it in citations to read it alone.'),
  label: z.string().describe('Label from the section down, for example (c)(3).'),
  heading: z.string().optional().describe('Heading as printed.'),
});

const CreditEntrySchema = z
  .object({
    law: z
      .string()
      .optional()
      .describe(
        'Law as printed, for example Pub. L. 111–203 or June 6, 1934, ch. 404. uscode_find_references takes it as target.',
      ),
    provision: z
      .string()
      .optional()
      .describe('Part of the law that made the change, for example title IX, § 922(b), (c).'),
    date: z.string().optional().describe('Date of the law, YYYY-MM-DD.'),
    url: z.string().optional().describe('Official text of the law on govinfo.gov.'),
    statutesAtLarge: z
      .array(z.string().describe('A page, for example 124 Stat. 1848'))
      .describe('Where the law is printed in the Statutes at Large.'),
    statutesAtLargeUrl: z.string().optional().describe('The first of those pages on govinfo.gov.'),
  })
  .describe('One law of the source credit');

const NoteSchema = z
  .object({
    number: z.number().int().describe('Number of the note. Pass it in notes to read it.'),
    topic: z.string().optional().describe('OLRC’s topic, for example amendments. Selects as well.'),
    group: z
      .string()
      .optional()
      .describe('OLRC’s group: editorialNotes, statutoryNotes, execDoc, courtRules.'),
    heading: z.string().optional().describe('Heading as printed.'),
    characters: z.number().int().describe('Length of the note.'),
    text: z.string().optional().describe('The whole note. Present only when it was selected.'),
  })
  .describe('A note under the section or rule');

const UnitSchema = z.object({
  ...unitFields,
  title: z
    .object({
      number: z.string().describe('Title number, with "a" for an appendix: 42, 18a.'),
      name: z.string().describe('Name of the title.'),
      positiveLaw: z
        .boolean()
        .describe(
          'Whether the title has been enacted as law. False on a numbered title means the text is prima facie evidence of the law (1 U.S.C. 204) and the Statutes at Large control. Always false on an appendix, whose court rules and plans have their own authority.',
        ),
    })
    .describe('Title that holds the provision.'),
  location: z.array(AncestorSchema).describe('Enclosing units, title first. Empty for a title.'),
  matchedBy: z
    .enum(['number', 'listed_placeholder', 'range_placeholder', 'key'])
    .describe(
      'How the citation was matched. number: the provision’s own number. listed_placeholder: a placeholder that lists it among others. range_placeholder: a placeholder for a range that includes it. key: by key, identifier, or URL.',
    ),
  subdivision: SubdivisionSchema.optional().describe(
    'Subdivision that text, context, and outline are about. Absent when they are about the whole provision.',
  ),
  context: z
    .array(
      z
        .object({
          label: z.string().describe('Level the words belong to, for example § 501 or (c).'),
          text: z.string().describe('Its own words. A line holding … stands for its parts.'),
        })
        .describe('Words of one level above the subdivision'),
    )
    .optional()
    .describe(
      'For a subdivision, the lead-in and closing words of each level above it, outermost first. They can limit or extend what the subdivision says.',
    ),
  characters: z
    .number()
    .int()
    .describe(
      'Length of the statutory text of the selection, returned or not. 0 when it has none.',
    ),
  text: z
    .string()
    .optional()
    .describe(
      'Statutory text, as OLRC prints it. Absent when the unit has none, with detail outline, and when it is over the size limit.',
    ),
  outline: z
    .array(
      SubdivisionSchema.extend({
        characters: z.number().int().describe('Length of its text.'),
      }).describe('A part directly under the selection'),
    )
    .optional()
    .describe(
      'Parts of the selection, each to be read by its key. Given in place of text when the selection has parts.',
    ),
  footnotes: z
    .array(FootnoteSchema)
    .optional()
    .describe('OLRC’s footnotes to the text and notes returned.'),
  sourceCredit: z
    .string()
    .optional()
    .describe('Source credit as printed: the laws that enacted and amended the section.'),
  sourceCreditLaws: z
    .array(CreditEntrySchema)
    .optional()
    .describe('The laws of the source credit, in OLRC’s order. Absent for a court rule.'),
  pointsTo: z
    .array(
      z
        .object({
          citation: z.string().describe('Provision pointed to.'),
          key: z.string().optional().describe('Its key, when the Code has it today.'),
          from: z
            .enum(['heading', 'codification_note'])
            .describe('Whether OLRC’s heading or its note on the placeholder says so.'),
        })
        .describe('One provision that OLRC points to'),
    )
    .optional()
    .describe('For a placeholder: where OLRC’s own heading or note points.'),
  noteCount: z.number().int().describe('Notes under the section or rule.'),
  notes: z
    .array(NoteSchema)
    .optional()
    .describe(
      'Every note under the section or rule, listed. Absent with detail outline, unless notes asks for some.',
    ),
  unmatchedNotes: z
    .array(z.string().describe('A value as given'))
    .optional()
    .describe('Values of notes that matched no note here.'),
});

type Footnote = z.infer<typeof FootnoteSchema>;
type Unit = z.infer<typeof UnitSchema>;

/* ------------------------------------ Reading ------------------------------------ */

interface ReadRequest {
  readonly detail: z.infer<typeof DetailSchema>;
  /** Whether the call returns nothing else, so that a part without smaller ones can be whole. */
  readonly isOnly: boolean;
  /** Note selectors as given, by their lower-case form. */
  readonly noteSelectors: ReadonlyMap<string, string>;
  readonly outcome: CitationOutcome;
}

interface ReadResult {
  readonly guidance: readonly string[];
  readonly unit: Unit;
}

const footnotesOf = (footnotes: readonly FootnoteInfo[], note?: number): Footnote[] =>
  footnotes.map(({ marker, text }) => ({ marker, ...(note !== undefined && { note }), text }));

function isSelected({ number, topic }: NoteInfo, selectors: ReadonlyMap<string, string>): boolean {
  return (
    selectors.has('all') ||
    selectors.has(String(number)) ||
    (topic !== undefined && selectors.has(topic.toLowerCase()))
  );
}

/** What stands for the text: itself, its parts, or only its length. */
function presentText(
  characters: number,
  hasParts: boolean,
  { detail, isOnly, outcome }: ReadRequest,
): 'nothing' | 'outline' | 'text' {
  const instead = hasParts ? 'outline' : 'nothing';
  if (detail === 'outline' || characters === 0) return instead;
  if (outcome === 'subdivision_not_found' && hasParts) return 'outline';
  const fits = detail === 'full' || characters <= MAX_CHARACTERS || (isOnly && !hasParts);
  return fits ? 'text' : instead;
}

/** Lists a unit's notes, the selected ones with their text as far as `budget` goes. */
function readNotes(
  index: UsCodeIndex,
  unitId: number,
  name: string,
  budget: number,
  { detail, isOnly, noteSelectors }: ReadRequest,
): Pick<ReadResult, 'guidance'> &
  Pick<Unit, 'noteCount' | 'notes' | 'unmatchedNotes'> & {
    readonly footnotes: readonly Footnote[];
  } {
  const footnotes: Footnote[] = [];
  const listed = index.notes(unitId);
  const selected = new Set(listed.filter((note) => isSelected(note, noteSelectors)));
  const isWhole = detail === 'full' || (isOnly && selected.size === 1);
  const left: NoteInfo[] = [];
  let room = budget;
  const notes = listed.map((note) => {
    const { characters, group, heading, id, number, topic } = note;
    const entry = {
      number,
      ...(topic !== undefined && { topic }),
      ...(group !== undefined && { group }),
      ...(heading !== undefined && { heading }),
      characters,
    };
    if (!selected.has(note)) return entry;
    if (!isWhole && characters > room) {
      left.push(note);
      return entry;
    }
    room -= characters;
    const content = index.noteContent(id);
    footnotes.push(...footnotesOf(content?.footnotes ?? [], number));
    return { ...entry, text: content?.text ?? '' };
  });

  const guidance: string[] = [];
  const crowdedOut = left.filter(({ characters }) => characters <= MAX_CHARACTERS);
  if (crowdedOut.length > 0) {
    const numbers = crowdedOut.map(({ number }) => number).join(', ');
    guidance.push(
      `Selected notes without text on ${name} did not fit in this answer: ${numbers}. Select fewer by number.`,
    );
  }
  for (const { characters, number } of left) {
    if (characters <= MAX_CHARACTERS) continue;
    guidance.push(
      `Note ${number} on ${name} has ${characters} characters. Request it alone, with this citation only and notes: ["${number}"].`,
    );
  }
  const present = new Set(
    listed.flatMap(({ number, topic }) => [String(number), topic?.toLowerCase()]),
  );
  const unmatched = [...noteSelectors].flatMap(([selector, asGiven]) =>
    selector === 'all' || present.has(selector) ? [] : [asGiven],
  );
  const isListed = detail !== 'outline' || noteSelectors.size > 0;
  return {
    footnotes,
    guidance,
    noteCount: notes.length,
    ...(isListed && { notes }),
    ...(unmatched.length > 0 && { unmatchedNotes: unmatched }),
  };
}

function readUnit(index: UsCodeIndex, resolved: ResolvedUnit, request: ReadRequest): ReadResult {
  const { matchedBy, subdivision, unit } = resolved;
  const { detail } = request;
  const summary = index.summary(unit.id);
  const title = index.title(unit.title);
  if (!summary || !title) throw new Error(`The index has no summary of ${unit.key}.`);

  const text =
    subdivision === undefined
      ? index.text(unit.id)
      : index.subdivisionText(unit.id, subdivision.index);
  const parts = index.subdivisions(unit.id, subdivision?.index);
  const shown = presentText(text.length, parts.length > 0, request);
  const name = `${summary.citation ?? summary.key}${subdivision?.label ?? ''}`;

  const guidance: string[] = [];
  if (shown === 'nothing' && detail !== 'outline' && text.length > 0) {
    guidance.push(
      `${name} has ${text.length} characters and no smaller part. Request it alone to read it.`,
    );
  }

  const isRead = detail !== 'outline';
  const context =
    isRead && subdivision !== undefined ? index.context(unit.id, subdivision.index) : [];
  const words = [...(shown === 'text' ? [text] : []), ...context.map((level) => level.text)];
  const textFootnotes = isRead
    ? index
        .footnotes(unit.id)
        .filter(
          ({ marker }) =>
            (shown === 'text' && subdivision === undefined) ||
            words.some((passage) => passage.includes(`[^${marker}]`)),
        )
    : [];
  const sourceCredit = isRead ? index.sourceCredit(unit.id) : undefined;
  const pointsTo = index.pointsTo(unit.id);
  const budget = Math.max(0, MAX_CHARACTERS - (shown === 'text' ? text.length : 0));
  const {
    footnotes: noteFootnotes,
    guidance: noteGuidance,
    ...notes
  } = readNotes(index, unit.id, summary.citation ?? summary.key, budget, request);

  const footnotes = [...footnotesOf(textFootnotes), ...noteFootnotes];

  return {
    guidance: [...guidance, ...noteGuidance],
    unit: {
      key: summary.key,
      kind: summary.kind,
      ...(summary.citation !== undefined && { citation: summary.citation }),
      heading: summary.heading,
      status: summary.status,
      ...(summary.sourceUrl !== undefined && { sourceUrl: summary.sourceUrl }),
      title: { ...title },
      location: summary.ancestors.map((ancestor) => ({ ...ancestor })),
      matchedBy,
      ...(subdivision !== undefined && {
        subdivision: {
          key: subdivision.key,
          label: subdivision.label,
          ...(subdivision.heading !== undefined && { heading: subdivision.heading }),
        },
      }),
      ...(context.length > 0 && { context: context.map((level) => ({ ...level })) }),
      characters: text.length,
      ...(shown === 'text' && { text }),
      ...(shown === 'outline' && {
        outline: parts.map(({ characters, heading, key, label }) => ({
          key,
          label,
          ...(heading !== undefined && { heading }),
          characters,
        })),
      }),
      ...(footnotes.length > 0 && { footnotes }),
      ...(sourceCredit !== undefined && { sourceCredit: sourceCredit.text }),
      ...(sourceCredit?.entries.length && {
        sourceCreditLaws: sourceCredit.entries.map(({ statutesAtLarge, ...entry }) => {
          const firstUrl = statutesAtLarge[0]?.url;
          return {
            ...entry,
            statutesAtLarge: statutesAtLarge.map(({ citation }) => citation),
            ...(firstUrl !== undefined && { statutesAtLargeUrl: firstUrl }),
          };
        }),
      }),
      ...(pointsTo.length > 0 && { pointsTo: pointsTo.map((target) => ({ ...target })) }),
      ...notes,
    },
  };
}

/* ------------------------------------ Markdown ------------------------------------ */

function formatFootnotes(footnotes: readonly Footnote[] | undefined): string[] {
  return (footnotes ?? []).flatMap(({ marker, note, text }) => [
    `Footnote ${escapeMarkdownInline(marker)}${note === undefined ? '' : ` of note ${note}`}:`,
    fenced(text),
  ]);
}

/** Joins the facts that are there. */
function facts(...parts: readonly (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join(' · ');
}

const escaped = (text: string | undefined) =>
  text === undefined ? undefined : escapeMarkdownInline(text);

function formatCredit(text: string, laws: Unit['sourceCreditLaws']): string[] {
  return [
    '**Source credit**',
    fenced(text),
    ...(laws ?? []).map(
      ({ date, law, provision, statutesAtLarge, statutesAtLargeUrl, url }) =>
        `- ${facts(
          escaped(law),
          escaped(provision),
          escaped(date),
          url === undefined ? undefined : markdownLink('text of the law', url),
          ...statutesAtLarge.map(escapeMarkdownInline),
          statutesAtLargeUrl === undefined
            ? undefined
            : markdownLink('first page', statutesAtLargeUrl),
        )}`,
    ),
  ];
}

function formatNotes({
  noteCount,
  notes = [],
  unmatchedNotes,
}: Pick<Unit, 'noteCount' | 'notes' | 'unmatchedNotes'>): string[] {
  const lines = [`**Notes** (${noteCount})`];
  for (const { characters, group, heading, number, text, topic } of notes) {
    const about = facts(
      escaped(topic),
      escaped(group),
      escaped(heading),
      `${characters} characters`,
    );
    lines.push(`- Note ${number} · ${about}`);
    if (text !== undefined) lines.push(fenced(text));
  }
  if (unmatchedNotes) {
    lines.push('', `No note matches ${unmatchedNotes.map(code).join(', ')}.`);
  }
  return lines;
}

function formatUnit(unit: Unit): string[] {
  const { characters, context, outline, subdivision, text, title } = unit;
  const law = `positive law: ${title.positiveLaw}`;
  const lines = [
    `### ${formatUnitName(unit)}`,
    `${formatUnitFacts(unit)} · matched by ${unit.matchedBy}`,
    '',
    `Title ${escapeMarkdownInline(title.number)}, ${escapeMarkdownInline(title.name)} (${law})`,
  ];
  if (unit.location.length > 0) {
    lines.push('', 'In:', ...unit.location.map((ancestor) => `- ${formatAncestor(ancestor)}`));
  }
  if (subdivision) {
    lines.push('', `Subdivision ${formatPart(subdivision)}`);
  }
  for (const level of context ?? []) {
    lines.push('', `Words of ${escapeMarkdownInline(level.label)} around it:`, fenced(level.text));
  }
  lines.push('', `**Text** (${characters} characters)`);
  if (text !== undefined) lines.push(fenced(text));
  if (outline) {
    lines.push(
      'Outline:',
      ...outline.map((part) => `- ${formatPart(part)}, ${part.characters} characters`),
    );
  }
  if (unit.sourceCredit !== undefined) {
    lines.push('', ...formatCredit(unit.sourceCredit, unit.sourceCreditLaws));
  }
  if (unit.pointsTo) {
    lines.push(
      '',
      '**Points to**',
      ...unit.pointsTo.map(({ citation, from, key }) => {
        const address = key === undefined ? '' : ` (${code(key)})`;
        return `- ${escapeMarkdownInline(citation)}${address}, from ${from}`;
      }),
    );
  }
  lines.push('', ...formatNotes(unit));
  if (unit.footnotes) lines.push('', '**Footnotes**', ...formatFootnotes(unit.footnotes));
  return lines;
}

/** `(c)(3) Heading (key)` */
function formatPart({ heading, key, label }: NonNullable<Unit['subdivision']>): string {
  const name = heading === undefined ? label : `${label} ${heading}`;
  return `${escapeMarkdownInline(name)} (${code(key)})`;
}

/* ------------------------------------ Definition ------------------------------------ */

export const getSectionTool = tool('uscode_get_section', {
  title: 'uscode_get_section',
  description:
    'Read provisions of the United States Code by citation: text, source credit, and notes. Accepts forms such as "42 U.S.C. § 1983", "26 USC 501(c)(3)", "section 552(a) of title 5", "42 U.S.C. §§ 1981-1983", "Fed. R. Civ. P. 12(b)(6)", "18 U.S.C. App. 3 § 4", a uscode.house.gov URL, or a key returned by another tool. Repealed, transferred, and omitted sections resolve to their placeholder and what it points to. A citation that names two provisions returns both. A provision over 40,000 characters returns an outline whose keys can be passed back. Notes (amendments, effective dates, short titles, prior text) are listed by number and topic, and returned in full when selected with notes.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    citations: z
      .array(z.string().min(1).describe('One citation, key, or URL'))
      .min(1)
      .max(200)
      .describe(
        'Citations, keys, or statute URLs. One call returns up to 25 provisions, or answers up to 200 citations; the rest come back in deferred.',
      ),
    detail: DetailSchema.default('auto').describe(
      'auto: text inline up to 40,000 characters per provision, an outline above that. outline: structure, status, and the number of notes, for checking that citations exist. full: the whole text and every selected note whatever the size, one provision per call.',
    ),
    notes: z
      .array(z.string().describe('"all", a topic in any case, or a number'))
      .default([])
      .describe(
        'Notes to return in full: "all", note numbers from a previous answer, or topics such as amendments, effectiveDate, effectiveDateOfAmendment, shortTitleOfAmendment, codification, priorProvisions, or miscellaneous. An effective date can be under either of its two topics. Omitted, notes are only listed, and with detail outline only counted.',
      ),
  }),

  output: z.object({
    release: ReleaseSchema,
    results: z
      .array(
        z
          .object({
            input: z
              .string()
              .describe(
                'The citation this entry answers. A list or range yields one entry per provision.',
              ),
            outcome: z
              .enum([
                'found',
                'ambiguous',
                'enclosing_provision',
                'subdivision_not_found',
                'not_found',
                'unparsed',
              ])
              .describe(
                'found: one provision. ambiguous: the citation names more than one, all returned. enclosing_provision: the label is printed inside the returned provision, where OLRC does not mark it separately. subdivision_not_found: the section exists and the label does not; the closest level that exists is returned. not_found: no such unit. unparsed: not read as a citation.',
              ),
            guidance: z
              .string()
              .optional()
              .describe(
                'What to do next when the outcome is not found, or something about the citation was set aside or left out.',
              ),
            units: z
              .array(UnitSchema.describe('One provision'))
              .describe('Provisions returned. Empty for not_found and unparsed.'),
          })
          .describe('Answer to one citation'),
      )
      .describe('One entry per cited provision, in input order.'),
    deferred: z
      .array(z.string().describe('A citation or key'))
      .describe(
        'Citations not processed in this call. Pass them as citations in the next one. The unread part of a range stays one range.',
      ),
  }),

  enrichment: {
    notice: z
      .string()
      .optional()
      .describe('Present when the index has not been checked for a newer release point lately.'),
  },
  enrichmentTrailer: { notice: { render: (notice) => formatNotice(notice ?? '') } },

  errors: [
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

  async handler({ citations, detail, notes }, ctx) {
    const index = await getIndexManager().acquire(ctx.signal);
    const { deferred, results } = resolveCitations(
      citations,
      index,
      detail === 'full' ? 1 : MAX_PROVISIONS,
    );
    const isOnly = results.reduce((total, { units }) => total + units.length, 0) === 1;
    const noteSelectors = new Map(
      notes.flatMap((given) => {
        const selector = given.trim();
        return selector === '' ? [] : [[selector.toLowerCase(), selector] as const];
      }),
    );

    const notices = staleNotices();
    if (notices.length > 0) ctx.enrich.notice(notices.join(' '));
    return {
      release: releaseOf(index.release),
      results: results.map(({ guidance, input, outcome, units }) => {
        const read = units.map((unit) =>
          readUnit(index, unit, { detail, isOnly, noteSelectors, outcome }),
        );
        const lines = [
          ...(guidance === undefined ? [] : [guidance]),
          ...read.flatMap((result) => result.guidance),
        ];
        return {
          input,
          outcome,
          ...(lines.length > 0 && { guidance: lines.join(' ') }),
          units: read.map(({ unit }) => unit),
        };
      }),
      deferred: [...deferred],
    };
  },

  format: ({ deferred, release, results }) => {
    const lines: string[] = [];
    for (const { guidance, input, outcome, units } of results) {
      lines.push(`## ${outcome}`, `Citation: ${escapeMarkdownInline(input)}`, '');
      if (guidance !== undefined) lines.push('**Guidance**', fenced(guidance), '');
      for (const unit of units) lines.push(...formatUnit(unit), '');
    }
    if (deferred.length > 0) {
      lines.push(
        '**Deferred**: pass these as citations in the next call.',
        ...deferred.map((citation) => `- ${code(citation)}`),
        '',
      );
    }
    lines.push(formatRelease(release));
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
