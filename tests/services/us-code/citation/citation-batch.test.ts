/**
 * @fileoverview Tests for how a batch of citations is cut into calls.
 * @module tests/services/us-code/citation/citation-batch.test
 */

import { describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

const { lookup, units } = buildIndex(CODE);

/** Provisions one call returns, and what it leaves. */
function call(citations: readonly string[], maxUnits: number) {
  const { deferred, results } = resolveCitations(citations, lookup, maxUnits);
  return { deferred, keys: keysOf(results), results };
}

function keysOf(results: ReturnType<typeof resolveCitations>['results']): string[] {
  return results.flatMap(({ units }) =>
    units.map(({ subdivision, unit }) => subdivision?.key ?? unit.key),
  );
}

/** Passes `deferred` back until nothing is left, as a caller would. */
function walk(citations: readonly string[], maxUnits: number) {
  const pages: ReturnType<typeof call>[] = [];
  for (let left = citations; left.length > 0; ) {
    const page = call(left, maxUnits);
    pages.push(page);
    if (pages.length > 200) throw new Error(`No end in sight at ${left.join('; ')}`);
    left = page.deferred;
  }
  return pages;
}

/** Keys of the sections from one to another, in the order the Code prints them. */
function sectionsFrom(first: string, last: string): string[] {
  const keys = units.filter(({ kind }) => kind === 'section').map(({ key }) => key);
  const [start, end] = [keys.indexOf(first), keys.indexOf(last)];
  if (start < 0 || end < start) throw new Error(`The test data has no run ${first} to ${last}`);
  return keys.slice(start, end + 1);
}

const T15 =
  '78a 78b 78c 78c–1 78c–2 78c–3 78c–4 78c–5 78d 78d–1 78d–2 78d–3 78d–4 78d–5 78d–6 78d–7 78d–8 78d–9 78e 78f 78g 78h 78i 78j 78j–1'
    .split(' ')
    .map((number) => `/us/usc/t15/s${number}`);

describe('a call for 25 provisions', () => {
  it('stops a range that is longer and leaves the rest as one range', () => {
    expect(call(['15 U.S.C. §§ 78a-78qq'], 25)).toMatchObject({
      keys: T15,
      deferred: ['15 U.S.C. §§ 78j–2 to 78qq'],
    });
  });

  it('counts a placeholder as one provision, whatever it covers', () => {
    const { deferred, keys } = call(['42 U.S.C. §§ 1 to 20000'], 25);
    expect(keys).toHaveLength(25);
    expect(keys.slice(0, 4)).toEqual([
      '/us/usc/t42/s1...1j',
      '/us/usc/t42/s2',
      '/us/usc/t42/s3 /us/usc/t42/s4',
      '/us/usc/t42/s5',
    ]);
    expect(keys.at(-1)).toBe('/us/usc/t42/s71r');
    expect(deferred).toEqual(['42 U.S.C. §§ 81 to 20000']);
  });

  it('leaves nothing when the page is exactly full', () => {
    const { deferred, keys } = call(['16 U.S.C. §§ 1531-44'], 15);
    expect(keys).toHaveLength(15);
    expect(deferred).toEqual([]);
  });

  it('leaves later citations as they were given', () => {
    const later = ['26 USC  501(c)(3)', 'not a citation', '42 U.S.C. § 1983 (2018)'];
    expect(call(['15 U.S.C. §§ 78a to 78j-1', ...later], 25)).toMatchObject({
      keys: T15,
      deferred: later,
    });
  });

  it('leaves the rest of a range before later citations', () => {
    expect(call(['15 U.S.C. §§ 78a-78qq', '42 U.S.C. § 1983'], 25).deferred).toEqual([
      '15 U.S.C. §§ 78j–2 to 78qq',
      '42 U.S.C. § 1983',
    ]);
  });

  it('does not count answers that return no provision', () => {
    const missing = Array.from({ length: 30 }, (_, index) => `42 U.S.C. § ${90_000 + index}`);
    const { deferred, results } = call([...missing, '42 U.S.C. § 1983'], 25);
    expect(results).toHaveLength(31);
    expect(deferred).toEqual([]);
  });

  it('answers nothing for no citations', () => {
    expect(resolveCitations([], lookup, 25)).toEqual({ results: [], deferred: [] });
  });

  it('stops after 200 answers, though none of them holds a provision', () => {
    const numbers = Array.from({ length: 450 }, (_, index) => 90_000 + index);
    const list = (from: number, to?: number) =>
      `42 U.S.C. §§ ${numbers.slice(from, to).join(', ')}`;
    const first = call([list(0), '1 U.S.C. § 7'], 25);
    expect(first.results).toHaveLength(200);
    expect(new Set(first.results.map(({ outcome }) => outcome))).toEqual(new Set(['not_found']));
    expect(first.deferred).toEqual([list(200), '1 U.S.C. § 7']);
    const last = call(call(first.deferred, 25).deferred, 25);
    expect(last.results).toHaveLength(51);
    expect([last.keys.at(-1), last.deferred]).toEqual(['/us/usc/t1/s7', []]);
  });
});

describe('an ambiguous citation', () => {
  it('is left whole when only part of it would fit', () => {
    expect(call(['1 U.S.C. § 1', '28 U.S.C. § 1932', '1 U.S.C. § 7'], 2)).toMatchObject({
      keys: ['/us/usc/t1/s1'],
      deferred: ['28 U.S.C. § 1932', '1 U.S.C. § 7'],
    });
  });

  it('is left whole at the end of a full page of 25', () => {
    expect(call(['15 U.S.C. §§ 78a to 78j', '8 U.S.C. § 1182(t)'], 25)).toMatchObject({
      keys: T15.slice(0, 24),
      deferred: ['8 U.S.C. § 1182(t)'],
    });
  });

  it('is returned whole when it just fits', () => {
    expect(call(['1 U.S.C. § 1', '28 U.S.C. § 1932', '1 U.S.C. § 7'], 3)).toMatchObject({
      keys: ['/us/usc/t1/s1', '/us/usc/t28/s1932~1', '/us/usc/t28/s1932~2'],
      deferred: ['1 U.S.C. § 7'],
    });
  });

  it('is returned whole when it comes first, however few a call may return', () => {
    expect(call(['28 U.S.C. § 1932', '1 U.S.C. § 7'], 1)).toMatchObject({
      keys: ['/us/usc/t28/s1932~1', '/us/usc/t28/s1932~2'],
      deferred: ['1 U.S.C. § 7'],
    });
  });

  it('is left whole inside a list, with what follows it', () => {
    expect(call(['28 U.S.C. §§ 1931, 1932, 1930'], 2)).toMatchObject({
      keys: ['/us/usc/t28/s1931'],
      deferred: ['28 U.S.C. §§ 1932, 1930'],
    });
  });
});

describe('a call for one provision', () => {
  it('takes one from a list and leaves the others as one list', () => {
    expect(call(['42 U.S.C. §§ 1981, 1983, and 1985(3)', '1 U.S.C. § 1'], 1)).toMatchObject({
      keys: ['/us/usc/t42/s1981'],
      deferred: ['42 U.S.C. §§ 1983, 1985(3)', '1 U.S.C. § 1'],
    });
  });

  it('takes one from a range and leaves the others as one range', () => {
    expect(call(['42 U.S.C. §§ 1981 to 1983'], 1)).toMatchObject({
      keys: ['/us/usc/t42/s1981'],
      deferred: ['42 U.S.C. §§ 1981a to 1983'],
    });
  });

  it('gets past two sections with one number', () => {
    expect(walk(['28 U.S.C. §§ 1931 to 1933'], 1).map(({ keys }) => keys)).toEqual([
      ['/us/usc/t28/s1931'],
      ['/us/usc/t28/s1932~1'],
      ['/us/usc/t28/s1932~2'],
    ]);
  });
});

describe('passing deferred back until nothing is left', () => {
  const RANGES = [
    ['15 U.S.C. §§ 78a-78qq', '/us/usc/t15/s78a', '/us/usc/t15/s78qq'],
    ['16 U.S.C. §§ 1531-44', '/us/usc/t16/s1531', '/us/usc/t16/s1544'],
    // Opens and goes on with placeholders for ranges and lists.
    ['42 U.S.C. §§ 1 to 99999', '/us/usc/t42/s1...1j', '/us/usc/t42/s19531'],
    ['42 U.S.C. §§ 1c to 63', '/us/usc/t42/s1...1j', '/us/usc/t42/s63'],
    // Live sections inside the bounds of a repealed range.
    ['26 U.S.C. §§ 4219 to 4226', '/us/usc/t26/s4219', '/us/usc/t26/s4226'],
    // Two sections with one number.
    ['28 U.S.C. §§ 1930 to 1999', '/us/usc/t28/s1930', '/us/usc/t28/s1932~2'],
    // A placeholder for 2891 and 2892 that stands after 2893.
    ['10 U.S.C. §§ 2890 to 2893', '/us/usc/t10/s2890', '/us/usc/t10/s2891 /us/usc/t10/s2892'],
  ] as const;

  it.each(
    RANGES.flatMap((range) => [1, 2, 3, 7, 25].map((maxUnits) => [...range, maxUnits] as const)),
  )('returns each provision of %s once and in order', (range, first, last, maxUnits) => {
    const pages = walk([range], maxUnits);
    expect(pages.flatMap(({ keys }) => keys)).toEqual(sectionsFrom(first, last));
    for (const { keys } of pages) {
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.length).toBeLessThanOrEqual(maxUnits);
    }
  });

  it.each([1, 2, 3, 4, 25])('goes through a mixed batch in order, %i at a time', (maxUnits) => {
    const batch = [
      '42 U.S.C. §§ 1981, 1982 to 1984, 1988',
      '28 U.S.C. § 1932',
      '8 U.S.C. § 1182(t)(1)',
      '42 U.S.C. § 99999',
      'FRCP 5',
    ];
    const results = walk(batch, maxUnits).flatMap((page) => page.results);
    expect(
      results.map(({ outcome, units: found }) =>
        [outcome, ...found.map(({ subdivision, unit }) => subdivision?.key ?? unit.key)].join(' '),
      ),
    ).toEqual([
      'found /us/usc/t42/s1981',
      'found /us/usc/t42/s1982',
      'found /us/usc/t42/s1983',
      'found /us/usc/t42/s1984',
      'found /us/usc/t42/s1988',
      'ambiguous /us/usc/t28/s1932~1 /us/usc/t28/s1932~2',
      'ambiguous /us/usc/t8/s1182/t/1~1 /us/usc/t8/s1182/t/1~2',
      'not_found',
      'found /us/usc/t28a/courtRules/Civil/rule5~1',
    ]);
  });

  const EDITION = '(2018) was set aside. The text is current through the release point.';
  const NOTE =
    'The citation points to a note under this section. Pass notes with a topic or number to read one; detail: "auto" lists them.';
  const ET_SEQ =
    'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.';

  it.each([
    ['42 U.S.C. §§ 1981, 1982, 1983 (2018)', [EDITION, EDITION, EDITION]],
    ['42 U.S.C. §§ 1981, 1982, 1983 note', [undefined, undefined, NOTE]],
    ['42 U.S.C. §§ 1981 to 1983 (2018)', [EDITION, EDITION, EDITION, EDITION]],
    ['42 U.S.C. §§ 1981 to 1983 note', [undefined, undefined, undefined, NOTE]],
    ['42 U.S.C. §§ 1981 to 1981a, 1983 note', [undefined, undefined, NOTE]],
    ['42 U.S.C. 1981 et seq., 1982 et seq., 1983 et seq.', [ET_SEQ, ET_SEQ, ET_SEQ]],
    [
      '42 U.S.C. 1981 et seq., 1982, 1983 et seq. (2018)',
      [`${ET_SEQ} ${EDITION}`, EDITION, `${ET_SEQ} ${EDITION}`],
    ],
    ['sections 1981 et seq. and 1983 et seq. of title 42', [ET_SEQ, ET_SEQ]],
    [
      'sections 1981 et seq. and 1983 et seq. of title 42 (2018)',
      [`${ET_SEQ} ${EDITION}`, `${ET_SEQ} ${EDITION}`],
    ],
    ['42 U.S.C. 1981 et seq., 1983 note', [ET_SEQ, NOTE]],
    ['42 U.S.C. §§ 1981-1982 et seq., 1983 note', [undefined, undefined, ET_SEQ, NOTE]],
    // The second § 1932 can only be asked for by its key.
    ['28 U.S.C. §§ 1931 to 1933 (2018)', [EDITION, EDITION, EDITION]],
    ['28 U.S.C. §§ 1931 to 1933 note', [undefined, undefined, NOTE]],
  ])('still reports what was set aside from %s', (citation, guidance) => {
    const said = (maxUnits: number) =>
      walk([citation], maxUnits).flatMap(({ results }) => results.map((each) => each.guidance));
    expect(said(25)).toEqual(guidance);
    expect(said(2)).toEqual(guidance);
    expect(said(1)).toEqual(guidance);
  });

  it('defers per-item et seq. without doubling a trailing et seq.', () => {
    expect(call(['sections 1981 et seq. and 1983 et seq. of title 42'], 1).deferred).toEqual([
      '42 U.S.C. § 1983 et seq.',
    ]);
    expect(call(['42 U.S.C. 1981 et seq., 1982 et seq., 1983 et seq.'], 1).deferred).toEqual([
      '42 U.S.C. § 1982 et seq., 1983 et seq.',
    ]);
  });

  it.each([
    ['26 U.S.C. § 501(c)(3) to (c)(9), (d)', 3, '26 U.S.C. § 501(c)(6) to (c)(9), 501(d)'],
    ['5 U.S.C. §§ 552(b)(6), (7)(C), (8) (2018)', 1, '5 U.S.C. §§ 552(b)(7)(C), 552(b)(8) (2018)'],
    ['Supp. R. E(4)(a) to (f) note', 5, 'Fed. R. Civ. P. Supp. Rule E(4)(f) (Admiralty) note'],
    ['Fed. R. Civ. P. 12(b)(6), (c), 5', 1, 'Fed. R. Civ. P. 12(c), 5'],
  ])('leaves the rest of %s as one citation', (citation, maxUnits, deferred) => {
    expect(call([citation], maxUnits).deferred).toEqual([deferred]);
    const said = (size: number) =>
      walk([citation], size).flatMap(({ results }) =>
        results.map(({ guidance, outcome, units: found }) => [
          outcome,
          guidance,
          keysOf([{ input: '', outcome, units: found }]),
        ]),
      );
    for (const size of [1, 2, 3]) expect(said(size)).toEqual(said(25));
  });

  it('leaves a citation with its heading as it was given', () => {
    const civil = '42 U.S.C. § 1983: Civil action for deprivation of rights';
    const tax =
      '26 U.S.C. § 501(c)(3), (d): Exemption from tax on corporations, certain trusts, etc.';
    expect(call([`${civil}; ${tax}`, civil], 1)).toMatchObject({
      keys: ['/us/usc/t42/s1983'],
      // The period that closes a text is no part of it.
      deferred: [tax.slice(0, -1), civil],
    });
    expect(call([tax], 1)).toMatchObject({
      keys: ['/us/usc/t26/s501/c/3'],
      deferred: ['26 U.S.C. § 501(d)'],
    });
  });

  it('leaves later citations of one text as they stand in it', () => {
    const text = 'Civil Rights Act, 42 U.S.C. §§ 1981, 1983; FRCP 5, 12(c); 28 U.S.C. § 1932';
    expect(call([text, '1 U.S.C. § 1'], 1).deferred).toEqual([
      '42 U.S.C. § 1983',
      'FRCP 5, 12(c)',
      '28 U.S.C. § 1932',
      '1 U.S.C. § 1',
    ]);
  });

  it('does not turn a wrong number into a range', () => {
    // Without a plural mark, 1981-82 is one number, which does not exist.
    const outcomes = (maxUnits: number) =>
      walk(['42 U.S.C. § 1983, 1981-82'], maxUnits).flatMap(({ results }) =>
        results.map(({ outcome }) => outcome),
      );
    expect(outcomes(25)).toEqual(['found', 'not_found']);
    expect(outcomes(1)).toEqual(['found', 'not_found']);
  });
});
