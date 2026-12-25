/**
 * @fileoverview Full-text search of an index: statutory text, notes, and names of laws.
 * @module services/us-code/code-search
 */

import { formatStoredLaw } from './citation/format-citation.js';
import { between, type Condition, EVERYTHING, noteRange, unitRange } from './condition.js';
import type { IndexReader } from './index-reader.js';
import { type NoteColumns, noteReference } from './note-reference.js';
import { ProvisionHeadings } from './provision-headings.js';
import { chooseSnippet, HIT_END, HIT_START, type Weigher } from './search-snippet.js';
import type { PageRequest, SearchCorpus, SearchHit, SearchRequest, UnitSummary } from './types.js';
import { StoredWordList, type WordList } from './word-list.js';
import { WordWeights } from './word-weight.js';

/** The searches of one index. */
export class CodeSearch {
  readonly #headings: ProvisionHeadings;
  readonly #reader: IndexReader;
  readonly #summaryOf: (unitId: number) => UnitSummary;
  readonly #weights: WordWeights;
  /** The words of all three corpora, which a query's prefixes are looked up in. */
  readonly words: WordList;

  /** @param summaryOf what a hit says about its unit. */
  constructor(reader: IndexReader, summaryOf: (unitId: number) => UnitSummary) {
    this.#headings = new ProvisionHeadings(reader);
    this.#reader = reader;
    this.#summaryOf = summaryOf;
    const words = new StoredWordList(reader);
    this.words = words;
    this.#weights = new WordWeights(reader, words);
  }

  /**
   * One page of hits, best first by BM25 and then in document order.
   *
   * @param first ids of hits in the text that come before all others, from {@link headedBy}.
   */
  hits(
    corpus: SearchCorpus,
    request: SearchRequest,
    page: PageRequest,
    first: readonly number[] = [],
  ): readonly SearchHit[] {
    switch (corpus) {
      case 'text':
        return this.#textHits(request, page, first);
      case 'notes':
        return this.#noteHits(request, page);
      case 'names':
        return this.#nameHits(request, page);
    }
  }

  /**
   * Ids of the hits in the text whose heading is the query.
   *
   * @param query as the caller wrote it, since `request.match` has each repeated word once.
   */
  headedBy(query: string, request: SearchRequest): readonly number[] {
    const units = this.#headings.find(query);
    if (units.length === 0) return [];
    const { sql, values } = searchSource('text', request);
    return this.#reader
      .all<{ id: number }>(
        `SELECT rowid AS id ${sql} AND ${isIn('rowid')}`,
        ...values,
        JSON.stringify(units),
      )
      .map(({ id }) => id);
  }

  /** Exact number of hits. */
  count(corpus: SearchCorpus, request: SearchRequest): number {
    const { sql, values } = searchSource(corpus, request);
    return this.#reader.count(`SELECT count(*) AS total ${sql}`, ...values);
  }

  #textHits(
    request: SearchRequest,
    { limit, offset }: PageRequest,
    first: readonly number[],
  ): SearchHit[] {
    const source = rankedSource('text', request);
    const weigh = this.#weights.weigher('text_fts');
    return this.#reader
      .all<{ id: number; marked: string }>(
        `WITH hits AS MATERIALIZED (
           SELECT rowid AS id, ${isIn('rowid')} AS is_first,
             bm25(text_fts, 4.0, 1.0) AS score ${source.sql}
           ORDER BY is_first DESC, score, rowid LIMIT ? OFFSET ?)
         SELECT id, marked FROM hits JOIN (${markedTexts('text_fts')}) USING (id)
         ORDER BY is_first DESC, hits.score, id`,
        JSON.stringify(first),
        ...source.values,
        limit,
        offset,
        request.ranking ?? request.match,
      )
      .map(({ id, marked }) => ({ unit: this.#summaryOf(id), ...snippetOf(marked, weigh) }));
  }

  #noteHits(request: SearchRequest, { limit, offset }: PageRequest): SearchHit[] {
    const source = rankedSource('notes', request);
    const weigh = this.#weights.weigher('note_fts');
    return this.#reader
      .all<NoteColumns & { marked: string; unit: number }>(
        `WITH hits AS MATERIALIZED (
           SELECT f.rowid AS id, bm25(note_fts, 4.0, 1.0) AS score ${source.sql}
           ORDER BY score, f.rowid LIMIT ? OFFSET ?)
         SELECT id, n.unit, n.number, n.topic, n.heading, marked
         FROM hits JOIN (${markedTexts('note_fts')}) USING (id) JOIN notes n USING (id)
         ORDER BY hits.score, id`,
        ...source.values,
        limit,
        offset,
        request.ranking ?? request.match,
      )
      .map(({ marked, unit, ...note }) => ({
        unit: this.#summaryOf(unit),
        note: noteReference(note),
        ...snippetOf(marked, weigh),
      }));
  }

  #nameHits(request: SearchRequest, { limit, offset }: PageRequest): SearchHit[] {
    const source = rankedSource('names', request);
    return this.#reader
      .all<{
        heading: string | null;
        law: string | null;
        name: string;
        number: number | null;
        topic: string | null;
        unit: number;
      }>(
        `WITH hits AS MATERIALIZED (
           SELECT f.rowid AS id, bm25(name_fts) AS score ${source.sql}
           ORDER BY score, f.rowid LIMIT ? OFFSET ?)
         SELECT m.name, m.law, m.unit, o.number, o.topic, o.heading
         FROM hits CROSS JOIN names m ON m.id = hits.id LEFT JOIN notes o ON o.id = m.note
         ORDER BY hits.score, hits.id`,
        ...source.values,
        limit,
        offset,
      )
      .map(({ heading, law, name, number, topic, unit }) => ({
        unit: this.#summaryOf(unit),
        name,
        ...(number !== null && { note: noteReference({ heading, number, topic }) }),
        ...(law && { law: formatStoredLaw(law) }),
      }));
  }
}

/** Whether a column holds one of the ids in a JSON list. FTS5 is not to look each of them up. */
const isIn = (column: string): string => `+${column} IN (SELECT value FROM json_each(?))`;

/**
 * Texts of the rows in `hits` with the matches marked. The plus sign makes FTS5 read all rows in
 * one scan, where it would otherwise open the query for each.
 */
const markedTexts = (table: 'note_fts' | 'text_fts'): string =>
  `SELECT rowid AS id, highlight(${table}, 1, '${HIT_START}', '${HIT_END}') AS marked FROM ${table} WHERE ${table} MATCH ? AND +rowid IN (SELECT id FROM hits)`;

/** The snippet of a hit. Absent when the text is empty. */
function snippetOf(marked: string, weigh: Weigher): { snippet?: string } {
  const snippet = chooseSnippet(marked, weigh);
  return snippet === '' ? {} : { snippet };
}

const SEARCH_TABLES = {
  names: 'name_fts',
  notes: 'note_fts',
  text: 'text_fts',
} as const satisfies Record<SearchCorpus, string>;

function topicCondition(topics: readonly string[] | undefined): Condition {
  if (!topics?.length) return EVERYTHING;
  return {
    // One parameter, so that lists of every length share a statement.
    sql: ' AND n.topic IN (SELECT value FROM json_each(?))',
    values: [JSON.stringify(topics)],
  };
}

/**
 * The clauses for a page of hits, which `bm25()` weighs against the expression that is matched. When
 * the request has one to rank by, that is matched, and the hits are looked up in a list.
 */
function rankedSource(corpus: SearchCorpus, { ranking, ...request }: SearchRequest): Condition {
  if (ranking === undefined) return searchSource(corpus, request);
  const { sql, values } = searchSource(corpus, { ...request, match: ranking });
  const table = SEARCH_TABLES[corpus];
  // The plus sign keeps FTS5 from opening the ranking query again for each hit.
  const hits = `+${corpus === 'text' ? '' : 'f.'}rowid IN (SELECT rowid FROM ${table} WHERE ${table} MATCH ?)`;
  return { sql: `${sql} AND ${hits}`, values: [...values, request.match] };
}

/** The FROM and WHERE clauses of a search, which a page of hits and its count share. */
function searchSource(
  corpus: SearchCorpus,
  { match, noteTopics, within }: SearchRequest,
): Condition {
  switch (corpus) {
    case 'text': {
      const scope = between('rowid', within, unitRange);
      return {
        sql: `FROM text_fts WHERE text_fts MATCH ?${scope.sql}`,
        values: [match, ...scope.values],
      };
    }
    case 'notes': {
      const scope = between('f.rowid', within, noteRange);
      const topics = topicCondition(noteTopics);
      return {
        sql: `FROM note_fts f${topics.sql && ' CROSS JOIN notes n ON n.id = f.rowid'} WHERE note_fts MATCH ?${scope.sql}${topics.sql}`,
        values: [match, ...scope.values, ...topics.values],
      };
    }
    case 'names': {
      const scope = between('n.unit', within, unitRange);
      return {
        sql: `FROM name_fts f${scope.sql && ' CROSS JOIN names n ON n.id = f.rowid'} WHERE name_fts MATCH ?${scope.sql}`,
        values: [match, ...scope.values],
      };
    }
  }
}
