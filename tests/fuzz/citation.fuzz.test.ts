/**
 * @fileoverview Properties that hold for every citation, however it is written: it is read without
 * an error, in work that grows no faster than its length, and paging through it loses nothing.
 * @module tests/fuzz/citation.fuzz.test
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatLaw } from '@/services/us-code/citation/format-citation.js';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { parseLawCitation } from '@/services/us-code/citation/parse-law-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { sortKey } from '@/services/us-code/citation/section-number.js';
import { CODE } from '../fixtures/citation/code.js';
import { buildIndex } from '../helpers/citation-lookup.js';
import { countWork } from '../helpers/work-meter.js';

const { lookup, units } = buildIndex(CODE);

/** Pieces that citations are made of, and pieces that patterns tend to trip over. */
const FRAGMENTS = [
  '42 U.S.C. ',
  '42 U.S.C. §§ ',
  'U. S. C. ',
  'title 42',
  'Title 5 ',
  'United States Code',
  '§ ',
  '§§ ',
  'section ',
  'sections ',
  '1983',
  '1, ',
  '1395w-4',
  '1–',
  '1a–',
  '1 to ',
  ' through ',
  ', and ',
  ' or ',
  '(a)',
  '(1)(B)',
  '(',
  ')',
  ' (',
  '( ',
  ' note',
  '(note)',
  ' et seq.',
  ' (2018)',
  ' (2018 ed.)',
  ' (Title IX)',
  ' (FISA)',
  ' (ERISA § 502(a)(1)(B))',
  ', as amended',
  ' et al.',
  ' ff.',
  ' nt.',
  ' of the ',
  ' of title 42',
  'Fed. R. ',
  'Civ. P. ',
  'FRCP ',
  'Rule 12',
  'Supp. ',
  'Soc. Sec. ',
  'Admiralty ',
  ' R. ',
  'App. ',
  'App. III ',
  'ch. 21',
  ', subch. VI',
  'part A of ',
  'Reorganization Plan No. 2 of 1970',
  'Rules Governing Section 2254 Cases',
  '28 U.S.C. foll. § 2254',
  'Pub. L. 93-112',
  ', § 504',
  'title IX, ',
  'June 6, 1934, ch. 404',
  ', 87 Stat. 355',
  'C.F.R.',
  '/us/usc/t42/s1983',
  '/us/usc/',
  '/us/pl/93/112',
  '/a',
  '~1',
  '/a~1',
  'https://uscode.house.gov',
  '/view.xhtml?req=granuleid:USC-prelim-title42-section1983',
  '(title:42 section:',
  'https://www.law.cornell.edu/uscode/text/42/',
  'law.cornell.edu/rules/frcp/rule_12',
  'https://www.govinfo.gov/content/pkg/USCODE-2022-title42/html/USCODE-2022-title42',
  '-sec1983',
  '#',
  'c_3',
  '%20',
  '%',
  '-',
  ' - ',
  '—',
  '.',
  ',',
  ';',
  '"',
  ' ',
  '\u00a0',
  '\u200b',
  '\n',
  '0',
  '9',
  'a',
  'I',
  'e\u0301',
  '\u0000',
  '\ufb01',
  '\u{1f600}',
  '\ud800',
] as const;

const fragment = fc.constantFrom(...FRAGMENTS);
const citationLike = fc.array(fragment, { maxLength: 12 }).map((each) => each.join(''));
const anyText = fc.oneof(
  citationLike,
  fc.string({ unit: 'binary', maxLength: 60 }),
  fc
    .tuple(citationLike, fc.string({ unit: 'grapheme', maxLength: 12 }), citationLike)
    .map((parts) => parts.join('')),
);

/** A string with a part in the middle that can be repeated to any length. */
interface Stretchable {
  readonly head: string;
  readonly repeated: string;
  readonly tail: string;
}

const pieces = (minLength: number, maxLength: number) =>
  fc.array(fragment, { minLength, maxLength }).map((each) => each.join(''));
const stretchable: fc.Arbitrary<Stretchable> = fc.record({
  head: pieces(0, 3),
  repeated: pieces(1, 3),
  tail: pieces(0, 2),
});

function stretch({ head, repeated, tail }: Stretchable, length: number): string {
  return head + repeated.repeat(Math.ceil(length / repeated.length)) + tail;
}

/** Longer than what is set aside from a citation at most, after which it is read another way. */
const SHORT = 500;
const GROWTH = 4;

/** Four times the length may take four times the work, with some room, and not sixteen times. */
function expectLinear(read: (text: string) => unknown, text: Stretchable): void {
  const short = countWork(() => read(stretch(text, SHORT)));
  const long = countWork(() => read(stretch(text, SHORT * GROWTH)));
  expect(long).toBeLessThanOrEqual(short * GROWTH * 1.5 + 1000);
}

describe('the work meter', () => {
  it('counts the same work every time', () => {
    const read = () => parseCitation('42 U.S.C. §§ 1981, 1983, and 1985(3) (2018)');
    expect(countWork(read)).toBeGreaterThan(0);
    expect(countWork(read)).toBe(countWork(read));
  });

  it.each([
    ['a pattern that goes back over a run', (text: string) => / +$/.test(text)],
    [
      'a search that starts over at each piece',
      (text: string) => {
        for (let rest = text; rest.length > 1; rest = rest.slice(1)) /x/.test(rest);
      },
    ],
  ])('sees that %s is not linear', (_what, read) => {
    expect(() => expectLinear(read, { head: 'a', repeated: ' ', tail: 'a' })).toThrow();
  });

  it('sees that a single pass is linear', () => {
    expectLinear((text) => text.replace(/ {2}/g, ' '), { head: '', repeated: ' ', tail: '' });
  });
});

describe('parseCitation', () => {
  it('reads every string without an error, and gives it back', () => {
    fc.assert(
      fc.property(anyText, (input) => {
        expect(parseCitation(input).input).toBe(input);
      }),
      { numRuns: 3000 },
    );
  });

  it('takes work in proportion to the length of the string', () => {
    fc.assert(
      fc.property(stretchable, (text) => expectLinear(parseCitation, text)),
      { numRuns: 100 },
    );
  });

  // One long run of each piece, alone and in the places where citations repeat things.
  it.each([
    ['alone', '', ''],
    ['after a section', '42 U.S.C. § 1983', ''],
    ['inside a parenthesis', '42 U.S.C. § 1983 (', ')'],
    ['after a law', 'Pub. L. 93-112, § 504', ''],
    ['after a rule', 'Fed. R. Civ. P. 12', ''],
    ['between a set of rules and a rule', 'Supp. ', ' R. 6'],
    ['after a key', '/us/usc/t42/s1983', ''],
    ['in a link', 'https://uscode.house.gov/us/usc/', ''],
    ['after the # of a link', 'https://www.law.cornell.edu/uscode/text/42/1983#', ''],
    ['in the name of a file', 'https://www.govinfo.gov/content/pkg/USCODE-2022-title42-', '.htm'],
    ['after a chapter', '42 U.S.C. ch. 21', ''],
    ['after a plan', 'Reorg. Plan No. 3 of 1970', ''],
    ['after the name of the habeas rules', 'Rules Governing ', ' Section 2254'],
    ['in parentheses around it all', '(', ')'],
    ['before a title', 'section 1983 ', ' of title 42'],
  ])('takes work in proportion to a long run of anything %s', (_where, head, tail) => {
    for (const repeated of FRAGMENTS) expectLinear(parseCitation, { head, repeated, tail });
  });
});

describe('parseLawCitation', () => {
  it('reads every string without an error', () => {
    fc.assert(
      fc.property(anyText, (input) => {
        const read = parseLawCitation(input);
        expect(read === undefined || /^(?:\d+-\d+|\d{4}-\d\d-\d\d\/\w+)$/.test(read.law)).toBe(
          true,
        );
      }),
      { numRuns: 3000 },
    );
  });

  it('takes work in proportion to the length of the string', () => {
    fc.assert(
      fc.property(stretchable, (text) => expectLinear(parseLawCitation, text)),
      { numRuns: 100 },
    );
  });

  it('reads back every law it prints, with a section before or after it', () => {
    const law = fc.oneof(
      fc
        .tuple(fc.integer({ min: 57, max: 150 }), fc.integer({ min: 1, max: 999 }))
        .map(([congress, number]) => `${congress}-${number}`),
      fc
        .record({
          year: fc.integer({ min: 1789, max: 1956 }),
          month: fc.integer({ min: 1, max: 12 }),
          day: fc.integer({ min: 1, max: 28 }),
          chapter: fc.integer({ min: 1, max: 1200 }),
        })
        .map(({ chapter, day, month, year }) => {
          const [mm, dd] = [month, day].map((part) => String(part).padStart(2, '0'));
          return `${year}-${mm}-${dd}/${chapter}`;
        }),
    );
    fc.assert(
      fc.property(law, fc.integer({ min: 1, max: 9999 }), (key, section) => {
        const citation = formatLaw(key);
        const expected = { citation, law: key, section: String(section), setAside: [] };
        expect(parseLawCitation(citation)).toEqual({ citation, law: key, setAside: [] });
        expect(parseLawCitation(`${citation}, § ${section}`)).toEqual(expected);
        expect(parseLawCitation(`section ${section} of ${citation}`)).toEqual(expected);
      }),
    );
  });
});

describe('sortKey', () => {
  const letters = fc
    .array(fc.constantFrom(...'abcxyz'), { maxLength: 3 })
    .map((each) => each.join(''));
  const part = fc.record({ digits: fc.integer({ min: 1, max: 99_999 }), letters });
  const number = fc.record({ first: part, second: fc.option(part, { nil: undefined }) });
  type SectionNumber = typeof number extends fc.Arbitrary<infer Value> ? Value : never;

  const print = ({ first, second }: SectionNumber) =>
    [first, second].flatMap((each) => (each ? [each.digits + each.letters] : [])).join('–');

  /** Digits by value, then letters by length and alphabet, then the suffix, if there is one. */
  function compare(a: SectionNumber, b: SectionNumber): number {
    const ranks = [a, b].map(({ first, second }) => [
      first.digits,
      first.letters.length,
      first.letters,
      second?.digits ?? -1,
      second?.letters.length ?? -1,
      second?.letters ?? '',
    ]) as [(number | string)[], (number | string)[]];
    const at = ranks[0].findIndex((rank, index) => rank !== ranks[1][index]);
    if (at < 0) return 0;
    return (ranks[0][at] as number) < (ranks[1][at] as number) ? -1 : 1;
  }

  it('compares as text the way the numbers compare by their parts', () => {
    fc.assert(
      fc.property(number, number, (a, b) => {
        const [left, right] = [sortKey(print(a)), sortKey(print(b))];
        expect(left < right ? -1 : Number(left > right)).toBe(compare(a, b));
      }),
      { numRuns: 3000 },
    );
  });
});

describe('resolveCitations', () => {
  it('answers every string once, without an error', () => {
    fc.assert(
      fc.property(fc.array(anyText, { maxLength: 4 }), (inputs) => {
        const { deferred, results } = resolveCitations(inputs, lookup, Number.MAX_SAFE_INTEGER);
        expect(deferred).toEqual([]);
        expect(results.length).toBeGreaterThanOrEqual(inputs.length);
        for (const { guidance, outcome, units: found } of results) {
          expect(found.length > 0).toBe(outcome !== 'not_found' && outcome !== 'unparsed');
          if (outcome !== 'found') expect(guidance).toBeTruthy();
        }
      }),
      { numRuns: 1500 },
    );
  });

  it('takes work in proportion to the length of the string', () => {
    fc.assert(
      fc.property(stretchable, (text) =>
        expectLinear((input) => resolveCitations([input], lookup, 25), text),
      ),
      { numRuns: 50 },
    );
  });

  it('says the same about each provision when a citation is read page by page', () => {
    const NUMBERS =
      '1 1a 1j 2 3 81 1981 1981a 1982 1983 1985(3) 1985(9) 1981-82 1981-83 1395w-4 2000e-99 1531-44 99999 1932 2891'.split(
        ' ',
      );
    const RANGES = ['1981 to 1983', '1 to 10', '1931 to 1933', '2890 to 2893', '4219 to 4226'];
    const citation = fc
      .record({
        title: fc.constantFrom('42', '16', '28', '26', '10', '53'),
        mark: fc.constantFrom('\u{a7} ', '\u{a7}\u{a7} ', 'sections ', ''),
        items: fc.array(fc.constantFrom(...NUMBERS, ...RANGES), { minLength: 1, maxLength: 4 }),
        closing: fc.constantFrom(
          '',
          ' note',
          ' et seq.',
          ' ff.',
          ' (2018)',
          ' note (2018)',
          ' (Title IX), as amended',
          ' (Title IX) ff. (2018)',
        ),
      })
      .map(
        ({ closing, items, mark, title }) => `${title} U.S.C. ${mark}${items.join(', ')}${closing}`,
      );
    const said = (results: ReturnType<typeof resolveCitations>['results']) =>
      results.map(({ guidance, outcome, units: found }) => ({
        guidance,
        outcome,
        keys: found.map(({ subdivision, unit }) => subdivision?.key ?? unit.key),
      }));
    fc.assert(
      fc.property(citation, fc.integer({ min: 1, max: 5 }), (input, maxUnits) => {
        const read: ReturnType<typeof said> = [];
        for (let left: readonly string[] = [input]; left.length > 0; ) {
          const { deferred, results } = resolveCitations(left, lookup, maxUnits);
          expect(results.length).toBeGreaterThan(0);
          read.push(...said(results));
          left = deferred;
        }
        expect(read).toEqual(
          said(resolveCitations([input], lookup, Number.MAX_SAFE_INTEGER).results),
        );
      }),
      { numRuns: 1500 },
    );
  });

  it('loses, repeats, and reorders nothing when a batch is read page by page', () => {
    const numbers = units
      .filter(({ identifier = '', kind }) => kind === 'section' && !/ |\.\.\./.test(identifier))
      .flatMap(({ num, title }) => (num && !title.endsWith('a') ? [[title, num] as const] : []));
    const byTitle = Map.groupBy(numbers, ([title]) => title);
    const list = fc.constantFrom(...byTitle.values()).chain((rows) => {
      const one = fc.constantFrom(...rows.map(([, num]) => num));
      const item = fc.oneof(
        one,
        fc
          .tuple(one, one)
          .map(([a, b]) => (sortKey(a) <= sortKey(b) ? `${a} to ${b}` : `${b} to ${a}`)),
      );
      return fc
        .array(item, { minLength: 1, maxLength: 4 })
        .map((items) => `${rows[0]?.[0]} U.S.C. §§ ${items.join(', ')}`);
    });
    const ids = (results: ReturnType<typeof resolveCitations>['results']) =>
      results.flatMap(({ units: found }) => found.map(({ unit }) => unit.id));

    fc.assert(
      fc.property(
        fc.array(list, { minLength: 1, maxLength: 3 }),
        fc.integer({ min: 1, max: 30 }),
        (batch, maxUnits) => {
          const read: number[] = [];
          let left: readonly string[] = batch;
          while (left.length > 0) {
            const { deferred, results } = resolveCitations(left, lookup, maxUnits);
            expect(ids(results).length).toBeGreaterThan(0);
            read.push(...ids(results));
            left = deferred;
          }
          expect(read).toEqual(
            ids(resolveCitations(batch, lookup, Number.MAX_SAFE_INTEGER).results),
          );
        },
      ),
      { numRuns: 400 },
    );
  });
});
