/**
 * @fileoverview Properties that hold for every search query: FTS5 accepts what it becomes, it finds
 * what the words say, and what was read is read the same way again.
 * @module tests/fuzz/search-query.fuzz.test
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readName } from '@/services/us-code/name-query.js';
import { type Group, isGroup, parseQuery } from '@/services/us-code/query-syntax.js';
import { translateQuery } from '@/services/us-code/search-query.js';
import { indexTexts } from '../helpers/text-index.js';
import { countWork } from '../helpers/work-meter.js';

/** Words that are their own stems, so that a document can be checked by looking at it. */
const WORDS = ['tax', 'air', 'land', 'ship', 'bank', '1395w', '4'] as const;

const TEXTS = [
  'tax air land',
  'land air tax ship',
  'ship bank',
  'bank ship tax',
  '1395w 4 tax',
  '4 1395w land',
  'air air bank land',
  'tax',
];
const search = indexTexts(Object.fromEntries(TEXTS.map((text) => [text, text])));

/** What a query is read as, or nothing when it is refused. */
function unlessRefused<Reading>(read: () => Reading): Reading | undefined {
  try {
    return read();
  } catch (error) {
    if ((error as { data?: { reason?: string } }).data?.reason === 'invalid_query') return;
    throw error;
  }
}
const translate = (query: string) => unlessRefused(() => translateQuery(query, search.words));

const SYNTAX = [
  'non-profit',
  'worker’s',
  '"',
  '“',
  '-',
  '–',
  '—',
  '*',
  ' ',
  ' OR ',
  ' AND ',
  ' NOT ',
  'NEAR(',
  '(',
  ')',
  '{heading} :',
  ':',
  '^',
  '+',
  '.',
  ',',
  '\\',
  "'",
  '§',
  '\u0000',
  'e\u0301',
  '\ud800',
  ...WORDS,
];
const messy = fc.oneof(
  fc.array(fc.constantFrom(...SYNTAX), { maxLength: 15 }).map((pieces) => pieces.join('')),
  fc.string({ unit: 'binary', maxLength: 40 }),
  fc.string({ unit: 'grapheme', maxLength: 40 }),
);

/** One text for each way in which five of the words can be there or not. */
const FIVE = WORDS.slice(0, 5);
const COMBINATIONS = Array.from({ length: 2 ** FIVE.length }, (_, bits) =>
  ['text', ...FIVE.filter((_word, at) => bits & (2 ** at))].join(' '),
);
const combinations = indexTexts(Object.fromEntries(COMBINATIONS.map((text) => [text, text])));
const wordSets = COMBINATIONS.map((text) => new Set(text.split(' ')));

/** A part of a query as it is meant, from which both its writing and its meaning are made. */
type Part =
  | { readonly kind: 'word'; readonly word: string; readonly write: (word: string) => string }
  | { readonly kind: 'group'; readonly clauses: readonly Clause[]; readonly pad: string };
type Clause =
  | { readonly kind: 'any'; readonly and: string; readonly of: readonly Part[] }
  | { readonly kind: 'not'; readonly mark: string; readonly part: Part };

function write(part: Part): string {
  if (part.kind === 'word') return part.write(part.word);
  return `(${part.pad}${writeClauses(part.clauses)}${part.pad})`;
}

const writeClauses = (clauses: readonly Clause[]): string =>
  clauses
    .map((clause) =>
      clause.kind === 'not'
        ? `${clause.mark}${write(clause.part)}`
        : `${clause.and}${clause.of.map(write).join(' OR ')}`,
    )
    .join(' ');

function holds(part: Part, words: ReadonlySet<string>): boolean {
  return part.kind === 'word' ? words.has(part.word) : allHold(part.clauses, words);
}

const allHold = (clauses: readonly Clause[], words: ReadonlySet<string>): boolean =>
  clauses.every((clause) =>
    clause.kind === 'not'
      ? !holds(clause.part, words)
      : clause.of.some((part) => holds(part, words)),
  );

/** Whether a part says what to look for. One that only excludes does, once it is excluded itself. */
const isWanted = (part: Part): boolean => part.kind === 'word' || wantsSome(part.clauses);
const wantsSome = (clauses: readonly Clause[]): boolean =>
  clauses.some((clause) =>
    clause.kind === 'not' ? !isWanted(clause.part) : clause.of.some(isWanted),
  );

const WRITINGS: readonly ((word: string) => string)[] = [
  (word) => word,
  (word) => word.toUpperCase(),
  (word) => `"${word}"`,
  (word) => `${word}*`,
];
const word: fc.Arbitrary<Part> = fc.record({
  kind: fc.constant('word' as const),
  word: fc.constantFrom(...FIVE),
  write: fc.constantFrom(...WRITINGS),
});

/** Clauses with groups up to this deep. Beside an OR stands only what says what to look for. */
function clausesOf(depth: number): fc.Arbitrary<Clause[]> {
  const part: fc.Arbitrary<Part> =
    depth === 0
      ? word
      : fc.oneof(
          word,
          fc.record({
            kind: fc.constant('group' as const),
            clauses: clausesOf(depth - 1),
            pad: fc.constantFrom('', '', ' '),
          }),
        );
  const any = fc
    .record({
      kind: fc.constant('any' as const),
      and: fc.constantFrom('', '', 'AND '),
      of: fc.array(part, { minLength: 1, maxLength: 3 }),
    })
    .filter(({ of }) => of.length === 1 || of.every(isWanted));
  const not = fc.record({
    kind: fc.constant('not' as const),
    mark: fc.constantFrom('-', 'NOT '),
    part,
  });
  return fc.array(fc.oneof({ weight: 3, arbitrary: any }, not), { minLength: 1, maxLength: 3 });
}

describe('translateQuery', () => {
  // Three independent samples keep the same 3,000 trials and at most 999 refusals in all.
  it.each([1, 2, 3])('finds what groups say for every word combination (sample %i)', async () => {
    let refused = 0;
    await fc.assert(
      fc.property(clausesOf(3), (clauses) => {
        const query = writeClauses(clauses);
        const translated = translate(query);
        if (!translated) {
          refused++;
          // Fifty terms are the one bound that so few words can reach.
          expect(wantsSome(clauses) && (query.match(/\w+/g)?.length ?? 0) <= 50).toBe(false);
          return;
        }
        expect(wantsSome(clauses)).toBe(true);
        expect(combinations(translated.match)).toEqual(
          COMBINATIONS.filter((_, index) => allHold(clauses, wordSets[index]!)),
        );
        expect(translate(translated.effectiveQuery)).toEqual(translated);
      }),
      { numRuns: 1000 },
    );
    expect(refused).toBeLessThanOrEqual(333);
  });

  it('stays within what FTS5 can parse, however deep the groups are', async () => {
    const level = fc.constantFrom(
      'w# -(@)',
      'w# OR (@)',
      '(@) OR w# u#',
      'w# u# OR (@) -v#',
      '(a# b#) OR (@)',
      'w# -((a# -b#) OR (@))',
      'w# -(ta* OR (@))',
    );
    await fc.assert(
      fc.property(fc.array(level, { minLength: 10, maxLength: 24 }), (levels) => {
        const query = levels.reduce(
          (inner, outer, at) => outer.replaceAll('#', String(at)).replaceAll('@', inner),
          'x -y',
        );
        const translated = translate(query);
        if (translated) search(`{heading text} : ${translated.match}`);
      }),
      { numRuns: 1000 },
    );
  });

  it('turns every string into an expression that FTS5 accepts, or refuses it', async () => {
    await fc.assert(
      fc.property(messy, (query) => {
        const translated = translate(query);
        if (!translated) return;
        search(translated.match);
        search(`{heading text} : ${translated.match}`);
      }),
      { numRuns: 5000 },
    );
  });

  it('finds the texts that hold a term of each group and none of the excluded', async () => {
    const term = fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 2 });
    const print = (words: readonly string[]) =>
      words.length > 1 ? `"${words.join(' ')}"` : words.join('');
    const query = fc.record({
      groups: fc.array(fc.array(term, { minLength: 1, maxLength: 3 }), {
        minLength: 1,
        maxLength: 3,
      }),
      excluded: fc.array(term, { maxLength: 2 }),
    });
    await fc.assert(
      fc.property(query, ({ excluded, groups }) => {
        const holds = (text: string) => (words: readonly string[]) =>
          ` ${text} `.includes(` ${words.join(' ')} `);
        const expected = TEXTS.filter(
          (text) => groups.every((group) => group.some(holds(text))) && !excluded.some(holds(text)),
        );
        const written = [
          ...groups.map((group) => group.map(print).join(' OR ')),
          ...excluded.map((words) => `-${print(words)}`),
        ].join(' ');
        const { effectiveQuery, match } = translateQuery(written, search.words);
        expect(search(match)).toEqual(expected);
        expect(translateQuery(effectiveQuery, search.words).match).toBe(match);
      }),
      { numRuns: 2000 },
    );
  });

  it('takes work in proportion to the length of the query', async () => {
    const piece = fc
      .array(fc.constantFrom(...SYNTAX), { minLength: 1, maxLength: 4 })
      .map((pieces) => pieces.join(''));
    await fc.assert(
      fc.property(piece, piece, (head, repeated) => {
        const work = (length: number) =>
          countWork(() =>
            translate(`${head}${repeated.repeat(Math.ceil(length / repeated.length))}`),
          );
        expect(work(1000)).toBeLessThanOrEqual(work(250) * 6 + 1000);
      }),
      { numRuns: 100 },
    );
  });
});

describe('parseQuery', () => {
  /** How many things OR joins to the one before, and how many are excluded. */
  function countOperators({ excluded, required }: Group): { joined: number; left: number } {
    const items = [...required.flat(), ...excluded];
    const inner = items.filter(isGroup).map(countOperators);
    return {
      joined: inner.reduce(
        (total, { joined }) => total + joined,
        items.length - excluded.length - required.length,
      ),
      left: inner.reduce((total, { left }) => total + left, excluded.length),
    };
  }

  it('names or and not where upper case would make one of them join or exclude', async () => {
    const plain = fc.constantFrom('tax', 'air', '"land ship"', 'and', 'or', 'not', 'Or', 'NoT');
    const group = fc
      .tuple(
        fc.constantFrom('tax', 'air'),
        fc.array(fc.oneof(plain, fc.constant('OR')), { maxLength: 4 }),
      )
      .map(([first, rest]) => `(${[first, ...rest].join(' ')})`);
    const query = fc
      .array(
        fc.oneof(
          { weight: 6, arbitrary: plain },
          { weight: 2, arbitrary: group },
          fc.constantFrom('OR', 'AND', '-bank', 'NOT', '"or"', 'and/or', '"not"'),
        ),
        { minLength: 1, maxLength: 9 },
      )
      .map((pieces) => pieces.join(' '))
      // In front of an operator, `not` would change what that one does. An AND does nothing.
      .filter((written) => {
        const read = written.replaceAll('"', '').replaceAll('AND ', '');
        return !/\b[Nn][Oo][Tt] (?:OR|NOT|-)/.test(read);
      });
    let named = 0;
    await fc.assert(
      fc.property(query, (written) => {
        const { operatorWords, query: read } = parseQuery(written);
        const before = countOperators(read);
        const expected = new Set<string>();
        for (const { 0: found, index } of written.matchAll(/(?<=^|[ (])(?:or|not)(?=$|[ )])/gi)) {
          if (found === found.toUpperCase()) continue;
          const raised = `${written.slice(0, index)}${found.toUpperCase()}${written.slice(index + found.length)}`;
          const after = countOperators(parseQuery(raised).query);
          const isOr = found.toLowerCase() === 'or';
          if (isOr ? after.joined > before.joined : after.left > before.left) {
            expected.add(found.toLowerCase());
          }
        }
        if (expected.size > 0) named++;
        expect([...operatorWords].toSorted()).toEqual([...expected].toSorted());
      }),
      { numRuns: 5000 },
    );
    expect(named).toBeGreaterThan(500);
  });

  it('notices a lone quotation mark by their number alone', async () => {
    await fc.assert(
      fc.property(messy, (query) => {
        const marks =
          query.match(/["\u{ab}\u{bb}\u{201c}-\u{201f}\u{2033}\u{ff02}]/gu)?.length ?? 0;
        expect(parseQuery(query).hasLoneMark).toBe(marks % 2 === 1);
      }),
      { numRuns: 3000 },
    );
  });
});

describe('readName', () => {
  const names = indexTexts(
    Object.fromEntries(
      [
        'Clean Air Act',
        'Clean Air Act Amendments of 1977',
        'The Naval Act',
        'Naval Act of 1963',
        'Act of the Air of 1977',
        '1963 Air Act',
      ].map((name) => [name, name]),
    ),
  );
  const index = { words: names.words, count: (match: string) => names(match).length };
  const pieces = [
    'the',
    'The',
    'of',
    '1963',
    '1977',
    '1799',
    'clean',
    'air',
    'act',
    'naval',
    'clean-air',
    'naval’s',
  ];
  const syntax = ['OR', 'NOT', '-', '(', ')', ',', '"', '*'];

  it('reads what it searched as the same search', async () => {
    const query = fc
      .array(
        fc.oneof(
          { weight: 5, arbitrary: fc.constantFrom(...pieces) },
          fc.constantFrom(...pieces.map((word) => `"${word}"`)),
          { weight: 2, arbitrary: fc.constantFrom(...syntax) },
        ),
        { minLength: 1, maxLength: 9 },
      )
      .chain((words) =>
        fc
          .array(fc.constantFrom(' ', ' ', ' ', ''), {
            minLength: words.length,
            maxLength: words.length,
          })
          .map((spaces) => words.map((word, at) => word + spaces[at]).join('')),
      );
    await fc.assert(
      fc.property(query, (written) => {
        const first = unlessRefused(() => readName(written, index));
        if (!first) return;
        const again = readName(first.query.effectiveQuery, index);
        expect(again.query.effectiveQuery).toBe(first.query.effectiveQuery);
        expect(again.query.match).toBe(first.query.match);
        expect(again.yearLeftOut).toBeUndefined();
      }),
      { numRuns: 5000 },
    );
  });
});
