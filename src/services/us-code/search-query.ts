/**
 * @fileoverview Translates a caller's words into an FTS5 expression. No character of the query
 * reaches the FTS5 grammar: only letters and digits are kept, and each term is quoted.
 * @module services/us-code/search-query
 */

import { validationError } from '@cyanheads/mcp-ts-core/errors';
import { composeText } from './compose-text.js';
import type { WordList } from './word-list.js';

/** A query ready for `MATCH`. */
export interface SearchQuery {
  /** The query as it was read, in the syntax callers write. Reading it again gives the same query. */
  readonly effectiveQuery: string;
  /** FTS5 expression, parenthesized so that a column filter can go in front of it. */
  readonly match: string;
  /** Terms that must all appear, where alternatives joined with OR count as one. */
  readonly requiredCount: number;
}

interface Term {
  readonly isPrefix: boolean;
  /** Tokens joined by single spaces. More than one makes a phrase. */
  readonly words: string;
}

type Piece = { readonly kind: 'exclude' | 'term'; readonly term: Term } | { readonly kind: 'or' };

/** What the `unicode61` tokenizer indexes, with the marks it folds into the letter before them. */
const TOKEN = /[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{Co}\p{M}]*/gu;
const DOUBLE_QUOTES = /[\u{ab}\u{bb}\u{201c}-\u{201f}\u{2033}\u{ff02}]/gu;
const DASHES = /[\u{2010}-\u{2015}\u{2212}]/gu;
/** A long dash before a word is punctuation from a sentence, not a minus sign. */
const LEADING_LONG_DASH = /(?<!\S)[\u{2014}\u{2015}]+/gu;

/** Read as operators in upper case, unless quoted. */
const OPERATORS: ReadonlySet<string> = new Set(['AND', 'NOT', 'OR']);

/** A quoted phrase or a run without spaces, with an exclusion mark before it. A phrase can have its star inside. */
const PIECE = /(-?)(?:"([^"]*)"(\*?)|([^\s"]+)|")/gu;

/**
 * Most different terms in a query, and most of them with a `*`. A search answers on the main thread,
 * and FTS5 weighs every hit against every term: 50 common words joined with OR take 2 to 4 s of CPU
 * on the whole Code, 4,000 take 45.
 */
const MAX_TERMS = 50;
const MAX_PREFIXES = 10;
/**
 * Most words in all terms together. A phrase of 600 common words takes 6 s, one of 4,000 takes 80.
 * A prefix counts as the words it is written out as: `dis*` alone is 111.
 */
const MAX_WORDS = 100;
/** Fewest characters in front of a `*`. Shorter ones match most of the Code. */
const MIN_PREFIX_LENGTH = 3;

function toTerm(text: string, isPrefix: boolean): Term | undefined {
  const words = text.match(TOKEN)?.join(' ');
  return words === undefined ? undefined : { words, isPrefix };
}

function readPieces(query: string): Piece[] {
  const text = composeText(query)
    .replace(DOUBLE_QUOTES, '"')
    .replace(LEADING_LONG_DASH, ' ')
    .replace(DASHES, '-');
  const pieces: Piece[] = [];
  let isNegated = false;
  // A quotation mark without a partner is left out, so its words stay separate terms.
  const lastQuote = (text.match(/"/g)?.length ?? 0) % 2 === 1 ? text.lastIndexOf('"') : -1;
  const balanced =
    lastQuote < 0 ? text : `${text.slice(0, lastQuote)} ${text.slice(lastQuote + 1)}`;
  for (const [, minus, phrase, phraseStar, word] of balanced.matchAll(PIECE)) {
    // Terms are joined with AND anyway, so an upper-case AND adds nothing.
    if (word === 'AND' && !minus) continue;
    if (word === 'OR' && !minus) {
      pieces.push({ kind: 'or' });
      continue;
    }
    if (word === 'NOT' && !minus) {
      isNegated = true;
      continue;
    }
    const term =
      phrase === undefined
        ? toTerm(word ?? '', word?.endsWith('*') ?? false)
        : toTerm(phrase, phraseStar === '*' || phrase.trimEnd().endsWith('*'));
    if (!term) continue;
    pieces.push({ kind: minus || isNegated ? 'exclude' : 'term', term });
    isNegated = false;
  }
  return pieces;
}

function sameTerm(term: Term): string {
  return `${term.words.toLowerCase()}${term.isPrefix ? '*' : ''}`;
}

function unique(terms: readonly Term[]): Term[] {
  return [...new Map(terms.map((term) => [sameTerm(term), term])).values()];
}

/** Terms that must appear, each a list of alternatives, and terms that must not. */
function group(pieces: readonly Piece[]): {
  readonly excluded: Term[];
  readonly required: Term[][];
} {
  const excluded: Term[] = [];
  const required: Term[][] = [];
  let followsTerm = false;
  let joinsPrevious = false;
  for (const piece of pieces) {
    if (piece.kind === 'or') {
      joinsPrevious = followsTerm;
      continue;
    }
    if (piece.kind === 'exclude') excluded.push(piece.term);
    else if (joinsPrevious) required.at(-1)?.push(piece.term);
    else required.push([piece.term]);
    followsTerm = piece.kind === 'term';
    joinsPrevious = false;
  }
  return { excluded: unique(excluded), required: required.map(unique) };
}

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

/** A phrase and a quoted operator need their quotation marks to be read the same way again. */
function toText({ isPrefix, words }: Term): string {
  const isQuoted = words.includes(' ') || OPERATORS.has(words);
  return `${isQuoted ? `"${words}"` : words}${isPrefix ? '*' : ''}`;
}

/** Why a query cannot run as it is, in words for the caller. */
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

/**
 * Translates a query. Terms are joined with AND, written or not. An upper-case `OR` joins the two
 * terms right beside it, a leading minus or an upper-case `NOT` excludes a term from the whole query,
 * quotation marks make a phrase, and a closing `*` a prefix. A hyphenated word is a phrase:
 * `1395w-4` becomes `"1395w 4"`.
 *
 * @param words the words of the index the query will run on.
 * @throws {McpError} `invalid_query` when nothing is left to look for, a prefix is too short, or there
 *   are too many terms or words, those that prefixes stand for included.
 */
export function translateQuery(query: string, words: WordList): SearchQuery {
  const { excluded, required } = group(readPieces(query));
  const terms = unique([...required.flat(), ...excluded]);
  const refuse = (problem: string) => validationError(problem, { reason: 'invalid_query' });
  const problem = findProblem(terms, required.length > 0);
  if (problem !== undefined) throw refuse(problem);

  const expanded = new Map(terms.map((term) => [sameTerm(term), expand(term, words)]));
  const expandedOf = (term: Term) => expanded.get(sameTerm(term)) ?? [];
  const wordCount = terms.reduce(
    (total, term) => total + countWords(term) * expandedOf(term).length,
    0,
  );
  if (wordCount > MAX_WORDS) {
    throw refuse(
      `The query has ${wordCount} words with those that its prefixes stand for, and one search takes at most ${MAX_WORDS}. Give more letters before the *.`,
    );
  }

  const distinct = [
    ...new Map(required.map((terms) => [terms.map(sameTerm).join('|'), terms])).values(),
  ];
  const anyOf = (alternatives: readonly Term[]): string =>
    alternatives.map((term) => toFts(term, expandedOf(term))).join(' OR ');
  const wanted = distinct
    .map((terms) => (terms.length > 1 ? `(${anyOf(terms)})` : anyOf(terms)))
    .join(' AND ');
  const match = excluded.length > 0 ? `((${wanted}) NOT (${anyOf(excluded)}))` : `(${wanted})`;
  const effectiveQuery = [
    ...distinct.map((terms) => terms.map(toText).join(' OR ')),
    ...excluded.map((term) => `-${toText(term)}`),
  ].join(' ');
  return { effectiveQuery, match, requiredCount: distinct.length };
}
