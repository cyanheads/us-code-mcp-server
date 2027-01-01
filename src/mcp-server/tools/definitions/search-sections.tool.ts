/**
 * @fileoverview Searches statutory text, OLRC's notes, or the names of laws.
 * @module mcp-server/tools/definitions/search-sections.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { parseCitation } from '../../../services/us-code/citation/parse-citation.js';
import { parseLawCitation } from '../../../services/us-code/citation/parse-law-citation.js';
import {
  citesSectionOfAct,
  type NameLookup,
  parseNamedLaw,
} from '../../../services/us-code/citation/parse-named-law.js';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import {
  matchesWithoutMarks,
  type NameIndex,
  type NameReading,
  readName,
  translateName,
} from '../../../services/us-code/name-query.js';
import { MAX_DEPTH, type ParsedQuery, parseQuery } from '../../../services/us-code/query-syntax.js';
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
import { popularNameNotice } from '../shared/named-target.js';
import { type GivenTopics, readTopics } from '../shared/note-topics.js';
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
        'For names: law that has the name, for example Pub. L. 117–228. uscode_find_references takes it as target. Absent where OLRC gives no law with the name.',
      ),
  })
  .describe('A match');

type MatchCounts = Record<SearchCorpus, number>;

/** What the query is a citation of. */
interface CitedByQuery {
  /** A section of an act, by the name of the act. */
  readonly actSection: boolean;
  readonly code: boolean;
  readonly law: boolean;
}

function readCitation(query: string, names: NameLookup): CitedByQuery {
  const code = parseCitation(query).kind !== 'unparsed';
  const law = parseLawCitation(query) !== undefined;
  const named = code || law ? undefined : parseNamedLaw(query);
  return { actSection: named !== undefined && citesSectionOfAct(named, names), code, law };
}

interface SearchOutcome {
  readonly cites: CitedByQuery;
  readonly corpus: SearchCorpus;
  /** Whether a hit gives a law. */
  readonly givesLaw: boolean;
  readonly hasQuotedPhrase: boolean;
  readonly matches: MatchCounts;
  /** Whether no name matches, and one would without the quotation marks of the query. */
  readonly mustDropMarks: boolean;
  readonly offset: number;
  readonly query: string;
  readonly requiredCount: number;
  readonly scope: Scope | undefined;
  /** Absent when notes of every topic count. */
  readonly topics: GivenTopics | undefined;
}

interface QueryReading {
  /** Whether an `or` or `not` is a word of what was asked for: a heading, a name, or a citation. */
  readonly keepsWords: boolean;
  readonly parsed: ParsedQuery;
  /** The year left out of a name. */
  readonly yearLeftOut: string | undefined;
}

/** What of the query was not searched as it was written, or perhaps not as it was meant. */
function readingNotices(
  { keepsWords, parsed, yearLeftOut }: QueryReading,
  hasRows: boolean,
): string[] {
  const notices: string[] = [];
  if (parsed.hasDeepGroups) {
    notices.push(
      `Parentheses more than ${MAX_DEPTH} deep were left out, and the words in them are not grouped.`,
    );
  }
  if (parsed.hasLoneMark) notices.push('A quotation mark without a partner was left out.');
  if (!keepsWords && parsed.operatorWords.has('or')) {
    notices.push(
      '"or" was searched as a word. Write OR to accept either side, with parentheses around a side of several words.',
    );
  }
  if (!keepsWords && parsed.operatorWords.has('not')) {
    notices.push('"not" was searched as a word. Write NOT or a leading minus to exclude.');
  }
  if (yearLeftOut !== undefined) {
    notices.push(`No name matches with the year ${yearLeftOut}, so it was left out.`);
    if (hasRows) notices.push('These can be laws of another year.');
  }
  return notices;
}

/** Why nothing matched, and what to change. */
function emptyNotices(outcome: SearchOutcome): string[] {
  const { corpus, hasQuotedPhrase, matches, mustDropMarks, requiredCount, scope, topics } = outcome;
  const notices: string[] = [];
  const others = CORPORA.filter((other) => other !== corpus && matches[other] > 0);
  if (others.length > 0) {
    const where = others.map(
      (other) => `${matches[other]} in ${other}; call again with in: "${other}".`,
    );
    const limits = matches[corpus] > 0 ? ' with these topics' : '';
    notices.push(`No matches in ${corpus}${limits}.`, ...where);
    // `HIPAA` is in the text, which is not where the law is found.
    if (corpus === 'names' && requiredCount === 1 && !hasQuotedPhrase) {
      notices.push('Few acronyms are among the names: to find a law, give its full name.');
    }
  }
  // With no topic that a note has, nothing was searched, and no other change can help.
  if (topics?.known.length === 0) return notices;
  if (mustDropMarks) {
    notices.push('Words in quotation marks must match as they stand. Send the name without them.');
  } else if (requiredCount > 1) {
    notices.push(
      `No ${ROW_NOUNS[corpus]} searched matches the whole query. Remove a word or join alternatives with OR.`,
    );
  }
  if (scope) {
    const verb = scope.units.length > 1 ? 'were' : 'was';
    notices.push(`Only ${scope.name} ${verb} searched. Omit within to search the whole Code.`);
  }
  if (topics) {
    notices.push(
      `Only notes with topic ${topics.known.join(', ')} were searched. Omit note_topics to search every note.`,
    );
  }
  if (notices.length === 0) {
    notices.push('Nothing in the Code matches. Try other words, or the official name of the law.');
  }
  return notices;
}

/** Names the given topics that no note has. A guess at the closest one is often another topic. */
function topicNotices(topics: GivenTopics | undefined, published: readonly string[]): string[] {
  if (!topics?.unknown.length) return [];
  return [
    `No note in the Code has the topic ${topics.unknown.join(' or ')}. OLRC's topics: ${published.join(', ')}.`,
  ];
}

/** What to call next, from what the query is and what it found. */
function nextStepNotices(
  { cites, corpus, givesLaw, matches, offset, query }: SearchOutcome,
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
  if (cites.code) {
    notices.push(`This reads as a citation. Call uscode_get_section with "${citation}".`);
  }
  if (cites.law) {
    notices.push(
      `To list the sections this law enacted, amended, or repealed, call uscode_find_references with "${citation}".`,
    );
  }
  if (cites.actSection) {
    notices.push(
      `This names a section of an act. To find where it is codified, call uscode_find_references with "${citation}".`,
    );
  }
  return notices;
}

export const searchSectionsTool = tool('uscode_search_sections', {
  title: 'uscode_search_sections',
  description:
    'Search the United States Code. in: "names" finds a law by its name, such as "Clean Air Act", and returns the section or other unit that prints the name, with the public law or act behind it where OLRC credits one. in: "text" searches section headings and statutory text. in: "notes" searches OLRC\'s notes: amendment history, effective dates, prior wording, and uncodified provisions. All words must appear; OR between two words accepts either; use "quotes" for a phrase, parentheses to group, as in marriage OR (civil action), a leading minus or NOT to exclude a word or a group, and a trailing * for a prefix. OR and NOT are operators in upper case only. Word endings are matched loosely. Scope with within, for example "Title 42" or "42 U.S.C. ch. 21". Results are ordered by BM25 relevance, with headings weighted four times the text. In text, provisions whose heading is exactly the query come first; letter case and punctuation do not count.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .min(1)
      .describe(
        'Words to find, for example whistleblower OR (retaliation employee) -military. Unquoted positive words also match joined hyphenated spellings and possessives by their base word. Quote a phrase for adjacency. With in: "names", a leading article and an unmatched final year can be left out. The notice can give additional targets from the OLRC Popular Name Table.',
      ),
    in: z
      .enum(CORPORA)
      .default('text')
      .describe(
        'What to search. text: section headings and statutory text, without repealed and other placeholders. notes: OLRC’s notes. names: names of laws. The answer counts matches in all three.',
      ),
    within: withinField(),
    note_topics: z
      .array(
        z
          .string()
          .describe(
            'A topic, for example effectiveDate. Letter case, spaces, _, -, and a closing s do not count.',
          ),
      )
      .default([])
      .describe(
        'With in: "notes", only notes with one of the given topics. Common ones: amendments, effectiveDate, effectiveDateOfAmendment, shortTitleOfAmendment, priorProvisions, historicalAndRevision, codification, removalDescription, referencesInText, transferOfFunctions, executiveOrder, terminationDate, prospectiveAmendment, which tells of changes that the text does not show, and miscellaneous, which holds most uncodified provisions and the notes on adjusted dollar amounts. A topic that no note has is named in notice, with a list of all topics.',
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
    effectiveQuery: z
      .string()
      .describe('The query as it was searched. Sent again, it finds the same rows.'),
    matches: z
      .object({
        text: z.number().int().describe('Matches in statutory text.'),
        notes: z.number().int().describe('Matches in notes of every topic.'),
        names: z
          .number()
          .int()
          .describe('Matches in names of laws, an article in front of the query left out.'),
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
      when: 'No searchable word, a prefix under three characters, too many terms (over 50, or over 10 with a *), over 100 words with those in phrases and those a prefix stands for, or over 1,000 words with repeats',
      recovery:
        'Give 1 to 50 words to match, at most 10 of them with a * after three or more letters, or call uscode_browse_titles to look through a title.',
      thrownBy: 'service',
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
      recovery: 'Ask for 500 rows or fewer and continue with offset.',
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

  async handler({ in: corpus, limit, note_topics, offset, query, within }, ctx) {
    const page = { cap: MAX_ROWS, limit, offset };
    const rows = clampLimit(page, 'uscode_search_sections', ctx);
    const index = await getIndexManager().acquire(ctx.signal);
    const scope = readScope(within, index);
    const { words } = index.search;
    const inScope = scope && { within: scope.units };
    const names: NameIndex = {
      words,
      count: (match, part) =>
        index.search.count('names', { match, ...(part === 'searched' && inScope) }),
    };
    const name: NameReading =
      corpus === 'names' ? readName(query, names) : { query: translateName(query, words) };
    const read = corpus === 'names' ? name.query : translateQuery(query, words);

    const givenTopics = note_topics.map((topic) => topic.trim()).filter((topic) => topic !== '');
    const topics =
      corpus === 'notes' && givenTopics.length > 0
        ? readTopics(givenTopics, index.noteTopics)
        : undefined;
    const parsed = parseQuery(query);
    const everyNote = { match: read.match, ...inScope };
    const request = {
      ...everyNote,
      ...(topics && { noteTopics: topics.known }),
      ...(read.ranking !== undefined && { ranking: read.ranking }),
    };
    const matches = {
      text: index.search.count('text', everyNote),
      notes: index.search.count('notes', everyNote),
      names: names.count(name.query.match, 'searched'),
    };
    let total = matches[corpus];
    // An empty list of topics would stand for all of them.
    if (topics) total = topics.known.length > 0 ? index.search.count(corpus, request) : 0;
    // Decides the order in the text, and in every corpus whether an `or` is a word of a heading.
    const mayBeHeading = read.isPlain && (corpus === 'text' || parsed.operatorWords.size > 0);
    const headed = mayBeHeading ? index.search.headedBy(query, everyNote) : [];
    const hits =
      total === 0 ? [] : index.search.hits(corpus, request, { limit: rows, offset }, headed);

    ctx.enrich.total(total);
    ctx.enrich.echo(read.effectiveQuery);
    ctx.enrich({ matches });
    const { nextOffset, notices } = endPage(page, hits.length, total);
    const cites = readCitation(query, index.names);
    const outcome: SearchOutcome = {
      cites,
      corpus,
      givesLaw: hits.some(({ law }) => law !== undefined),
      hasQuotedPhrase: read.hasQuotedPhrase,
      matches,
      mustDropMarks: corpus === 'names' && total === 0 && matchesWithoutMarks(query, names),
      offset,
      query,
      requiredCount: read.requiredCount,
      scope,
      topics,
    };
    const reading: QueryReading = {
      keepsWords:
        headed.length > 0 ||
        (corpus === 'names' && total > 0) ||
        cites.actSection ||
        cites.code ||
        cites.law,
      parsed,
      yearLeftOut: name.yearLeftOut,
    };
    const all = [
      ...staleNotices(),
      ...notices,
      ...(scope?.notices ?? []),
      ...(corpus !== 'notes' && givenTopics.length > 0
        ? ['note_topics applies to in: "notes" only and was set aside.']
        : []),
      ...topicNotices(topics, index.noteTopics),
      ...(read.variantsOmitted
        ? ['The query reached its search allowance. Only the original spellings were searched.']
        : []),
      ...(corpus === 'names'
        ? popularNameNotice(query, index, getIndexManager().tables.popular)
        : []),
      ...readingNotices(reading, hits.length > 0),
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
