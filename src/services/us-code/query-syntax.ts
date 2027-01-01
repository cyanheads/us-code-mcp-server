/**
 * @fileoverview Reads a caller's query into terms and groups, and writes it back in the same syntax.
 *
 * ```text
 * query  = clause+                       joined by AND, written or not
 * clause = item (OR item)*  |  (- | NOT) item
 * item   = word | word* | "phrase" | "phrase"* | ( query )
 * ```
 * @module services/us-code/query-syntax
 */

import { composeText } from './compose-text.js';

/** A word or a phrase to find. */
export interface Term {
  readonly isPrefix: boolean;
  /** Whether the caller put it in quotation marks. */
  readonly isQuoted: boolean;
  /** Set where the word would be read otherwise without its quotation marks. */
  readonly keepsMarks?: true;
  /** Unquoted spelling to replay the same expansion, including exact heading priority. */
  readonly spelling?: string;
  /** Another spelling for a positive, unquoted word. */
  readonly variant?: string;
  /** Tokens joined by single spaces. More than one makes a phrase. */
  readonly words: string;
}

/** Things that stand in one pair of parentheses, or in the whole query. */
export interface Group {
  readonly excluded: readonly Item[];
  /** Things that must all appear, each a list of alternatives. */
  readonly required: readonly Clause[];
}

export type Item = Group | Term;
export type Clause = readonly Item[];

/** An operator when it is written in upper case, and a word like any other when it is not. */
export type OperatorWord = 'not' | 'or';

/** A query as it was written: no group is dissolved, and nothing that is there twice is left out. */
export interface ParsedQuery {
  /** Whether parentheses were left out because they stand more than {@link MAX_DEPTH} deep. */
  readonly hasDeepGroups: boolean;
  /** Whether a quotation mark was left out because it has no partner. */
  readonly hasLoneMark: boolean;
  /** Words that would have joined or excluded what stands beside them if they were in upper case. */
  readonly operatorWords: ReadonlySet<OperatorWord>;
  readonly query: Group;
}

/** Groups inside groups up to which parentheses are read, so that the work stays in proportion. */
export const MAX_DEPTH = 20;

/** What the `unicode61` tokenizer indexes, with the marks it folds into the letter before them. */
export const TOKEN = /[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{Co}\p{M}]*/gu;
const HAS_TOKEN = /[\p{L}\p{N}\p{Co}]/u;
const DOUBLE_QUOTES = /[\u{ab}\u{bb}\u{201c}-\u{201f}\u{2033}\u{ff02}]/gu;
const DASHES = /[\u{2010}-\u{2015}\u{2212}]/gu;
/** A long dash before a word is punctuation from a sentence, not a minus sign. */
const LEADING_LONG_DASH = /(?<!\S)[\u{2014}\u{2015}]+/gu;

/** Read as operators in upper case, unless quoted. */
const OPERATORS: ReadonlySet<string> = new Set(['AND', 'NOT', 'OR']);
const OPERATOR_WORDS: ReadonlyMap<string, OperatorWord> = new Map([
  ['not', 'not'],
  ['or', 'or'],
]);

/** A quoted phrase or a run without spaces, with an exclusion mark before it. A phrase can have its star inside. */
const PIECE = /(-?)(?:"([^"]*)"(\*?)|([^\s"]+)|")/gu;
/** A quoted phrase, a space, a parenthesis, or a run without any of them. Together they are the whole text. */
const PART = /"[^"]*"|\s+|[()]|[^\s"()]+/gu;

export const isGroup = (item: Item | undefined): item is Group =>
  item !== undefined && 'required' in item;

/** Whether a term is several words that must stand together because the caller quoted them. */
export const isQuotedPhrase = ({ isQuoted, words }: Term): boolean =>
  isQuoted && words.includes(' ');

type Piece =
  | {
      readonly kind: 'term';
      readonly isExcluded: boolean;
      /** Set where the term is such a word, without quotation marks and not excluded. */
      readonly operatorWord?: OperatorWord;
      readonly term: Term;
    }
  | { readonly kind: 'open'; readonly isExcluded: boolean }
  | { readonly kind: 'close' | 'or' };

interface Part {
  readonly at: number;
  /** For an opening parenthesis with a partner: whether a space or a quotation stands between them. */
  isWide?: boolean;
  /** Position of the parenthesis that belongs to it. */
  partner?: number;
  readonly text: string;
}

/** A parenthesis that is no part of a word. One that is left out counts as if it were not there. */
interface Mark {
  readonly at: number;
  /** Whether a minus stands before it. */
  readonly isExcluded: boolean;
  /** Whether a star stands behind it. */
  readonly isStarred: boolean;
  readonly kind: 'close' | 'nothing' | 'open';
}

/** The query with one kind of dash and quotation mark, and without a mark that has no partner. */
function normalize(query: string): { readonly hasLoneMark: boolean; readonly text: string } {
  const text = composeText(query)
    .replace(DOUBLE_QUOTES, '"')
    .replace(LEADING_LONG_DASH, ' ')
    .replace(DASHES, '-');
  // A quotation mark without a partner is left out, so its words stay separate terms.
  const hasLoneMark = (text.match(/"/g)?.length ?? 0) % 2 === 1;
  if (!hasLoneMark) return { hasLoneMark, text };
  const last = text.lastIndexOf('"');
  return { hasLoneMark, text: `${text.slice(0, last)} ${text.slice(last + 1)}` };
}

/** Splits a text and matches its parentheses, those in quotation marks aside. */
function splitParts(text: string): Part[] {
  const parts: Part[] = [];
  const openings: number[] = [];
  let lastGap = -1;
  for (const { 0: found, index } of text.matchAll(PART)) {
    const part: Part = { at: index, text: found };
    if (found === '(') openings.push(parts.length);
    else if (found === ')') {
      const partner = openings.pop();
      const opening = partner === undefined ? undefined : parts[partner];
      if (partner !== undefined && opening) {
        part.partner = partner;
        opening.partner = parts.length;
        opening.isWide = lastGap > opening.at;
      }
    } else if (found.startsWith('"') || found.trim() === '') lastGap = index;
    parts.push(part);
  }
  return parts;
}

/** Whether no word goes on behind a closing parenthesis, as one does in `(re)-entry` and `(c)(3)`. */
function endsThere(parts: readonly Part[], closing: number): boolean {
  const next = parts[closing + 1];
  if (next?.text === '(') return next.isWide === true;
  const isRun = next !== undefined && !/^[\s")]/.test(next.text);
  return !isRun || (!HAS_TOKEN.test(next.text) && parts[closing + 2]?.text !== '(');
}

/**
 * Finds the parentheses that group. One behind a word is part of it, as in `501(c)(3)`, and so is a
 * pair around one word that goes on behind it, as in `(re)-entry`.
 */
function findMarks(text: string): { readonly hasDeepGroups: boolean; readonly marks: Mark[] } {
  const parts = splitParts(text);
  const marks: Mark[] = [];
  const kinds = new Map<number, Mark['kind'] | 'word'>();
  let before: 'minus' | 'nothing' | 'word' = 'nothing';
  let depth = 0;
  let hasDeepGroups = false;

  const kindOf = ({ isWide, partner, text: found }: Part, position: number) => {
    if (found === ')') {
      if (partner !== undefined) return kinds.get(partner) ?? 'word';
      return endsThere(parts, position) ? 'nothing' : 'word';
    }
    if (before === 'word') return 'word';
    if (partner === undefined) return 'nothing';
    if (!isWide && !endsThere(parts, partner)) return 'word';
    if (depth < MAX_DEPTH) return 'open';
    hasDeepGroups ||= isWide === true;
    return 'nothing';
  };

  for (const [position, part] of parts.entries()) {
    const { at, text: found } = part;
    if (found === '(' || found === ')') {
      const own = kindOf(part, position);
      kinds.set(position, own);
      if (own === 'word') {
        before = 'word';
        continue;
      }
      const kind = own === 'open' && found === ')' ? 'close' : own;
      if (kind === 'open') depth++;
      if (kind === 'close') depth--;
      const next = parts[position + 1]?.text ?? '';
      marks.push({
        at,
        isExcluded: found === '(' && before === 'minus',
        isStarred: found === ')' && next.startsWith('*') && !HAS_TOKEN.test(next),
        kind,
      });
      before = 'nothing';
    } else if (found.startsWith('"') || found.trim() === '') before = 'nothing';
    else if (before === 'nothing' && !OPERATORS.has(found)) {
      if (HAS_TOKEN.test(found)) before = 'word';
      else if (found.startsWith('-')) before = 'minus';
    }
  }
  return { hasDeepGroups, marks };
}

interface ReadPieces extends Pick<ParsedQuery, 'hasDeepGroups' | 'hasLoneMark'> {
  readonly pieces: readonly Piece[];
}

/** A possessive includes its base. Compound words keep the phrase alongside the joined spelling. */
function variantOf(word: string): string | undefined {
  const possessive = /^(\p{L}+)['’‘]s[.,;:!?]*$/iu.exec(word);
  if (possessive) return possessive[1];
  const compound = /^(\p{L}+(?:-\p{L}+)+)[.,;:!?]*$/u.exec(word)?.[1];
  if (!compound || /(?:^|-)re-[^aeiou]/i.test(compound)) return;
  return compound.replaceAll('-', '');
}

function readPieces(query: string): ReadPieces {
  const { hasLoneMark, text } = normalize(query);
  const { hasDeepGroups, marks } = findMarks(text);
  const pieces: Piece[] = [];
  let isNegated = false;
  /** Position of the term that a star behind a closing parenthesis belongs to. */
  let lastTerm: number | undefined;

  const readWords = (part: string): void => {
    for (const [, minus, phrase, phraseStar, word] of part.matchAll(PIECE)) {
      if (word !== undefined && !minus && OPERATORS.has(word)) {
        // Terms are joined with AND anyway, so an upper-case AND adds nothing.
        if (word === 'OR') pieces.push({ kind: 'or' });
        else if (word === 'NOT') isNegated = true;
        lastTerm = undefined;
        continue;
      }
      const isQuoted = phrase !== undefined;
      const given = phrase ?? word ?? '';
      const words = given.match(TOKEN)?.join(' ');
      if (words === undefined) continue;
      const isPrefix = phraseStar === '*' || (isQuoted ? given.trimEnd() : given).endsWith('*');
      const isExcluded = minus === '-' || isNegated;
      const variant = isQuoted || isPrefix || isExcluded ? undefined : variantOf(given);
      const operatorWord = isExcluded ? undefined : OPERATOR_WORDS.get(word?.toLowerCase() ?? '');
      lastTerm = pieces.length;
      pieces.push({
        kind: 'term',
        isExcluded,
        ...(operatorWord && { operatorWord }),
        term: { isPrefix, isQuoted, words, ...(variant && { variant, spelling: given }) },
      });
      isNegated = false;
    }
  };

  let from = 0;
  for (const { at, isExcluded, isStarred, kind } of marks) {
    readWords(text.slice(from, at));
    from = at + 1;
    isNegated ||= isExcluded;
    if (isStarred && lastTerm !== undefined) {
      const piece = pieces[lastTerm];
      if (piece?.kind === 'term') {
        pieces[lastTerm] = { ...piece, term: { ...piece.term, isPrefix: true } };
      }
    }
    if (kind === 'nothing') continue;
    if (kind === 'open') {
      pieces.push({ kind, isExcluded: isNegated });
      lastTerm = undefined;
    } else pieces.push({ kind });
    isNegated = false;
  }
  readWords(text.slice(from));
  return { hasDeepGroups, hasLoneMark, pieces };
}

interface OpenGroup {
  /** An `or` behind an item or a `not`, until something stands behind it. */
  awaiting?: OperatorWord | undefined;
  readonly excluded: Item[];
  followsItem: boolean;
  readonly isExcluded: boolean;
  joinsPrevious: boolean;
  /** One set for the whole query. */
  readonly operatorWords: Set<OperatorWord>;
  readonly required: Item[][];
}

const openGroup = (isExcluded: boolean, operatorWords: Set<OperatorWord>): OpenGroup => ({
  excluded: [],
  operatorWords,
  required: [],
  followsItem: false,
  isExcluded,
  joinsPrevious: false,
});

function add(into: OpenGroup, item: Item, isExcluded: boolean): void {
  const { awaiting } = into;
  // An OR in front of an exclusion joins nothing.
  if (awaiting && !(awaiting === 'or' && isExcluded)) into.operatorWords.add(awaiting);
  into.awaiting = undefined;
  if (isExcluded) into.excluded.push(item);
  else if (into.joinsPrevious) into.required.at(-1)?.push(item);
  else into.required.push([item]);
  into.followsItem = !isExcluded;
  into.joinsPrevious = false;
}

/** Puts a group that ended into the one around it. */
function close({ excluded, isExcluded, required }: OpenGroup, outer: OpenGroup): void {
  if (required.length > 0) add(outer, { excluded, required }, isExcluded);
  else if (isExcluded && excluded.length > 0) {
    // Neither of two things is missing: one of them is there.
    add(outer, { excluded: [], required: [excluded] }, false);
  } else for (const item of excluded) add(outer, item, true);
}

/**
 * Reads a query. Terms are joined with AND, written or not. An upper-case `OR` joins the two things
 * right beside it, a leading minus or an upper-case `NOT` excludes the thing behind it from the group
 * it stands in, quotation marks make a phrase, and a closing `*` a prefix. A hyphenated word is a
 * phrase: `1395w-4` becomes `"1395w 4"`. A group of nothing but exclusions gives them to the one
 * around it.
 */
export function parseQuery(query: string): ParsedQuery {
  const { hasDeepGroups, hasLoneMark, pieces } = readPieces(query);
  const operatorWords = new Set<OperatorWord>();
  const whole = openGroup(false, operatorWords);
  const around: OpenGroup[] = [];
  let into = whole;
  for (const piece of pieces) {
    switch (piece.kind) {
      case 'term': {
        const { isExcluded, operatorWord, term } = piece;
        const isBetween = into.followsItem && !into.joinsPrevious;
        // Preserve the exclusion even after simplification removes the group's parentheses.
        const literal =
          term.variant && (into.isExcluded || around.some((group) => group.isExcluded));
        add(
          into,
          literal ? { words: term.words, isQuoted: term.isQuoted, isPrefix: term.isPrefix } : term,
          isExcluded,
        );
        if (operatorWord === 'not' || isBetween) into.awaiting = operatorWord;
        break;
      }
      case 'or':
        into.joinsPrevious = into.followsItem;
        into.awaiting = undefined;
        break;
      case 'open':
        around.push(into);
        into = openGroup(piece.isExcluded, operatorWords);
        break;
      case 'close': {
        const outer = around.pop() ?? whole;
        close(into, outer);
        into = outer;
        break;
      }
      default:
        piece satisfies never;
    }
  }
  const { excluded, required } = whole;
  return { hasDeepGroups, hasLoneMark, operatorWords, query: { excluded, required } };
}

const sameTerm = ({ isPrefix, keepsMarks, words, variant }: Term): string =>
  `${keepsMarks ? '"' : ''}${words.toLowerCase()}${isPrefix ? '*' : ''}${variant ? `~${variant.toLowerCase()}` : ''}`;
const sameClause = (clause: Clause): string => clause.map(identify).join('|');

/** One text for all things that ask for the same. */
export function identify(item: Item): string {
  if (!isGroup(item)) return sameTerm(item);
  const { excluded, required } = item;
  return `(${required.map(sameClause).join('&')}${excluded.map((one) => `-${identify(one)}`).join('')})`;
}

/** Leaves out what is there already. The last spelling stays, in the first place. */
export function unique<Kind extends Item>(items: readonly Kind[]): Kind[] {
  return [...new Map(items.map((item) => [identify(item), item])).values()];
}

/** Leaves out some of the things that must appear in a group, before repeats are left out. */
type Trim = (required: readonly Clause[]) => readonly Clause[];
const keepAll: Trim = (required) => required;

/**
 * The query without groups that change nothing: one joined by AND, with a single thing in it, or
 * with nothing but alternatives dissolves into the group around it. What is there twice is left out.
 *
 * @param trim is applied to the whole query and to each group that stays.
 */
export function simplify(group: Group, trim: Trim = keepAll): Group {
  const { excluded, required } = dissolve(group, trim);
  return {
    excluded: unique(excluded),
    required: [...new Map(trim(required).map((clause) => [sameClause(clause), clause])).values()],
  };
}

function dissolve(group: Group, trim: Trim): Group {
  const required: Clause[] = [];
  const excluded: Item[] = [];
  const take = (inner: Group): void => {
    for (const clause of inner.required) required.push(clause);
    for (const item of inner.excluded) excluded.push(item);
  };
  for (const clause of group.required) {
    const [first] = clause;
    if (clause.length === 1 && isGroup(first)) {
      take(dissolve(first, trim));
      continue;
    }
    const alternatives = unique(clause.flatMap((item) => alternativesOf(item, trim)));
    const [only] = alternatives;
    if (alternatives.length === 1 && isGroup(only)) take(only);
    else required.push(alternatives);
  }
  for (const item of group.excluded) {
    for (const one of alternativesOf(item, trim)) excluded.push(one);
  }
  return { excluded, required };
}

/** What a thing beside an OR or behind a minus stands for. */
function alternativesOf(item: Item, trim: Trim): Clause {
  if (!isGroup(item)) return [item];
  const group = simplify(item, trim);
  const [only] = group.required;
  return only && group.required.length === 1 && group.excluded.length === 0 ? only : [group];
}

/** Terms of a query, each as often as it stands there. */
export function termsOf({ excluded, required }: Group): Term[] {
  return [...required.flat(), ...excluded].flatMap((item) =>
    isGroup(item) ? termsOf(item) : [item],
  );
}

/** The same query with another thing in the place of each term. */
export function mapTerms({ excluded, required }: Group, change: (term: Term) => Item): Group {
  const mapped = (item: Item): Item => (isGroup(item) ? mapTerms(item, change) : change(item));
  return {
    excluded: excluded.map(mapped),
    required: required.map((clause) => clause.map(mapped)),
  };
}

/** A phrase and a quoted operator need their quotation marks to be read the same way again. */
function printItem(item: Item): string {
  if (isGroup(item)) return `(${printQuery(item)})`;
  if (item.spelling && !item.isPrefix) return item.spelling;
  const { isPrefix, keepsMarks, words } = item;
  const isMarked = keepsMarks || words.includes(' ') || OPERATORS.has(words);
  return `${isMarked ? `"${words}"` : words}${isPrefix ? '*' : ''}`;
}

/** A simplified query in the syntax callers write. Reading it again gives the same query. */
export function printQuery({ excluded, required }: Group): string {
  return [
    ...required.map((clause) => clause.map(printItem).join(' OR ')),
    ...excluded.map((item) => `-${printItem(item)}`),
  ].join(' ');
}
