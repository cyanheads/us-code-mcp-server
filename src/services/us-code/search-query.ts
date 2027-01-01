/**
 * @fileoverview Translates a caller's words into an FTS5 expression. No character of the query
 * reaches the FTS5 grammar: only letters and digits are kept, and each term is quoted.
 * @module services/us-code/search-query
 */

import { McpError, validationError } from '@cyanheads/mcp-ts-core/errors';
import {
  type Clause,
  type Group,
  type Item,
  identify,
  isGroup,
  isQuotedPhrase,
  parseQuery,
  printQuery,
  simplify,
  type Term,
  termsOf,
  unique,
} from './query-syntax.js';
import type { WordList } from './word-list.js';

/** A query ready for `MATCH`. */
export interface SearchQuery {
  /** The query as it was read, in the syntax callers write. Reading it again gives the same query. */
  readonly effectiveQuery: string;
  /** Whether a phrase must appear because the caller put it in quotation marks. */
  readonly hasQuotedPhrase: boolean;
  /** Whether it is nothing but words and phrases that must all appear, as in a heading. */
  readonly isPlain: boolean;
  /** FTS5 expression, parenthesized so that a column filter can go in front of it. */
  readonly match: string;
  /**
   * Expression to rank and mark the hits by, with each term once. Set when `match` has more than
   * {@link MAX_TERMS} terms or {@link MAX_WORDS} words, repeats included.
   */
  readonly ranking?: string;
  /**
   * Most terms that must appear together, in the whole query or in one of its groups. Alternatives
   * joined with OR count as one.
   */
  readonly requiredCount: number;
  /** The original terms used up the word or term allowance. */
  readonly variantsOmitted?: true;
}

/** Most different terms in a query. */
export const MAX_TERMS = 50;
/** Most different terms with a `*`. */
const MAX_PREFIXES = 10;
/** Most words in all those terms together. A prefix counts as the words it is written out as. */
const MAX_WORDS = 100;
/** Most words with all repeats. */
const MAX_REPEATED_WORDS = 1_000;
/**
 * Deepest groups in a query with more than {@link MAX_TERMS} terms, repeats included. With so many,
 * each level can take six of the 100 symbols that the parser of FTS5 holds.
 */
const MAX_REPEATED_DEPTH = 12;
/** Fewest characters in front of a `*`. Shorter ones match most of the Code. */
const MIN_PREFIX_LENGTH = 3;

/** The part of a phrase in front of its last word, and that word. */
function splitLast(words: string): readonly [lead: string, last: string] {
  const at = words.lastIndexOf(' ') + 1;
  return [words.slice(0, at), words.slice(at)];
}

const countWords = ({ words }: Term): number => words.split(' ').length;

/** A prefix becomes the terms that find the words it starts, since the search indexes hold stems. */
function expand({ isPrefix, words }: Term, list: WordList): readonly string[] {
  if (!isPrefix) return [`"${words}"`];
  const [lead, last] = splitLast(words);
  return list
    .termsForPrefix(last)
    .map((term) => `"${lead}${term.word}"${term.isPrefix ? '*' : ''}`);
}

/** The expression for a term, from what it was expanded to. */
function toFts({ isPrefix, words }: Term, expanded: readonly string[]): string {
  if (!isPrefix) return `"${words}"`;
  // The way to say "nothing" in FTS5.
  return expanded.length === 0 ? `("${words}" NOT "${words}")` : `(${expanded.join(' OR ')})`;
}

/** Why a query with these different terms cannot run as it is, in words for the caller. */
function findProblem(terms: readonly Term[], hasRequired: boolean): string | undefined {
  if (!hasRequired) {
    return terms.length > 0
      ? 'The query only excludes words, so there is nothing to look for.'
      : 'The query has no word to look for.';
  }
  if (terms.length > MAX_TERMS) {
    return `The query has ${terms.length} different terms, and one search takes at most ${MAX_TERMS}.`;
  }
  const wordCount = terms.reduce((total, term) => total + countWords(term), 0);
  if (wordCount > MAX_WORDS) {
    return `The query has ${wordCount} words, those in phrases included, and one search takes at most ${MAX_WORDS}. Quote a shorter part.`;
  }
  const prefixes = terms.filter(({ isPrefix }) => isPrefix);
  if (prefixes.length > MAX_PREFIXES) {
    return `The query has ${prefixes.length} terms that end in *, and one search takes at most ${MAX_PREFIXES}.`;
  }
  for (const { words } of prefixes) {
    const [, last] = splitLast(words);
    if ([...last.replace(/\p{M}/gu, '')].length < MIN_PREFIX_LENGTH) {
      return `The prefix "${last}*" matches too many words. Give at least ${MIN_PREFIX_LENGTH} characters before the *.`;
    }
  }
  return;
}

/** How many groups stand inside each other in a thing, itself included. */
function depthOf(item: Item): number {
  if (!isGroup(item)) return 0;
  return 1 + depthOfAll([...item.required.flat(), ...item.excluded]);
}
const depthOfAll = (items: readonly Item[]): number => Math.max(0, ...items.map(depthOf));

/**
 * Writes a query for FTS5, whose parser holds 100 open symbols and no more. The deepest group stands
 * first wherever the order is free, and no parenthesis is written that precedence makes needless,
 * so each group in a group takes three of them.
 */
function writeMatch(query: Group, writeTerm: (term: Term) => string): string {
  const writeItem = (item: Item): string => (isGroup(item) ? writeGroup(item) : writeTerm(item));
  const anyOf = (items: Clause): string =>
    items
      .toSorted((a, b) => depthOf(b) - depthOf(a))
      .map(writeItem)
      .join(' OR ');
  // NOT binds tighter than AND, and AND tighter than OR.
  const writeGroup = ({ excluded, required }: Group): string => {
    const all = required
      .toSorted((a, b) => depthOfAll(b) - depthOfAll(a))
      .map((clause) => (clause.length > 1 ? `(${anyOf(clause)})` : anyOf(clause)))
      .join(' AND ');
    return excluded.length > 0 ? `(${all}) NOT (${anyOf(excluded)})` : `(${all})`;
  };
  return query.excluded.length > 0 ? `(${writeGroup(query)})` : writeGroup(query);
}

/** Whether a simplified query has no alternatives, exclusions, or prefixes. */
const isPlain = ({ excluded, required }: Group): boolean =>
  excluded.length === 0 &&
  required.every(
    (clause) => clause.length === 1 && clause.every((item) => !isGroup(item) && !item.isPrefix),
  );

/** Terms that must appear, those that a group only excludes left out. */
const wantedTerms = ({ required }: Group): Term[] =>
  required.flat().flatMap((item) => (isGroup(item) ? wantedTerms(item) : [item]));

const mostTogether = ({ required }: Group): number =>
  Math.max(required.length, ...required.flat().filter(isGroup).map(mostTogether));

/**
 * Makes the expression for a simplified query.
 *
 * @param words the words of the index the query will run on.
 * @throws {McpError} `invalid_query` when nothing is left to look for, a prefix is too short, or there
 *   are too many terms or words, those that prefixes stand for included.
 */
export function compileQuery(query: Group, words: WordList): SearchQuery {
  if (!termsOf(query).some((term) => term.variant)) return compile(query, words);
  const widened = simplify(withVariants(query, true));
  try {
    return {
      ...compile(widened, words),
      effectiveQuery: printQuery(query),
      isPlain: isPlain(query),
    };
  } catch (error) {
    if (!(error instanceof McpError && error.data?.reason === 'invalid_query')) throw error;
    return { ...compile(simplify(withVariants(query, false)), words), variantsOmitted: true };
  }
}

/** Expand inside positive groups only. An excluded group must keep the same meaning throughout. */
function withVariants(query: Group, include: boolean): Group {
  const literal = (term: Term): Term => {
    const { variant, spelling, ...rest } = term;
    return rest;
  };
  return {
    excluded: query.excluded,
    required: query.required.map((clause) =>
      clause.flatMap((item): Item[] => {
        if (isGroup(item)) return [withVariants(item, include)];
        if (!include || !item.variant || item.isPrefix) return [literal(item)];
        return [literal(item), { words: item.variant, isPrefix: false, isQuoted: false }];
      }),
    ),
  };
}

function compile(query: Group, words: WordList): SearchQuery {
  const written = termsOf(query);
  const terms = unique(written);
  const refuse = (problem: string) => validationError(problem, { reason: 'invalid_query' });
  const problem = findProblem(terms, query.required.length > 0);
  if (problem !== undefined) throw refuse(problem);

  const expanded = new Map(terms.map((term) => [identify(term), expand(term, words)]));
  const expandedOf = (term: Term) => expanded.get(identify(term)) ?? [];
  const countExpanded = (some: readonly Term[]): number =>
    some.reduce((total, term) => total + countWords(term) * expandedOf(term).length, 0);
  const wordCount = countExpanded(terms);
  if (wordCount > MAX_WORDS) {
    throw refuse(
      `The query has ${wordCount} words with those that its prefixes stand for, and one search takes at most ${MAX_WORDS}. Give more letters before the *.`,
    );
  }
  const repeatedCount = countExpanded(written);
  if (repeatedCount > MAX_REPEATED_WORDS) {
    throw refuse(
      `The query has ${repeatedCount} words with those it repeats, and one search takes at most ${MAX_REPEATED_WORDS}.`,
    );
  }
  const depth = depthOf(query) - 1;
  if (written.length > MAX_TERMS && depth > MAX_REPEATED_DEPTH) {
    throw refuse(
      `The query has ${written.length} terms in groups ${depth} deep. One search takes at most ${MAX_TERMS} terms there, or groups at most ${MAX_REPEATED_DEPTH} deep.`,
    );
  }
  const writeTerm = (term: Term): string => toFts(term, expandedOf(term));
  const wanted = wantedTerms(query);
  const isLong = written.length > MAX_TERMS || repeatedCount > MAX_WORDS;
  return {
    effectiveQuery: printQuery(query),
    hasQuotedPhrase: wanted.some(isQuotedPhrase),
    isPlain: isPlain(query),
    match: writeMatch(query, writeTerm),
    ...(isLong && { ranking: `(${unique(wanted).map(writeTerm).join(' OR ')})` }),
    requiredCount: mostTogether(query),
  };
}

/**
 * Reads a query and makes its expression.
 *
 * @throws {McpError} as {@link compileQuery} does.
 */
export function translateQuery(query: string, words: WordList): SearchQuery {
  return compileQuery(simplify(parseQuery(query).query), words);
}
