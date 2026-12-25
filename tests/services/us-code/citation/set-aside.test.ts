/**
 * @fileoverview Tests for the words around a citation: which are set aside and named, and which
 * could be part of the citation and are therefore refused.
 * @module tests/services/us-code/citation/set-aside.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex, type FixtureUnit } from '../../../helpers/citation-lookup.js';

const NOTHING = { etSeq: false, note: false };

function setAside(input: string) {
  return parseCitation(input).setAside;
}

/** What a citation names, as `<title> § <number>(<path>)`, one string for each item. */
function named(input: string): string[] {
  const parsed = parseCitation(input);
  if (parsed.kind !== 'sections') return [parsed.kind];
  const print = (labels: readonly string[]) => labels.map((label) => `(${label})`).join('');
  return parsed.items.map((item) => {
    if (item.kind === 'range') return `${parsed.title} §§ ${item.from} to ${item.to}`;
    if (item.kind === 'subdivision') return `${item.isEnd ? 'to' : 'and'} ${print(item.labels)}`;
    return `${parsed.title} § ${item.number}${print(item.path)}`;
  });
}

describe('words before a citation', () => {
  it.each([
    ['Clean Air Act, 42 U.S.C. §§ 7401-7671q', '42 § 7401–7671q', 'Clean Air Act'],
    [
      'section 504 of the Rehabilitation Act of 1973 (29 U.S.C. 794)',
      '29 § 794',
      'section 504 of the Rehabilitation Act of 1973',
    ],
    [
      'ERISA § 502(a)(1)(B), 29 U.S.C. § 1132(a)(1)(B)',
      '29 § 1132(a)(1)(B)',
      'ERISA § 502(a)(1)(B)',
    ],
    [
      'ERISA § 502(a)(1)(B) and (a)(3), 29 U.S.C. § 1132(a)',
      '29 § 1132(a)',
      'ERISA § 502(a)(1)(B) and (a)(3)',
    ],
    ['Pub. L. 88-352, 42 U.S.C. § 2000e', '42 § 2000e', 'Pub. L. 88–352'],
    ['Federal Reserve Act, 12 U.S.C. § 221', '12 § 221', 'Federal Reserve Act'],
    [
      'Administrative Procedure Act (APA), 5 U.S.C. § 706',
      '5 § 706',
      'Administrative Procedure Act (APA)',
    ],
    [
      'Clean Air Act (the “Act”) § 111, 42 U.S.C. § 7411',
      '42 § 7411',
      'Clean Air Act (the Act) § 111',
    ],
    ['R.S. § 1979, 42 U.S.C. § 1983', '42 § 1983', 'R.S. § 1979'],
    ['R.S. 2477 (43 U.S.C. § 932)', '43 § 932', 'R.S. 2477'],
    ['R.S. §§ 47, 48, 2 U.S.C. § 5307', '2 § 5307', 'R.S. §§ 47, 48'],
    ['Rev. Stat. § 1979, 42 U.S.C. § 1983', '42 § 1983', 'Rev. Stat. § 1979'],
    ['See 42 U.S.C. § 1983', '42 § 1983', 'See'],
    ['See, e.g., 28 U.S.C. § 1331', '28 § 1331', 'See, e.g.'],
    ['cf. 28 U.S.C. § 1331', '28 § 1331', 'cf.'],
  ])('are set aside when they only name the law: %s', (input, citation, lead) => {
    expect(named(input)).toEqual([citation]);
    expect(setAside(input)).toEqual({ ...NOTHING, lead });
  });

  it('are set aside beside what closes the citation', () => {
    expect(setAside('Civil Rights Act of 1964, 42 U.S.C. § 2000e et seq. (2018)')).toEqual({
      edition: '(2018)',
      etSeq: true,
      lead: 'Civil Rights Act of 1964',
      note: false,
    });
    expect(setAside('ERISA (29 U.S.C. 1001 et seq.)')).toEqual({
      etSeq: true,
      lead: 'ERISA',
      note: false,
    });
  });

  it.each([
    'former 42 U.S.C. § 1973',
    'formerly codified at 42 U.S.C. § 1973',
    'the former Voting Rights Act, 42 U.S.C. § 1973',
    'paragraph (2) of section 504 of the Rehabilitation Act (29 U.S.C. 794)',
    'section 5 of 42 U.S.C. § 1983',
    'and 42 U.S.C. § 1983',
    'former R.S. § 1979, 42 U.S.C. § 1983',
    'A.R.S. § 13-1105, 42 U.S.C. § 1983',
    'Copyright Act (UK), 17 U.S.C. § 107',
    'Clean Air Act (CWA), 42 U.S.C. § 7411',
    // The Code prints the rules too, so these cite two of its provisions.
    'under Fed. R. Evid. 702, 28 U.S.C. § 1331',
    'motion under FRCP 12(b)(6), 28 U.S.C. § 1331',
    'the Federal Rules of Criminal Procedure (18 U.S.C. § 3771)',
    // Longer than any name, and it would be repeated with each provision of a list.
    `${'Act '.repeat(80)}, 42 U.S.C. § 1983`,
  ])('are refused when they can change what is cited: %s', (input) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'unparsed', reason: 'lead' });
  });

  it('do not go with what is left for another call', () => {
    const { lookup } = buildIndex(CODE);
    const { deferred } = resolveCitations(['Civil Rights Act, 42 U.S.C. §§ 1981-1983'], lookup, 1);
    expect(deferred).toEqual(['42 U.S.C. §§ 1981a to 1983']);
    const withSignal = resolveCitations(
      ['See Civil Rights Act, 42 U.S.C. §§ 1981-1983'],
      lookup,
      1,
    );
    expect(withSignal.deferred).toEqual(['42 U.S.C. §§ 1981a to 1983']);
    expect(withSignal.results[0]?.guidance).toBe(
      '"See" and "Civil Rights Act" were set aside. The text is current through the release point.',
    );
  });
});

describe('words after a section', () => {
  it.each([
    ['42 U.S.C. § 1983 (Civil Rights Act of 1871)', '42 § 1983', ['(Civil Rights Act of 1871)']],
    // The year of an act is not an edition.
    ['42 U.S.C. § 2000e (Civil Rights Act of 1964)', '42 § 2000e', ['(Civil Rights Act of 1964)']],
    ['20 U.S.C. § 1681(a) (Title IX)', '20 § 1681(a)', ['(Title IX)']],
    [
      '29 U.S.C. § 1132(a)(1)(B) (ERISA § 502(a)(1)(B))',
      '29 § 1132(a)(1)(B)',
      ['(ERISA § 502(a)(1)(B))'],
    ],
    ['29 U.S.C. § 1132 (ERISA 502(a) (1))', '29 § 1132', ['(ERISA 502(a) (1))']],
    [
      '29 U.S.C. § 794 (Section 504 of the Rehabilitation Act)',
      '29 § 794',
      ['(Section 504 of the Rehabilitation Act)'],
    ],
    ['42 U.S.C. § 1983 (R.S. § 1979)', '42 § 1983', ['(R.S. § 1979)']],
    ['12 U.S.C. § 93(a) (R.S. § 5239(a))', '12 § 93(a)', ['(R.S. § 5239(a))']],
    ['43 U.S.C. § 932 (RS 2477)', '43 § 932', ['(RS 2477)']],
    ['5 U.S.C. § 552 (FOIA)', '5 § 552', ['(FOIA)']],
    ['5 U.S.C. § 552(b)(6) (FOIA)', '5 § 552(b)(6)', ['(FOIA)']],
    ['section 552 of title 5 (FOIA)', '5 § 552', ['(FOIA)']],
    ['47 U.S.C. § 230(c)(1), as amended', '47 § 230(c)(1)', ['as amended']],
    ['47 U.S.C. § 230 (as amended)', '47 § 230', ['(as amended)']],
    ['42 U.S.C. § 1983 et al.', '42 § 1983', ['et al']],
    [
      '29 U.S.C. § 1001 (ERISA) (codified as amended)',
      '29 § 1001',
      ['(ERISA)', '(codified as amended)'],
    ],
  ])('are named and do not change what is cited: %s', (input, citation, words) => {
    expect(named(input)).toEqual([citation]);
    expect(setAside(input)).toEqual({ ...NOTHING, words });
  });

  it.each([
    ['50 U.S.C. § 1801 et seq. (FISA)', { etSeq: true, note: false, words: ['(FISA)'] }],
    ['50 U.S.C. § 1801 (FISA) et seq.', { etSeq: true, note: false, words: ['(FISA)'] }],
    [
      '20 U.S.C. § 1681 (Title IX) (2018)',
      { ...NOTHING, edition: '(2018)', words: ['(Title IX)'] },
    ],
    [
      '20 U.S.C. § 1681 (2018) (Title IX)',
      { ...NOTHING, edition: '(2018)', words: ['(Title IX)'] },
    ],
    [
      '20 U.S.C. § 1681, as amended (2018)',
      { ...NOTHING, edition: '(2018)', words: ['as amended'] },
    ],
    ['20 U.S.C. § 1681 note (Title IX)', { etSeq: false, note: true, words: ['(Title IX)'] }],
  ])('stand beside what else is set aside, in any order: %s', (input, expected) => {
    expect(named(input)).toHaveLength(1);
    expect(parseCitation(input).kind).toBe('sections');
    expect(setAside(input)).toEqual(expected);
  });

  it('belong to every section of a list', () => {
    expect(named('42 U.S.C. §§ 1981, 1983 (Civil Rights Acts)')).toEqual([
      '42 § 1981',
      '42 § 1983',
    ]);
    expect(setAside('42 U.S.C. §§ 1981, 1983 (Civil Rights Acts)')).toEqual({
      ...NOTHING,
      words: ['(Civil Rights Acts)'],
    });
  });

  it('belong to every subdivision of a list, and to the last of several citations', () => {
    expect(named('5 U.S.C. § 552 (b)(6), (7)(C) (FOIA)')).toEqual(['5 § 552(b)(6)', 'and (7)(C)']);
    expect(setAside('5 U.S.C. § 552 (b)(6), (7)(C) (FOIA)')).toEqual({
      ...NOTHING,
      words: ['(FOIA)'],
    });
    expect(parseCitation('42 U.S.C. § 1983 and 28 U.S.C. § 1343, as amended')).toMatchObject({
      kind: 'several',
      parts: [{ setAside: NOTHING }, { setAside: { ...NOTHING, words: ['as amended'] } }],
    });
  });

  it('can follow a key', () => {
    expect(parseCitation('/us/usc/t28/s1932~2 (Title IX)')).toMatchObject({
      kind: 'key',
      key: '/us/usc/t28/s1932~2',
      setAside: { words: ['(Title IX)'] },
    });
  });
});

describe('short forms of et seq. and note', () => {
  it.each([
    ['42 U.S.C. §§ 1983 ff.', { etSeq: true, ff: true, note: false }],
    ['42 U.S.C. § 1983 ff', { etSeq: true, ff: true, note: false }],
    ['5 U.S.C. § 551 et. seq.', { etSeq: true, note: false }],
    ['5 U.S.C. § 551, et. seq.', { etSeq: true, note: false }],
    ['5 U.S.C. § 551 et seqq.', { etSeq: true, note: false }],
    ['5 U.S.C. § 551 nt.', { etSeq: false, note: true }],
    ['5 U.S.C. § 551 (nt.)', { etSeq: false, note: true }],
  ])('are read from %s', (input, expected) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'sections', items: [{ path: [] }] });
    expect(setAside(input)).toEqual(expected);
  });
});

describe('parentheses around a whole citation', () => {
  it.each([
    ['(47 U.S.C. § 230)', ['47 § 230']],
    ['(47 U.S.C. § 230(c)(1))', ['47 § 230(c)(1)']],
    ['(47 U.S.C. § 230.)', ['47 § 230']],
    ['(47 U.S.C. § 230).', ['47 § 230']],
    ['(42 U.S.C. §§ 1981, 1983)', ['42 § 1981', '42 § 1983']],
  ])('are punctuation in %s', (input, expected) => {
    expect(named(input)).toEqual(expected);
    expect(setAside(input)).toEqual(NOTHING);
  });

  it('can hold what is set aside', () => {
    expect(named('(42 U.S.C. § 1983 (2018))')).toEqual(['42 § 1983']);
    expect(setAside('(42 U.S.C. § 1983 (2018))')).toEqual({ ...NOTHING, edition: '(2018)' });
  });

  it.each(['(5a)', '(c)(3)', '(c)', '(1983)', '(a) 42 U.S.C. § 1983 (b)'])(
    'are not taken off a label: %s',
    (input) => {
      expect(parseCitation(input).kind).toBe('unparsed');
    },
  );
});

describe('a parenthesis that could be part of the citation', () => {
  it.each([
    ['26 U.S.C. § 501 (c)(3)', ['26 § 501(c)(3)']],
    ['26 U.S.C. § 501 (c) (3)', ['26 § 501(c)(3)']],
    ['42 U.S.C. § 1396a (XIII)', ['42 § 1396a(XIII)']],
    ['42 U.S.C. § 1396a (aaa)', ['42 § 1396a(aaa)']],
    ['42 U.S.C. § 1396a (AAA)', ['42 § 1396a(AAA)']],
    ['42 U.S.C. § 1983 (former)', ['42 § 1983(former)']],
    ['26 U.S.C. § 501 (1301)', ['26 § 501(1301)']],
  ])('is still read as a label: %s', (input, expected) => {
    expect(named(input)).toEqual(expected);
    expect(setAside(input)).toEqual(NOTHING);
  });

  it.each([
    '26 U.S.C. § 501 (subsection (c))',
    '26 U.S.C. § 501 (subsec. (c))',
    '26 U.S.C. § 501 (paragraph 3)',
    '26 U.S.C. § 501 (para. (3))',
    '26 U.S.C. § 501 (clause ii)',
    '26 U.S.C. § 501 (first sentence)',
    '26 U.S.C. § 501 (c and d)',
    '26 U.S.C. § 501 (both c and d)',
    '26 U.S.C. § 501 (as to (c))',
    '26 U.S.C. § 501 (c through e)',
    '26 U.S.C. § 501 (§ 502)',
    '26 U.S.C. § 501 (section 502)',
    '26 U.S.C. § 501 (see also § 502)',
    '18 U.S.C. § 2 (App.)',
    '18 U.S.C. § 2 (Appendix)',
    '42 U.S.C. § 1983 (Title 18)',
    // The numbers of these two could be years.
    '42 U.S.C. § 1983 (see 42 U.S.C. § 1988)',
    '42 U.S.C. § 1981 (section 1983)',
    '42 U.S.C. § 1983 (28 C.F.R. § 35.101)',
    '50 U.S.C. § 3024 (formerly § 403-1)',
    '42 U.S.C. § 1a (repealed)',
    '42 U.S.C. § 1983 (Civil Rights Act',
    '42 U.S.C. § 1983 Civil Rights Act)',
    // Another section of the same title, whose number looks like a year.
    '42 U.S.C. § 1981 (through 1988)',
    '42 U.S.C. § 1981 (and 1983)',
    '42 U.S.C. § 1981 (or 1983)',
    '42 U.S.C. § 1981 (to 1988)',
    '42 U.S.C. § 1981 (& 1983)',
    '42 U.S.C. § 1981 (see 1983)',
    '42 U.S.C. § 1981 (also 1983)',
    '10 U.S.C. § 332 (and following)',
    // Where the provision went, or came from.
    '10 U.S.C. § 332 (now § 252)',
    '10 U.S.C. § 332 (now section 252)',
    '10 U.S.C. § 332 (Now 252)',
    '10 U.S.C. § 332 (moved to section 252)',
    '10 U.S.C. § 332 (replaced by 252)',
    '10 U.S.C. § 332 (found at 252)',
    '42 U.S.C. § 1981 (now codified at § 1985)',
    '42 U.S.C. § 1981 (recodified at 1983)',
    '42 U.S.C. § 1981 (codified as 1983)',
    '42 U.S.C. § 1981 (renumbered 1983)',
    '42 U.S.C. § 1981 (transferred to 1983)',
    '42 U.S.C. § 1981 (was 43)',
    '42 U.S.C. § 1981 (was 1983)',
    // The Code of 1939 numbered its sections in another way.
    '26 U.S.C. § 117 (Internal Revenue Code of 1939)',
    '26 U.S.C. § 22 (I.R.C. 1939)',
    '26 U.S.C. § 22 (I.R.C. of 1939)',
    '26 U.S.C. § 22 (1939 Code)',
    'Internal Revenue Code of 1939 § 117',
    'I.R.C. of 1939 § 117',
  ])('is refused: %s', (input) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'unparsed', setAside: NOTHING });
  });

  it.each([
    // The words may name the unit that is meant, which the rest does not.
    'Title 42 (section 1983)',
    'Title 29 (ERISA § 502)',
    '42 U.S.C. ch. 21 (Title VII)',
    '5 U.S.C. App. (Inspector General Act)',
    'Fed. R. Civ. P. 5 (Social Security)',
    'Fed. R. Civ. P. 6 (Supp.)',
    'Title 42, as amended',
  ])('is refused after anything but a section: %s', (input) => {
    expect(parseCitation(input)).toMatchObject({ kind: 'unparsed', setAside: NOTHING });
  });

  it('that tells two rules apart is not set aside', () => {
    expect(parseCitation('Fed. R. Civ. P. Supp. Rule 5 (Social Security)')).toMatchObject({
      kind: 'rule',
      set: 'SocialSecurity',
      setAside: NOTHING,
    });
    expect(parseCitation('Pub. L. 96–456, § 4 (18 U.S.C. App.)')).toMatchObject({
      kind: 'appendix_act',
      setAside: NOTHING,
    });
  });
});

describe('an edition', () => {
  it.each([
    '(2018)',
    '(2018 ed.)',
    '(2012 ed. and Supp. V)',
    '(2018 & Supp. IV 2022)',
    '(West 2020)',
    '(West Supp. 2021)',
    '(current through 2020)',
    '(effective Jan. 1, 2020)',
    '(as amended in 1996)',
    '(prior to 2018)',
    '(repealed 1998)',
  ])('is set aside: %s', (edition) => {
    expect(named(`42 U.S.C. § 1983 ${edition}`)).toEqual(['42 § 1983']);
    expect(setAside(`42 U.S.C. § 1983 ${edition}`)).toEqual({ ...NOTHING, edition });
  });

  it.each([
    'Internal Revenue Code of 1954 § 117',
    'Internal Revenue Code of 1986 § 117',
    'section 117 of the Internal Revenue Code of 1986',
    'I.R.C. § 117',
  ])('of the tax code since 1954 is title 26: %s', (input) => {
    expect(named(input)).toEqual(['26 § 117']);
  });

  it('of the tax code before that is not', () => {
    expect(parseCitation('section 117 of the Internal Revenue Code of 1939').kind).toBe('unparsed');
  });
});

describe('what the answer says', () => {
  const title = (number: string, heading: string, sections: readonly [string, string][]) =>
    ({
      kind: 'title',
      identifier: `/us/usc/t${number}`,
      num: number,
      heading,
      units: sections.map(([num, name]) => ({
        kind: 'section',
        identifier: `/us/usc/t${number}/s${num}`,
        num,
        heading: name,
      })),
    }) satisfies FixtureUnit;
  const { lookup } = buildIndex([
    ...CODE,
    title('20', 'EDUCATION', [
      ['1681', 'Sex'],
      ['1682', 'Federal administrative enforcement; report to Congressional committees'],
    ]),
    title('21', 'FOOD AND DRUGS', [
      ['360', 'Registration of producers of drugs or devices'],
      ['360ff', 'Priority review to encourage treatments for rare pediatric diseases'],
      ['371', 'Regulations and hearings'],
    ]),
  ]);
  const said = (input: string) => {
    const { results } = resolveCitations([input], lookup, 25);
    return results.map(({ guidance, outcome, units }) => [
      outcome,
      units.map(({ subdivision, unit }) => subdivision?.key ?? unit.key).join(' '),
      guidance,
    ]);
  };
  const CURRENT = 'The text is current through the release point.';

  it.each([
    [
      '42 U.S.C. § 1983 (Civil Rights Act of 1871)',
      '/us/usc/t42/s1983',
      `(Civil Rights Act of 1871) was set aside. ${CURRENT}`,
    ],
    ['42 U.S.C. § 1983 et al.', '/us/usc/t42/s1983', `"et al" was set aside. ${CURRENT}`],
    [
      '26 U.S.C. § 501(c)(3), as amended',
      '/us/usc/t26/s501/c/3',
      `"as amended" was set aside. ${CURRENT}`,
    ],
    [
      '20 U.S.C. § 1681 (Title IX), as amended (2018)',
      '/us/usc/t20/s1681',
      `(Title IX), "as amended", and (2018) were set aside. ${CURRENT}`,
    ],
    [
      '20 U.S.C. § 1681 (Title IX) (2018)',
      '/us/usc/t20/s1681',
      `(Title IX) and (2018) were set aside. ${CURRENT}`,
    ],
    [
      '42 U.S.C. §§ 1983 ff.',
      '/us/usc/t42/s1983',
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.',
    ],
  ])('names all of it: %s', (input, key, guidance) => {
    expect(said(input)).toEqual([['found', key, guidance]]);
  });

  it('refuses ff. where it can be the letters of a section number', () => {
    const TWO_READINGS =
      '"ff." can mean what follows § 360, or be part of § 360ff. Write 21 U.S.C. § 360 et seq. or 21 U.S.C. § 360ff.';
    expect(said('21 U.S.C. § 360 ff.')).toEqual([['unparsed', '', TWO_READINGS]]);
    expect(said('21 U.S.C. § 360 ff')).toEqual([['unparsed', '', TWO_READINGS]]);
    expect(said('21 U.S.C. § 360(a) ff.')[0]?.[0]).toBe('subdivision_not_found');
    expect(said('21 U.S.C. § 360ff')).toEqual([['found', '/us/usc/t21/s360ff', undefined]]);
    expect(said('20 U.S.C. § 1681 ff.')[0]?.[0]).toBe('found');
    expect(said('21 U.S.C. 360 ff., 371 ff.')).toEqual([
      ['unparsed', '', TWO_READINGS],
      [
        'found',
        '/us/usc/t21/s371',
        'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t21 for what follows.',
      ],
    ]);
  });

  it('says the same when a list is read one provision at a time', () => {
    const read = (citation: string, maxUnits: number) => {
      const answers: (string | undefined)[][] = [];
      for (let left: readonly string[] = [citation]; left.length > 0; ) {
        const { deferred, results } = resolveCitations(left, lookup, maxUnits);
        answers.push(...results.map(({ guidance, outcome }) => [outcome, guidance]));
        left = deferred;
      }
      return answers;
    };
    const words = '20 U.S.C. §§ 1681, 1682 (Title IX), as amended (2018)';
    const aside = `(Title IX), "as amended", and (2018) were set aside. ${CURRENT}`;
    expect(read(words, 25)).toEqual([
      ['found', aside],
      ['found', aside],
    ]);
    expect(read(words, 1)).toEqual(read(words, 25));
    // The last number is the one that "ff." is about.
    const letters = '21 U.S.C. §§ 360ff, 360 ff.';
    expect(read(letters, 25).map(([outcome]) => outcome)).toEqual(['found', 'unparsed']);
    expect(read(letters, 1)).toEqual(read(letters, 25));
    // Per-item ff. preserves refusal and et seq. guidance across pages.
    const perItemFf = '21 U.S.C. 371 ff., 360 ff., 360ff';
    expect(read(perItemFf, 25).map(([outcome]) => outcome)).toEqual(['found', 'unparsed', 'found']);
    expect(read(perItemFf, 1)).toEqual(read(perItemFf, 25));
  });

  it('reports signals before rules and supplemental rules', () => {
    expect(said('See Fed. R. Civ. P. 12(b)(6)')).toEqual([
      ['found', '/us/usc/t28a/courtRules/Civil/rule12/b/6', `"See" was set aside. ${CURRENT}`],
    ]);
    expect(said('Cf. Supp. R. Soc. Sec. 6')).toEqual([
      ['found', '/us/usc/t28a/courtRules/Civil/rule6~2', `"Cf." was set aside. ${CURRENT}`],
    ]);
  });

  it('gives a supplemental rule in front of a section as a provision of its own', () => {
    for (const rule of ['Supp. R. G', 'Suppl. R. G', 'Fed. Supp. R. G', 'Supplemental Rule G']) {
      expect(said(`${rule}, 28 U.S.C. § 1331`).map(([outcome, key]) => [outcome, key])).toEqual([
        ['found', '/us/usc/t28a/courtRules/Civil/ruleG'],
        ['not_found', ''],
      ]);
    }
  });

  it('sets aside a remark behind a rule, and no name in parentheses', () => {
    expect(said('Fed. R. Civ. P. 12(b)(6), as amended')).toEqual([
      [
        'found',
        '/us/usc/t28a/courtRules/Civil/rule12/b/6',
        `"as amended" was set aside. ${CURRENT}`,
      ],
    ]);
    expect(said('Fed. R. Civ. P. 12 (Clean Air Act), as amended')[0]?.[0]).toBe('unparsed');
  });

  it('repeats no long text with each provision of a list', () => {
    const list = Array.from({ length: 200 }, (_, at) => 70_000 + at).join(', ');
    const said = (words: string) =>
      resolveCitations([`42 U.S.C. §§ ${list} ${words}`], lookup, 25).results.map(
        ({ outcome }) => outcome,
      );
    const name = (length: number) => `(${'A'.repeat(length - 6)} Act)`;
    expect(said(name(300))).toEqual(Array(200).fill('not_found'));
    expect(said(name(301))).toEqual(['unparsed']);
    expect(said(`${name(150)} ${name(150)}`)).toHaveLength(200);
    expect(said(`${name(150)} ${name(151)}`)).toEqual(['unparsed']);
    expect(said('as amended '.repeat(30))).toHaveLength(200);
    expect(said('as amended '.repeat(31))).toEqual(['unparsed']);
  });

  it('keeps every other label a label', () => {
    expect(said('42 U.S.C. § 1983 (former)')).toEqual([
      [
        'subdivision_not_found',
        '/us/usc/t42/s1983',
        '42 U.S.C. § 1983 has no labelled parts and does not print (former).',
      ],
    ]);
  });
});
