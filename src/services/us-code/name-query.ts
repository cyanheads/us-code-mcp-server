/**
 * @fileoverview Reads a query as the name of a law. People put an article in front of a name, and
 * behind it a year that OLRC does not print.
 * @module services/us-code/name-query
 */

import {
  type Clause,
  type Group,
  isGroup,
  isQuotedPhrase,
  mapTerms,
  parseQuery,
  simplify,
  type Term,
  termsOf,
  unique,
} from './query-syntax.js';
import { compileQuery, MAX_TERMS, type SearchQuery } from './search-query.js';
import type { WordList } from './word-list.js';

/** The names a query is read for. */
export interface NameIndex {
  /** Names that an expression matches, in the whole Code or only in the part that is searched. */
  count(match: string, part: 'everywhere' | 'searched'): number;
  readonly words: WordList;
}

/** How a name was read. */
export interface NameReading {
  readonly query: SearchQuery;
  /** The year that was left out, because no name in the Code has it with these words. */
  readonly yearLeftOut?: string;
}

const YEAR = /^(?:1[789]|20)\d\d$/;
/** Words that are read otherwise at an end of a name when they have no quotation marks. */
const END_OF_NAME = /^(?:the|of|(?:1[789]|20)\d\d)$/i;

/** The word that a clause is, when it is one word without quotation marks and has no alternative. */
function plainWord(clause: Clause | undefined): string | undefined {
  const [only] = clause ?? [];
  if (clause?.length !== 1 || !only || isGroup(only)) return;
  return only.isPrefix || only.isQuoted ? undefined : only.words;
}

/** Leaves out each `the` in front of the other words of a name. */
function withoutArticle(required: readonly Clause[]): readonly Clause[] {
  const first = required.findIndex((clause) => plainWord(clause)?.toLowerCase() !== 'the');
  return first > 0 ? required.slice(first) : required;
}

function withoutYear(name: Group): { readonly name: Group; readonly year: string } | undefined {
  const year = plainWord(name.required.at(-1));
  if (year === undefined || !YEAR.test(year)) return;
  const isJoined = plainWord(name.required.at(-2))?.toLowerCase() === 'of';
  const required = name.required.slice(0, isJoined ? -2 : -1);
  return required.length > 0 ? { name: { ...name, required }, year } : undefined;
}

function parseName(query: string): Group {
  const { query: given } = parseQuery(query);
  return mapTerms(given, (term) =>
    term.isQuoted && END_OF_NAME.test(term.words) ? { ...term, keepsMarks: true } : term,
  );
}

function chooseReading(name: Group, { count, words }: NameIndex): NameReading {
  const query = compileQuery(name, words);
  const shorter = withoutYear(name);
  if (!shorter || count(query.match, 'everywhere') > 0) return { query };
  const yearless = compileQuery(shorter.name, words);
  if (count(yearless.match, 'searched') === 0) return { query };
  return { query: yearless, yearLeftOut: shorter.year };
}

/**
 * Reads a query as a name. A `the` in front is left out, in front of each group as well. Words in
 * quotation marks stay as they are.
 *
 * @throws {McpError} as {@link compileQuery} does.
 */
export function translateName(query: string, words: WordList): SearchQuery {
  return compileQuery(simplify(parseName(query), withoutArticle), words);
}

/**
 * Reads a query for a search of the names. As {@link translateName}, and a year at the end is left
 * out when no name in the Code has it and one in the part searched matches without it.
 *
 * @throws {McpError} as {@link compileQuery} does.
 */
export function readName(query: string, index: NameIndex): NameReading {
  return chooseReading(simplify(parseName(query), withoutArticle), index);
}

/** Whether {@link readName} finds a name once the phrases of a query have no quotation marks. */
export function matchesWithoutMarks(query: string, index: NameIndex): boolean {
  const given = parseName(query);
  let hasPhrase = false;
  const split = (term: Term) => {
    if (!term.isQuoted) return term;
    hasPhrase ||= isQuotedPhrase(term);
    const words = term.words.split(' ');
    const required = words.map((word, at) => [
      { words: word, isQuoted: false, isPrefix: term.isPrefix && at === words.length - 1 },
    ]);
    return { excluded: [], required };
  };
  const name = simplify(mapTerms(given, split), withoutArticle);
  if (!hasPhrase || unique(termsOf(name)).length > MAX_TERMS) return false;
  return index.count(chooseReading(name, index).query.match, 'searched') > 0;
}
