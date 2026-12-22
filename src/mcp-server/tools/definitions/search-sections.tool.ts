/**
 * @fileoverview Searches statutory text, OLRC's notes, or the names of laws.
 * @module mcp-server/tools/definitions/search-sections.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { parseCitation } from '../../../services/us-code/citation/parse-citation.js';
import { parseLawCitation } from '../../../services/us-code/citation/parse-law-citation.js';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import { translateQuery } from '../../../services/us-code/search-query.js';
import type { SearchCorpus } from '../../../services/us-code/types.js';
import {
  clampLimit,
  endPage,
  formatNextOffset,
  limitField,
  nextOffsetField,
  offsetField,
} from '../shared/limits.js';
import { formatRelease, ReleaseSchema, releaseOf, staleNotices } from '../shared/release.js';
import { readScope, type Scope, withinField } from '../shared/scope.js';
import {
  fenced,
  formatNoteReference,
  formatNotice,
  formatUnitRow,
  NoteReferenceSchema,
  toUnitRow,
  unitRowFields,
} from '../shared/unit-summary.js';

const DEFAULT_ROWS = 10;
/** Fewer than the other lists return, since the whole text of every hit is read for its snippet. */
const MAX_ROWS = 500;

const CORPORA = ['text', 'notes', 'names'] as const satisfies readonly SearchCorpus[];

/** What one row of a corpus is, for a sentence. */
const ROW_NOUNS = {
  text: 'provision',
  notes: 'note',
  names: 'name',
} satisfies Record<SearchCorpus, string>;

const HitSchema = z
  .object({
    ...unitRowFields,
    positiveLaw: z
      .boolean()
      .describe(
        'Whether the title has been enacted as law. False on a numbered title means the text is prima facie evidence of the law (1 U.S.C. 204). Always false on an appendix, whose court rules and plans have their own authority.',
      ),
    snippet: z
      .string()
      .optional()
      .describe('Words around the matches, each match between « and ». Absent for names.'),
    note: NoteReferenceSchema.optional().describe(
      'Note that matched, or that gives the name. Read it with uscode_get_section, key in citations and number in notes.',
    ),
    name: z.string().optional().describe('For names: name of the law as printed.'),
    law: z
      .string()
      .optional()
      .describe(
        'For names: law that OLRC credits with the name, for example Pub. L. 117–228. uscode_find_references takes it as target. For an old act named later it is the naming law.',
      ),
  })
  .describe('A match');

type MatchCounts = Record<SearchCorpus, number>;

interface SearchOutcome {
  readonly corpus: SearchCorpus;
  /** Whether a hit gives a law. */
  readonly givesLaw: boolean;
  readonly matches: MatchCounts;
  readonly offset: number;
  readonly query: string;
  readonly requiredCount: number;
  readonly scope: Scope | undefined;
  readonly topics: readonly string[];
}

/** Why nothing matched, and what to change. */
function emptyNotices({ corpus, matches, requiredCount, scope, topics }: SearchOutcome): string[] {
  const notices: string[] = [];
  const others = CORPORA.filter((other) => other !== corpus && matches[other] > 0);
  if (others.length > 0) {
    const where = others.map(
      (other) => `${matches[other]} in ${other}; call again with in: "${other}".`,
    );
    const limits = matches[corpus] > 0 ? ' with these topics' : '';
    notices.push(`No matches in ${corpus}${limits}.`, ...where);
  }
  if (requiredCount > 1) {
    notices.push(
      `No ${ROW_NOUNS[corpus]} searched matches the whole query. Remove a word or join alternatives with OR.`,
    );
  }
  if (scope) {
    notices.push(`Only ${scope.name} was searched. Omit within to search the whole Code.`);
  }
  if (topics.length > 0) {
    notices.push(
      `Only notes with topic ${topics.join(', ')} were searched. A topic is spelled in full: amendments, not amendment. Omit note_topics to search every note.`,
    );
  }
  if (notices.length === 0) {
    notices.push('Nothing in the Code matches. Try other words, or the official name of the law.');
  }
  return notices;
}

/** What to call next, from what the query is and what it found. */
function nextStepNotices(
  { corpus, givesLaw, matches, offset, query }: SearchOutcome,
  total: number,
): string[] {
  const notices: string[] = [];
  // An empty answer has said already where the query matches.
  if (total > 0 && corpus !== 'names' && matches.names > 0) {
    const names =
      matches.names === 1 ? '1 name of a law matches' : `${matches.names} names of laws match`;
    notices.push(`${names}. Call again with in: "names" to find the law itself.`);
  }
  if (givesLaw && offset === 0) {
    notices.push(
      'To list what a law changed, call uscode_find_references with its law value. Add a section number to find where that section is codified.',
    );
  }
  const citation = query.replaceAll('"', '').trim();
  if (parseCitation(query).kind !== 'unparsed') {
    notices.push(`This reads as a citation. Call uscode_get_section with "${citation}".`);
  }
  if (parseLawCitation(query)) {
    notices.push(
      `To list the sections this law enacted, amended, or repealed, call uscode_find_references with "${citation}".`,
    );
  }
  return notices;
}

export const searchSectionsTool = tool('uscode_search_sections', {
  title: 'uscode_search_sections',
  description:
    'Search the United States Code. in: "names" finds a law by its name, such as "Clean Air Act", and returns the section that prints the name, with the public law or act behind it where OLRC credits one. in: "text" searches section headings and statutory text. in: "notes" searches OLRC\'s notes: amendment history, effective dates, prior wording, and uncodified provisions. All words must appear; OR between two words accepts either; use "quotes" for a phrase, a leading minus or NOT to exclude, and a trailing * for a prefix. Word endings are matched loosely. Scope with within, for example "Title 42" or "42 U.S.C. ch. 21". Results are ordered by BM25 relevance, with headings weighted four times the text.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .min(1)
      .describe(
        'Words to find, for example "retaliation" OR whistleblower -military. For a law, its name with in: "names".',
      ),
    in: z
      .enum(CORPORA)
      .default('text')
      .describe(
        'What to search. text: section headings and statutory text, without repealed and other placeholders. notes: OLRC’s notes. names: names of laws. The answer counts matches in all three.',
      ),
    within: withinField(),
    note_topics: z
      .array(z.string().describe('A topic, in any case'))
      .default([])
      .describe(
        'With in: "notes", only notes with one of the given topics. Common ones: amendments, effectiveDate, effectiveDateOfAmendment, shortTitleOfAmendment, priorProvisions, historicalAndRevision, codification, removalDescription, referencesInText, transferOfFunctions, executiveOrder, and miscellaneous, which holds most uncodified provisions.',
      ),
    limit: limitField(DEFAULT_ROWS, MAX_ROWS),
    offset: offsetField(),
  }),

  output: z.object({
    release: ReleaseSchema,
    hits: z.array(HitSchema).describe('Matches, best first. In notes, one per matching note.'),
    nextOffset: nextOffsetField(),
  }),

  enrichment: {
    totalCount: z.number().int().describe('Matches in the part searched, on all pages.'),
    effectiveQuery: z.string().describe('The query as it was read.'),
    matches: z
      .object({
        text: z.number().int().describe('Matches in statutory text.'),
        notes: z.number().int().describe('Matches in notes of every topic.'),
        names: z.number().int().describe('Matches in names of laws.'),
      })
      .describe('Matches of the same query in each part, inside within.'),
    notice: z.string().optional().describe('What to change or call next.'),
  },
  enrichmentTrailer: {
    matches: {
      render: ({ names, notes, text }) =>
        `Matches: ${text} in text, ${notes} in notes, ${names} in names`,
    },
    notice: { render: (notice) => formatNotice(notice ?? '') },
  },

  errors: [
    {
      reason: 'invalid_query',
      code: JsonRpcErrorCode.ValidationError,
      when: 'No searchable word, a prefix under three characters, too many terms (over 50, or over 10 with a *), or over 100 words with those in phrases and those a prefix stands for',
      recovery:
        'Give 1 to 50 words to match, at most 10 of them with a * after three or more letters, or call uscode_browse_titles to look through a title.',
      thrownBy: 'service',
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
      recovery: 'Ask for 500 rows or fewer and continue with offset.',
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

  async handler({ in: corpus, limit, note_topics, offset, query, within }, ctx) {
    const page = { cap: MAX_ROWS, limit, offset };
    const rows = clampLimit(page, 'uscode_search_sections', ctx);
    const index = await getIndexManager().acquire(ctx.signal);
    const scope = readScope(within, index);
    const { effectiveQuery, match, requiredCount } = translateQuery(query, index);

    const givenTopics = note_topics.map((topic) => topic.trim()).filter((topic) => topic !== '');
    const topics = corpus === 'notes' ? givenTopics : [];
    const everyNote = { match, ...(scope && { within: scope.units }) };
    const request = { ...everyNote, noteTopics: topics };
    const matches = {
      text: index.searchCount('text', everyNote),
      notes: index.searchCount('notes', everyNote),
      names: index.searchCount('names', everyNote),
    };
    const total = topics.length > 0 ? index.searchCount(corpus, request) : matches[corpus];
    const hits = total === 0 ? [] : index.search(corpus, request, { limit: rows, offset });

    ctx.enrich.total(total);
    ctx.enrich.echo(effectiveQuery);
    ctx.enrich({ matches });
    const { nextOffset, notices } = endPage(page, hits.length, total);
    const outcome: SearchOutcome = {
      corpus,
      givesLaw: hits.some(({ law }) => law !== undefined),
      matches,
      offset,
      query,
      requiredCount,
      scope,
      topics,
    };
    const all = [
      ...staleNotices(),
      ...notices,
      ...(scope?.notices ?? []),
      ...(givenTopics.length > topics.length
        ? ['note_topics applies to in: "notes" only and was set aside.']
        : []),
      ...(total === 0 ? emptyNotices(outcome) : []),
      ...nextStepNotices(outcome, total),
    ];
    if (all.length > 0) ctx.enrich.notice(all.join(' '));

    return {
      release: releaseOf(index.release),
      hits: hits.map(({ law, name, note, snippet, unit }) => ({
        ...toUnitRow(unit),
        positiveLaw: unit.positiveLaw,
        ...(snippet !== undefined && { snippet }),
        ...(note !== undefined && { note: { ...note } }),
        ...(name !== undefined && { name }),
        ...(law !== undefined && { law }),
      })),
      ...(nextOffset !== undefined && { nextOffset }),
    };
  },

  format: ({ hits, nextOffset, release }) => {
    const lines: string[] = [];
    for (const hit of hits) {
      const { law, name, note, positiveLaw, snippet } = hit;
      lines.push(...formatUnitRow(hit), `Positive law: ${positiveLaw}`);
      if (name !== undefined) {
        const source = law === undefined ? '' : ` · law ${escapeMarkdownInline(law)}`;
        lines.push(`Name: ${escapeMarkdownInline(name)}${source}`);
      } else if (law !== undefined) lines.push(`Law ${escapeMarkdownInline(law)}`);
      if (note) lines.push(`In ${formatNoteReference(note)}`);
      if (snippet !== undefined) lines.push(fenced(snippet));
      lines.push('');
    }
    lines.push(...formatNextOffset(nextOffset), formatRelease(release));
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
