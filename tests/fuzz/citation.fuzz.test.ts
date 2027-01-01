/**
 * @fileoverview Properties that hold for every citation, however it is written: it is read without
 * an error, in work that grows no faster than its length, and paging through it loses nothing.
 * @module tests/fuzz/citation.fuzz.test
 */

import { DatabaseSync } from 'node:sqlite';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { formatLaw } from '@/services/us-code/citation/format-citation.js';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { parseLawCitation } from '@/services/us-code/citation/parse-law-citation.js';
import { parseNamedLaw } from '@/services/us-code/citation/parse-named-law.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { sortKey } from '@/services/us-code/citation/section-number.js';
import { IndexReader } from '@/services/us-code/index-reader.js';
import { NamedLaws } from '@/services/us-code/named-laws.js';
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
  'R.S. ',
  'Rev. Stat. ',
  'of the Revised Statutes',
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
  ' et. seq.',
  'See ',
  'see also ',
  'See, e.g., ',
  'but see ',
  'cf. ',
  'accord ',
  'former ',
  'under ',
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
  '; ',
  ' & ',
  ' and (7)(C)',
  '(b)(6)',
  '(l)(2)(B)(i), (ii)',
  ' and 28 U.S.C. § 1331',
  ' and section 552',
  'UCMJ ',
  ' art. 120',
  'Article 120, ',
  '17 C.F.R. § 240',
  'Fed. R. ',
  'Civ. P. ',
  'FRCP ',
  'Rule 12',
  'Rule 702. Testimony by Expert Witnesses',
  ' | Federal Rules of Evidence | US Law | LII',
  'Supp. ',
  'Suppl. ',
  'Supplemental Rules ',
  'for Admiralty or Maritime Claims ',
  'of the Fed. R. Civ. P. ',
  'the ',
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
  ': ',
  ': Civil action for deprivation of rights',
  '...',
  '\u2026',
  ' | ',
  ' | U.S. Code | US Law | LII',
  " advisory committee's note",
  ' to 2000 amendment',
  'Committee Notes on Rules\u2014',
  'Aug. 14, 1935, ch. 531',
  ', § 504',
  'title IX, ',
  'div. BB, title I, ',
  'title I of division FF of ',
  'tit. VII, ',
  'subtit. B, ',
  'pt. III, ',
  'subpt. 1, ',
  'subdiv. A, ',
  'ch. III, ',
  'subch. V, ',
  'subchap. III, ',
  'June 6, 1934, ch. 404',
  'Clean Air Act',
  'Act of 1973, Part II, ',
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

/** A lookup that counts how often a provision's markup or words are read. */
function countReads(): { readonly lookup: typeof lookup; reads(): number } {
  let count = 0;
  const read = <Value>(value: Value): Value => {
    count++;
    return value;
  };
  return {
    lookup: {
      ...lookup,
      outline: (id) => read(lookup.outline(id)),
      text: (id) => read(lookup.text(id)),
    },
    reads: () => count,
  };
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
  it('reads every string without an error, and gives it back', async () => {
    await fc.assert(
      fc.property(anyText, (input) => {
        expect(parseCitation(input).input).toBe(input);
      }),
      { numRuns: 3000 },
    );
  });

  it('takes work in proportion to the length of the string', async () => {
    await fc.assert(
      fc.property(stretchable, (text) => expectLinear(parseCitation, text)),
      { numRuns: 100 },
    );
  });

  // One long run of each piece, alone and in the places where citations repeat things.
  describe.each([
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
  ])('long runs %s', (_where, head, tail) => {
    it.each(FRAGMENTS)('takes linear work for fragment %# (%j)', (repeated) => {
      expectLinear(parseCitation, { head, repeated, tail });
    });
  });
});

describe('lists and several citations', () => {
  /** What the patterns for joints, openings, and names could go back over. */
  it.each([
    ['joints that open nothing', '42 U.S.C. § 1983', ', and ', ''],
    ['marks without a title', '42 U.S.C. § 1983', ', section 1', ''],
    ['marks before one title', '42 U.S.C. § 1983', ', section 1', ' of title 5'],
    ['a long way to a title', '42 U.S.C. § 1983 and section 1', ' a', ' of title 5'],
    ['articles without the Code', '10 U.S.C. § 920', ', article 1', ''],
    ['rules without a set', 'Fed. R. Civ. P. 12', ', rule 1', ' of the '],
    ['parentheses that stay open', '42 U.S.C. § 1983 ', '(; ', ''],
    ['parentheses that close nothing', '42 U.S.C. § 1983', '); ', ''],
    ['subdivisions', '5 U.S.C. § 552(b)(1)', ', (2)', ''],
    ['ranges', '5 U.S.C. § 552(b)(1)', '–(2)', ''],
    ['whole citations', '', '42 U.S.C. § 1983; ', ''],
    ['names of laws', '', 'Pub. L. 88-352, 42 U.S.C. § 2000e and ', ''],
    ['names that open nothing', 'Clean Air Act', ', 42 U.S.C. § 1 x', ''],
    ['a name with a list of labels', 'ERISA § 502(a)', ', (b)', ', 29 U.S.C. § 1132'],
    ['spaces', '42 U.S.C. § 1983 and', ' ', '28 U.S.C. § 1331'],
    ['line breaks', '42 U.S.C. § 1983', ';\n', '28 U.S.C. § 1331'],
    ['CRLF line breaks', 'See ', '\r\n', '42 U.S.C. § 1983'],
    ['long line ending in newline', 'See ', 'a', '\n'],
    ['names of the supplemental rules', '', 'Supp. R. ', '6'],
    ['supplemental rules with no rule number', 'Fed. R. Civ. P. ', 'Supp. R. ', ''],
    ['words of the name of a set', 'Supp. ', 'Certain Claims ', 'R. 6'],
    ['words behind a rule that name its set', 'Rule G of the Supplemental Rules', ' of', ''],
    ['names of sets in a list', 'Rule 5', ', the Fed. R. Civ. P. Supp. R.', ''],
    ['openings of the name of a set', '42 U.S.C. § 1983', ', the Supp. Fed.', ''],
    ['parentheses behind a rule', 'Supp. R. 5', ' (Social Security)', ''],
    ['habeas rule list with no governing clause', 'Rule 1', ', 2', ''],
    ['per-item et seq. lists', '42 U.S.C. ', '1983 et seq., ', '1984 et seq.'],
    ['per-item ff. lists', '42 U.S.C. ', '1983 ff., ', '1984 ff.'],
    ['repeated signals', '', 'See, e.g., ', '42 U.S.C. § 1983'],
    ['signal followed by spaces', 'See,', ' ', '42 U.S.C. § 1983'],
  ])('take work in proportion to a run of %s', (_what, head, repeated, tail) => {
    const work = (length: number) =>
      countWork(() => parseCitation(stretch({ head, repeated, tail }, length)));
    const [short, long] = [work(5000), work(40_000)];
    expect(long).toBeLessThanOrEqual(short * 8 * 1.5);
  });

  it('settle a list with a bounded number of looks into the provision', () => {
    const { lookup: counted, reads } = countReads();
    // Two levels fit each (ii), and (a)(6)(A) has both (i) and (ii).
    const list = '5 U.S.C. § 552(a)(6)(A)(i)'.concat(', (aa)(6)(A)(ii), (i)'.repeat(2000));
    resolveCitations([list], counted, 25);
    expect(reads()).toBeLessThan(2000);
  });
});

describe('parseLawCitation', () => {
  it('reads every string without an error', async () => {
    await fc.assert(
      fc.property(anyText, (input) => {
        const read = parseLawCitation(input);
        expect(read === undefined || /^(?:\d+-\d+|\d{4}-\d\d-\d\d\/\w+|rs)$/.test(read.law)).toBe(
          true,
        );
      }),
      { numRuns: 3000 },
    );
  });

  it('takes work in proportion to the length of the string', async () => {
    await fc.assert(
      fc.property(stretchable, (text) => expectLinear(parseLawCitation, text)),
      { numRuns: 100 },
    );
  });

  it('reads back every law it prints, with a section before or after it', async () => {
    const law = fc.oneof(
      fc.constant('rs'),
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
    await fc.assert(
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

describe('parseNamedLaw', () => {
  it('takes work in proportion to the length of the string', async () => {
    await fc.assert(
      fc.property(stretchable, (text) => expectLinear(parseNamedLaw, text)),
      { numRuns: 100 },
    );
    for (const repeated of FRAGMENTS) {
      expectLinear(parseNamedLaw, { head: 'Clean Air Act, § 111', repeated, tail: '' });
    }
  });

  it('finds the name, the section, and the parts in every order they are written in', async () => {
    const name = fc
      .tuple(
        fc.array(fc.constantFrom('Clean', 'Air,', 'and', 'Water', 'Safe-Harbor', '(NET)', '7(a)'), {
          minLength: 1,
          maxLength: 5,
        }),
        fc.constantFrom('Act', 'Act of 1973', 'Amendments, 1947', 'Code'),
      )
      .map(([words, end]) => `X ${words.join(' ')} ${end}`);
    const cited = fc.record({
      name,
      section: fc.integer({ min: 1, max: 9999 }),
      titleWord: fc.constantFrom('title', 'tit.'),
      title: fc.option(fc.constantFrom('I', 'VII', '4'), { nil: undefined }),
      order: fc.constantFrom('before', 'after', 'around'),
      law: fc.option(fc.constantFrom('93-112', '104-1'), { nil: undefined }),
    });
    await fc.assert(
      fc.property(cited, ({ law, name: given, order, section, title, titleWord }) => {
        const inTitle = title === undefined ? '' : `${titleWord} ${title}`;
        const named = law === undefined ? given : `${given}, Pub. L. ${law}`;
        const text = {
          before: `section ${section} of ${inTitle && `${inTitle} of `}the ${named}`,
          after: `${named}, ${inTitle && `${inTitle}, `}§ ${section}`,
          around: `${inTitle && `${inTitle} of the `}${named}, § ${section}`,
        }[order];
        const read = parseNamedLaw(text);
        const folded = given.replaceAll('-', '–');
        if (read?.kind === 'with_law') {
          expect([read.name, read.law.law, read.law.section]).toEqual([
            folded,
            law,
            String(section),
          ]);
          expect(read.law.setAside).toEqual(title === '4' ? [inTitle] : []);
          expect(read.law.scope?.title).toBe(title === '4' ? undefined : title);
          return;
        }
        // `7(a)` beside a law can be a label, so that such a name is not left out.
        if (law !== undefined) expect(given).toMatch(/7\(a\)|\(NET\) (?![A-Z])/);
        else {
          const last = read?.readings.at(-1);
          expect([last?.name, read?.section]).toEqual([folded, String(section)]);
          expect(last?.setAside).toEqual(title === '4' ? [inTitle] : []);
          expect(last?.scope?.title).toBe(title === '4' ? undefined : title);
        }
      }),
      { numRuns: 2000 },
    );
  });
});

describe('names by their words', () => {
  const NAMES = [
    'Dodd-Frank Wall Street Reform and Consumer Protection Act',
    'Robert T. Stafford Disaster Relief and Emergency Assistance Act',
    'Securities Exchange Act of 1934',
    'Labor Management Relations Act, 1947',
    'Veterans’ Benefits Act of 1957',
    'National Defense Authorization Act for Fiscal Year 1987',
  ];
  const db = new DatabaseSync(':memory:');
  db.exec(
    'CREATE TABLE names(id INTEGER PRIMARY KEY, name TEXT, unit INTEGER, note INTEGER, law TEXT)',
  );
  const insert = db.prepare('INSERT INTO names(name, unit, law) VALUES (?, 1, ?)');
  for (const [at, name] of NAMES.entries()) insert.run(name, `90-${at + 1}`);
  const names = new NamedLaws(new IndexReader(db));
  afterAll(() => db.close());

  const found = (name: string) => names.findByWords([{ name, setAside: [] }]);

  it('finds a name by any of its words, in any order, case, and with any marks between them', async () => {
    const shortened = fc.constantFrom(...NAMES).chain((name) => {
      const words = name.split(/[^A-Za-z0-9’]+/);
      // The first word of each tells something about the act.
      return fc.record({
        name: fc.constant(name),
        words: fc
          .shuffledSubarray(words.slice(1))
          .chain((some) =>
            fc.shuffledSubarray([...some, words[0] as string], { minLength: some.length + 1 }),
          ),
        joint: fc.constantFrom(' ', ', ', '-', ' — ', '  ', '/', ' (', '. '),
        // One word in capitals alone can be an acronym, which is another word.
        isLower: fc.boolean(),
      });
    });
    await fc.assert(
      fc.property(shortened, ({ isLower, joint, name, words }) => {
        const given = words.join(joint);
        const match = found(isLower ? given.toLowerCase() : given);
        expect(match?.rows.map((row) => row.name)).toContain(name);
        expect(match?.words).toMatch(/^[a-z0-9]+(?: [a-z0-9]+)*$/);
      }),
      { numRuns: 1000 },
    );
  });

  it('gives only names with every word, whatever is asked for', async () => {
    const own = (name: string) =>
      name
        .toLowerCase()
        .replaceAll('’', '')
        .split(/[^a-z0-9]+/);
    const word = fc.constantFrom(...NAMES.flatMap(own).filter((each) => /^[a-z]+$/.test(each)));
    await fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 3 }), (words) => {
        const holding = NAMES.filter((name) => words.every((each) => own(name).includes(each)));
        const isName = words.some(
          (each) => each.length > 1 && !['act', 'and', 'for', 'of'].includes(each),
        );
        const rows = found(words.join(' '))?.rows ?? [];
        expect(rows.map(({ name }) => name)).toEqual(isName ? holding : []);
      }),
      { numRuns: 1000 },
    );
    await fc.assert(
      fc.property(anyText, (text) => {
        found(text);
      }),
      { numRuns: 500 },
    );
  });

  it('takes work in proportion to the length of the name', async () => {
    found('Exchange Act');
    await fc.assert(
      fc.property(stretchable, (text) => expectLinear(found, text)),
      { numRuns: 100 },
    );
    for (const repeated of [...FRAGMENTS, 'of 1934 ', 'as amended', 'the ', '& ', "'", ',']) {
      expectLinear(found, { head: 'Exchange Act', repeated, tail: '' });
    }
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

  it('compares as text the way the numbers compare by their parts', async () => {
    await fc.assert(
      fc.property(number, number, (a, b) => {
        const [left, right] = [sortKey(print(a)), sortKey(print(b))];
        expect(left < right ? -1 : Number(left > right)).toBe(compare(a, b));
      }),
      { numRuns: 3000 },
    );
  });
});

describe('resolveCitations', () => {
  it('answers every string once, without an error', async () => {
    await fc.assert(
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

  it('takes work in proportion to the length of the string', async () => {
    await fc.assert(
      fc.property(stretchable, (text) =>
        expectLinear((input) => resolveCitations([input], lookup, 25), text),
      ),
      { numRuns: 50 },
    );
  });

  it('says the same about each provision when a citation is read page by page', async () => {
    const NUMBERS =
      '1396a(a)(10)(A)(ii)(I),(V),(a) 501(c)(3)-(6),(d) 501(c)(28)to(99) 1182(t)(1)through(3) 1 1a 1j 2 3 81 1981 1981a 1982 1983 1985(3) 1985(9) 1981-82 1981-83 1395w-4 2000e-99 1531-44 99999 1932 2891'
        .split(' ')
        .map((item) => item.replace(/to|through/, ' $& '));
    const RANGES = ['1981 to 1983', '1 to 10', '1931 to 1933', '2890 to 2893', '4219 to 4226'];
    const ET_SEQ_ITEMS = ['1981 et seq.', '1982 et. seq.', '1983 ff.', '1 et seq.', '1932 et seq.'];
    const citation = fc
      .record({
        title: fc.constantFrom('42', '16', '28', '26', '10', '53'),
        mark: fc.constantFrom('\u{a7} ', '\u{a7}\u{a7} ', 'sections ', ''),
        items: fc.array(fc.constantFrom(...NUMBERS, ...RANGES, ...ET_SEQ_ITEMS), {
          minLength: 1,
          maxLength: 4,
        }),
        beforeTitle: fc.boolean(),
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
      .map(({ beforeTitle, closing, items, mark, title }) =>
        beforeTitle
          ? `sections ${items.join(', ')} of title ${title}${closing}`
          : `${title} U.S.C. ${mark}${items.join(', ')}${closing}`,
      );
    const said = (results: ReturnType<typeof resolveCitations>['results']) =>
      results.map(({ guidance, outcome, units: found }) => ({
        guidance,
        outcome,
        keys: found.map(({ subdivision, unit }) => subdivision?.key ?? unit.key),
      }));
    await fc.assert(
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

  it('loses, repeats, and reorders nothing when a batch is read page by page', async () => {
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

    await fc.assert(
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
