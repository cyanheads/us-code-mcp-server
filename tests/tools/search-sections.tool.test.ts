/**
 * @fileoverview Tests for `uscode_search_sections`: what a hit in each corpus holds, whether its
 * values work as input to the tools they are for, and which queries are refused. Scope, notices, and
 * paging have files of their own.
 * @module tests/tools/search-sections.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { CORPORA, type Hit, placeOf, type SearchInput, search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { note, writeSection } from '../helpers/written-sections.js';

/** What the cut titles do not hold: one word in a heading and in a text, and marks of Markdown. */
const WRITTEN = [
  writeSection({
    title: '11',
    number: '1',
    heading: 'Forms',
    words: 'A quokka may be named here, and a quokka again.',
  }),
  writeSection({ title: '11', number: '2', heading: 'Quokka', words: 'Another animal is named.' }),
  writeSection({
    title: '11',
    number: '3',
    heading: 'The *numbat* [and] `others`',
    words: 'A ``` fence, a numbat_, and *stars*.',
    notes: [note('miscellaneous', 'See ```` and numbat.', 'A `numbat` | note')],
  }),
].join('');

/** Words that make a text long, which BM25 lowers. */
const FILLER = 'Other matters are listed here. '.repeat(150);

/**
 * Two sections of title 13 for each heading: a long one that has it, and a short one that says the
 * same words three times under another heading. Notes with the same words stand on a third.
 */
const HEADED = [
  { heading: 'Art. 7. Wombats', words: 'Art. 7. Wombats dig.' },
  { heading: 'Anti-bilby fences', words: 'Anti-bilby fences stand.' },
  { heading: '\u{201c}Dingo\u{201d} as including each pup', words: 'Dingo as including each pup.' },
  { heading: 'Caf\u{e9} of quolls', words: 'Cafe of quolls.' },
  { heading: 'Potoroos and other potoroos', words: 'Potoroos and other potoroos.' },
  { heading: 'Recordkeeping by wardens', words: 'Record keeping by wardens.' },
  { heading: 'Bandicoot', words: '' },
];
const HEADED_TITLE = [
  ...HEADED.flatMap(({ heading, words }, at) => {
    const mention = words || `${heading}.`;
    return [
      writeSection({ title: '13', number: `${at + 1}a`, heading, words: `${words} ${FILLER}` }),
      writeSection({
        title: '13',
        number: `${at + 1}b`,
        heading: 'Keeping of animals',
        words: `${mention} `.repeat(3),
      }),
    ];
  }),
  writeSection({
    title: '13',
    number: '20',
    heading: 'Notes',
    words: 'None of them is named here.',
    notes: [
      note('miscellaneous', `A gudgeon. ${FILLER}`, 'Gudgeons'),
      note('miscellaneous', 'Gudgeons, gudgeons, and gudgeons.', 'Fish'),
    ],
  }),
].join('');

serveIndex(() => [
  ...packFixtures(),
  ...packTitles([
    { number: '11', content: WRITTEN },
    { number: '13', content: HEADED_TITLE },
  ]),
]);

const RELEASE_LINE =
  'Source: Office of the Law Revision Counsel, U.S. House of Representatives, release point 119-162not155, current through Public Law 119-162, except for Public Law 119-155.';

/** Words that nearly every provision, note, and name holds one of. */
const COMMON = 'the OR of OR a OR and OR in OR to OR act';

/** Words of the source that a snippet shows, without its marks and the signs of a cut. */
const wordsOfSnippet = (snippet: string): string =>
  snippet.replace(/^\u{2026}|\u{2026}$/gu, '').replace(/[\u{ab}\u{bb}]/gu, '');

/** What a snippet marks. */
const markedIn = (snippet = ''): string[] =>
  [...snippet.matchAll(/\u{ab}([^\u{ab}\u{bb}]*)\u{bb}/gu)].map(([, words = '']) => words);

/** Values in an order of their own, where the order of the answer is not what is tested. */
const sorted = (values: readonly string[]): string[] => values.toSorted();

describe('a hit in the text', () => {
  it('names the provision, where it is, and the words around the match', async () => {
    const { data, text } = await call(searchSectionsTool, { query: 'marriage' });
    expect(data).toEqual({
      release: {
        publisher: 'Office of the Law Revision Counsel, U.S. House of Representatives',
        releasePoint: '119-162not155',
        currentThrough: 'Public Law 119-162, except for Public Law 119-155',
      },
      hits: [
        {
          key: '/us/usc/t1/s7',
          kind: 'section',
          citation: '1 U.S.C. § 7',
          heading: 'Marriage',
          status: 'current',
          location: 'Title 1\u{2014}GENERAL PROVISIONS › CHAPTER 1\u{2014}RULES OF CONSTRUCTION',
          sourceUrl: 'https://uscode.house.gov/us/usc/t1/s7/',
          positiveLaw: true,
          snippet:
            '(a) For the purposes of any Federal law, rule, or regulation in which marital status is a factor, an individual shall be considered married if that individual’s «marriage» is between 2…',
        },
      ],
      totalCount: 1,
      effectiveQuery: 'marriage',
      matches: { text: 1, notes: 4, names: 2 },
      notice: '2 names of laws match. Call again with in: "names" to find the law itself.',
    });
    expect(text).toContain(
      [
        '### 1 U.S.C. § 7: Marriage',
        'Key `/us/usc/t1/s7` · section · current · [Official page](<https://uscode.house.gov/us/usc/t1/s7/>)',
        'In Title 1\u{2014}GENERAL PROVISIONS › CHAPTER 1\u{2014}RULES OF CONSTRUCTION',
        'Positive law: true',
        '```',
        '(a) For the purposes of any Federal law, rule, or regulation in which marital status is a factor, an individual shall be considered married if that individual’s «marriage» is between 2…',
        '```',
        '',
        RELEASE_LINE,
      ].join('\n'),
    );
    expect(text).toContain('Matches: 1 in text, 4 in notes, 2 in names');
  });

  it('is found by its heading, which outweighs the text', async () => {
    const { hits } = await search({ query: 'quokka' });
    expect(hits.map(({ key }) => key)).toEqual(['/us/usc/t11/s2', '/us/usc/t11/s1']);
    // The snippet is of the text, so a word in the heading alone leaves nothing to mark.
    expect(hits.map(({ snippet }) => snippet)).toEqual([
      'Another animal is named.',
      'A «quokka» may be named here, and a «quokka» again.',
    ]);
  });

  it('comes from every kind of live provision, and from no placeholder', async () => {
    const { hits, matches } = await search({ query: COMMON, limit: 500 });
    const places = hits.map(placeOf);
    expect(places).toHaveLength(matches.text);
    expect(places).toEqual(
      expect.arrayContaining([
        '/us/usc/t42/s1983',
        '/us/usc/t28/s1932~1',
        '/us/usc/t28/s1932~2',
        '/us/usc/t5a/reorgPlan/1949/1',
        '/us/usc/t18a/pl/96/456/s4',
        '/us/usc/t28a/courtRules/Evid/rule702',
        '/us/usc/t28a/courtRules/App/6',
      ]),
    );
    expect(new Set(hits.map(({ status }) => status))).toEqual(new Set(['current']));
  });

  it.each([
    ['repealed', '16 U.S.C. § 470f'],
    ['omitted', '/us/usc/t2/s3 /us/usc/t2/s4'],
    ['transferred', '/us/usc/t5a/~1/~1'],
    ['renumbered', '10 U.S.C. § 114a'],
    ['omitted', '10 U.S.C. § 929a'],
    ['abrogated', 'Fed. R. App. P. 5.1'],
  ])('is not the word "%s" in the heading of %s', async (query, within) => {
    const { hits, matches } = await search({ query, within });
    expect(hits).toEqual([]);
    expect(matches.text).toBe(0);
  });
});

describe('a provision whose heading is the query', () => {
  /** Sections of title 13, in the order found: `1a` has the heading, `1b` only says it. */
  const order = async (input: SearchInput): Promise<string[]> =>
    (await search(input)).hits.map(({ key }) => key.replace('/us/usc/t13/s', ''));

  it('comes first, and the other hits follow as before', async () => {
    const { hits, totalCount } = await search({ query: 'Definitions' });
    expect(hits.map(({ heading, key }) => [key, heading])).toEqual([
      ['/us/usc/t15/s6402', 'Definitions'],
      ['/us/usc/t54/s308401', 'Definition of network'],
      ['/us/usc/t42/s1395w\u{2013}4', 'Payment for physicians\u{2019} services'],
      ['/us/usc/ptVII/rule7012', expect.stringMatching(/^Defenses; Effect of a Motion/)],
    ]);
    expect(totalCount).toBe(4);
    const [first] = (await search({ query: 'Scope of rules' })).hits;
    expect(first).toMatchObject({
      key: '/us/usc/t28a/courtRules/Civil/ruleA',
      heading: 'Scope of Rules',
    });
  });

  it.each([
    ['as printed', 'Art. 7. Wombats', '1'],
    ['without its article', 'Wombats', '1'],
    ['in capitals', 'WOMBATS', '1'],
    ['in quotation marks', '"wombats"', '1'],
    ['with a period', 'wombats.', '1'],
    ['in parentheses', '((wombats))', '1'],
    ['with a hyphen in a word', 'Anti-bilby fences', '2'],
    ['with a dash in the place of the hyphen', 'anti\u{2013}bilby fences', '2'],
    ['with a space in the place of the hyphen', 'anti bilby fences', '2'],
    ['with its own quotation marks', '\u{201c}Dingo\u{201d} as including each pup', '3'],
    ['with straight quotation marks', '"Dingo" as including each pup', '3'],
    ['without its quotation marks', 'dingo as including each pup', '3'],
    ['with one of its quotation marks', '\u{201c}Dingo as including each pup', '3'],
    ['with its accent', 'Caf\u{e9} of quolls', '4'],
    ['with the accent as a character of its own', 'Cafe\u{301} of quolls', '4'],
    ['without its accent', 'cafe of quolls', '4'],
    ['with a word that it has twice', 'Potoroos and other potoroos', '5'],
    ['with its "and" in capitals', 'Potoroos AND other potoroos', '5'],
    ['with other breaks between its words', 'Record keeping by wardens', '6'],
    ['of one word that its text lacks', 'bandicoot', '7'],
  ])('is found %s', async (_, query, pair) => {
    expect(await order({ query })).toEqual([`${pair}a`, `${pair}b`]);
  });

  it.each([
    ['another ending of a word', 'wombat'],
    ['a word that is there twice', 'wombats wombats'],
    ['an alternative', 'wombats OR zyzzyva'],
    ['an excluded word', 'wombats -zyzzyva'],
    ['an excluded word behind NOT', 'wombats NOT zyzzyva'],
    ['a prefix', 'wombats*'],
    ['a prefix in quotation marks', '"wombats"*'],
    ['a group with alternatives', '(wombats) (zyzzyva OR wombats)'],
  ])('is not one with %s', async (_, query) => {
    expect(await order({ query })).toEqual(['1b', '1a']);
  });

  it('is not one with an AND that the heading lacks', async () => {
    expect(await order({ query: 'anti-bilby AND fences' })).toEqual(['2b', '2a']);
  });

  it('comes first inside within, and only there', async () => {
    expect(await order({ query: 'wombats', within: 'Title 13' })).toEqual(['1a', '1b']);
    expect(await order({ query: 'wombats', within: '13 U.S.C. § 1b' })).toEqual(['1b']);
    expect(await order({ query: 'wombats', within: 'Title 11' })).toEqual([]);
  });

  it('has a snippet as any other hit: around the matches, or the start of the text', async () => {
    const snippets = async (query: string) =>
      (await search({ query })).hits.map((hit) => hit.snippet);
    expect((await snippets('Wombats'))[0]).toMatch(
      /^Art\. 7\. \u{ab}Wombats\u{bb} dig\. Other matters/u,
    );
    expect((await snippets('bandicoot'))[0]).toMatch(
      /^Other matters are listed here\..*\u{2026}$/u,
    );
  });

  it('keeps the query as it was read', async () => {
    const { effectiveQuery, matches } = await search({ query: '"Wombats".' });
    expect(effectiveQuery).toBe('Wombats');
    expect(matches).toEqual({ text: 2, notes: 0, names: 0 });
  });

  it('does not change the order of notes, whatever their headings are', async () => {
    const { hits } = await search({ query: 'gudgeons', in: 'notes' });
    expect(hits.map(({ note: of }) => of?.heading)).toEqual(['Fish', 'Gudgeons']);
  });
});

describe('a hit in the notes', () => {
  it('is one row for each note, with its number, topic, and heading', async () => {
    const { hits, totalCount } = await search({ query: 'marriage', in: 'notes' });
    expect(totalCount).toBe(4);
    const rows = hits.map(
      ({ key, note: of }) => `${key} ${of?.number} ${of?.topic}: ${of?.heading}`,
    );
    expect(sorted(rows)).toEqual([
      '/us/usc/t1/s1 2 shortTitleOfAmendment: Short Title of 2022 Amendment',
      '/us/usc/t1/s1 5 shortTitleOfAmendment: Short Title of 1996 Amendment',
      '/us/usc/t1/s7 1 amendments: Amendments',
      '/us/usc/t1/s7 3 miscellaneous: No Impact on Religious Liberty and Conscience',
    ]);
  });

  it('is shown under its unit, without a heading when none is printed', async () => {
    const { data, text } = await call(searchSectionsTool, { query: 'petroleum', in: 'notes' });
    expect(data.hits).toEqual([
      {
        key: '/us/usc/t26/s4521',
        kind: 'section',
        citation: '26 U.S.C. § 4521',
        heading: expect.stringMatching(
          /^Repealed\. Pub\. L\. 87\u{2013}456, title III, § 302\(d\)/u,
        ),
        status: 'repealed',
        location:
          'Title 26\u{2014}INTERNAL REVENUE CODE › Subtitle D\u{2014}Miscellaneous Excise Taxes › CHAPTER 38\u{2014}REPEALED',
        sourceUrl: 'https://uscode.house.gov/us/usc/t26/s4521/',
        positiveLaw: false,
        snippet:
          'Section, act Aug. 16, 1954, ch. 736, 68A Stat. 539, imposed a tax on «petroleum» products imported into the United States.',
        note: { number: 1, topic: 'removalDescription' },
      },
    ]);
    expect(text).toContain(
      [
        'Positive law: false',
        'In note 1 · removalDescription',
        '```',
        'Section, act Aug. 16, 1954, ch. 736, 68A Stat. 539, imposed a tax on «petroleum» products imported into the United States.',
        '```',
      ].join('\n'),
    );
  });

  it.each([
    ['a title', 'writs', '/us/usc/t1#3', 'current'],
    ['a chapter', '"prior chapter 38"', '/us/usc/t26/stD/ch38~2#1', 'current'],
    ['an appendix', 'eliminated', '/us/usc/t50a#1', 'current'],
    ['a placeholder', '"Assistant Surgeons General"', '/us/usc/t42/s1...1j#3', 'repealed'],
  ])('can sit on %s', async (_, query, place, status) => {
    const { hits } = await search({ query, in: 'notes' });
    expect(hits.map((hit) => [placeOf(hit), hit.status])).toEqual([[place, status]]);
  });
});

describe('a hit in the names', () => {
  it('gives the name, the law behind it, and the note it is from', async () => {
    const { data, text } = await call(searchSectionsTool, { query: 'marriage', in: 'names' });
    const place = {
      key: '/us/usc/t1/s1',
      kind: 'section',
      citation: '1 U.S.C. § 1',
      heading: 'Words denoting number, gender, and so forth',
      status: 'current',
      location: 'Title 1\u{2014}GENERAL PROVISIONS › CHAPTER 1\u{2014}RULES OF CONSTRUCTION',
      sourceUrl: 'https://uscode.house.gov/us/usc/t1/s1/',
      positiveLaw: true,
    };
    const topic = 'shortTitleOfAmendment';
    expect(data.hits).toEqual([
      {
        ...place,
        name: 'Respect for Marriage Act',
        law: 'Pub. L. 117\u{2013}228',
        note: { number: 2, topic, heading: 'Short Title of 2022 Amendment' },
      },
      {
        ...place,
        name: 'Defense of Marriage Act',
        law: 'Pub. L. 104\u{2013}199',
        note: { number: 5, topic, heading: 'Short Title of 1996 Amendment' },
      },
    ]);
    expect(text).toContain(
      [
        'Positive law: true',
        'Name: Respect for Marriage Act · law Pub. L. 117\u{2013}228',
        'In note 2 · shortTitleOfAmendment · Short Title of 2022 Amendment',
        '',
      ].join('\n'),
    );
  });

  it('has no note when the section itself gives the name', async () => {
    const { hits } = await search({ query: '"Securities Exchange Act"', in: 'names' });
    expect(hits).toEqual([
      {
        key: '/us/usc/t15/s78a',
        kind: 'section',
        citation: '15 U.S.C. § 78a',
        heading: 'Short title',
        status: 'current',
        location: 'Title 15\u{2014}COMMERCE AND TRADE › CHAPTER 2B\u{2014}SECURITIES EXCHANGES',
        sourceUrl: 'https://uscode.house.gov/us/usc/t15/s78a/',
        positiveLaw: false,
        name: 'Securities Exchange Act of 1934',
        law: 'June 6, 1934, ch. 404',
      },
    ]);
  });

  it('has no law, citation, or page where the source gives none', async () => {
    const { data, text } = await call(searchSectionsTool, { query: 'advisory', in: 'names' });
    expect(data.hits).toEqual([
      {
        key: '/us/usc/t5a/~1/~1',
        kind: 'section',
        heading: 'Transferred',
        status: 'transferred',
        location: 'Title 5\u{2014}APPENDIX › FEDERAL ADVISORY COMMITTEE ACT',
        positiveLaw: false,
        name: 'Federal Advisory Committee Act',
        note: { number: 1, topic: 'codification', heading: 'Codification' },
      },
    ]);
    expect(text).toContain('Name: Federal Advisory Committee Act\nIn note 1 · ');
  });
});

describe('the fields of a row', () => {
  it.each([
    ['text', 'fraud', ['snippet']],
    ['notes', 'marriage', ['note', 'snippet']],
    ['names', 'marriage', ['law', 'name', 'note']],
  ] as const)('in %s are only its own', async (corpus, query, own) => {
    const { hits } = await search({ query, in: corpus });
    const shared = ['citation', 'heading', 'key', 'kind', 'location', 'positiveLaw', 'sourceUrl'];
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      expect(sorted(Object.keys(hit))).toEqual(sorted([...shared, 'status', ...own]));
    }
  });

  it.each([
    ['true in an enacted title', 'credit', '28', true],
    ['false in a title that is evidence of the law', 'deprivation', '42', false],
    ['false in the appendix of an enacted title', 'expert', '28a', false],
    ['false in the appendix of an enacted title', 'classified', '18a', false],
  ])('hold positiveLaw as %s', async (_, query, within, positiveLaw) => {
    const { hits } = await search({ query, within });
    expect(hits.map((hit) => hit.positiveLaw)).toEqual([positiveLaw]);
  });

  it('keep the marks of Markdown that the source prints', async () => {
    expect((await search({ query: 'numbat' })).hits).toMatchObject([
      {
        heading: 'The *numbat* [and] `others`',
        snippet: 'A ``` fence, a «numbat»_, and *stars*.',
      },
    ]);
    expect((await search({ query: 'numbat', in: 'notes' })).hits).toMatchObject([
      { note: { heading: 'A `numbat` | note' }, snippet: 'See ```` and «numbat».' },
    ]);
  });
});

describe('a snippet', () => {
  it.each([
    ['a word', 'telemarketing', ['telemarketing']],
    ['another ending of a word', 'depriving', ['deprivation']],
    ['a phrase as one', '"suit in equity"', ['suit in equity']],
    ['alternatives', 'zyzzyva OR equity', ['equity']],
    ['a prefix', 'telemarket*', ['telemarketing']],
  ])('marks %s', async (_, query, expected) => {
    const { hits } = await search({ query, limit: 500 });
    const marked = hits
      .flatMap(({ snippet }) => markedIn(snippet))
      .map((words) => words.toLowerCase());
    expect(marked).toEqual(expect.arrayContaining(expected));
  });

  it.each(['text', 'notes'] as const)(
    'in %s is up to 32 words of the source, unchanged',
    async (corpus) => {
      const { hits } = await search({ query: COMMON, in: corpus, limit: 500 });
      expect(hits.length).toBeGreaterThan(30);
      for (const hit of hits) {
        const words = wordsOfSnippet(hit.snippet ?? '');
        // A word in the heading alone leaves nothing to mark.
        if (markedIn(hit.snippet).length === 0) {
          expect(hit.note?.heading ?? hit.heading).toMatch(/\b(the|of|a|and|in|to|act)s?\b/i);
        }
        expect(words.match(/[\p{L}\p{N}]+/gu)?.length, placeOf(hit)).toBeLessThanOrEqual(32);
        expect(await sourceOf(hit), placeOf(hit)).toContain(words);
      }
    },
  );
});

/** Words of the provision or the note that a hit is about, as `uscode_get_section` gives them. */
async function sourceOf({ key, note: of }: Hit): Promise<string> {
  const { results } = (
    await call(getSectionTool, {
      citations: [key],
      detail: 'full',
      notes: of ? [String(of.number)] : [],
    })
  ).data;
  const units = results.flatMap((result) => result.units);
  expect(units.map((unit) => unit.key)).toEqual([key]);
  if (!of) return units[0]?.text ?? '';
  const read = units[0]?.notes?.find(({ number }) => number === of.number);
  expect([read?.topic, read?.heading]).toEqual([of.topic, of.heading]);
  return read?.text ?? '';
}

describe('a value of a hit as input', () => {
  /** Every place where the cut titles have words, a note, or the name of a law. */
  async function everyHit(): Promise<Hit[]> {
    const pages = await Promise.all(
      CORPORA.map((corpus) => search({ query: COMMON, in: corpus, limit: 500 })),
    );
    return pages.flatMap(({ hits }) => hits);
  }

  /** One hit for each unit. */
  async function everyUnit(): Promise<Hit[]> {
    const units = [...new Map((await everyHit()).map((hit) => [hit.key, hit])).values()];
    expect(units.length).toBeGreaterThan(50);
    return units;
  }

  it('is the unit that uscode_get_section reads, for a key', async () => {
    for (const { key } of await everyUnit()) {
      const { results } = (await call(getSectionTool, { citations: [key] })).data;
      expect(results.map(({ units }) => units.map((unit) => unit.key))).toEqual([[key]]);
    }
  });

  it('is the unit that uscode_browse_titles opens, for a key', async () => {
    for (const { key } of await everyUnit()) {
      expect((await call(browseTitlesTool, { unit: key })).data.unit?.key).toBe(key);
    }
  });

  it('is a scope and, for a section, a target of uscode_find_references, for a key', async () => {
    for (const { citation = '', key, status } of await everyUnit()) {
      const isSection = status === 'current' && citation.includes(' U.S.C. § ');
      const target = isSection ? key : '42 U.S.C. § 1983';
      const { data } = await call(findReferencesTool, { target, within: key });
      if (isSection) expect(data.target).toMatchObject({ kind: 'section', citation });
    }
  });

  it.each(CORPORA)(
    'finds the hits of its unit again in %s, for a key in within',
    async (corpus) => {
      const { hits } = await search({ query: COMMON, in: corpus, limit: 500 });
      const divided = ['appendix', 'chapter', 'courtRules', 'title'];
      const undivided = hits.filter(({ kind }) => !divided.includes(kind));
      expect(undivided.length).toBeGreaterThan(5);
      for (const key of new Set(undivided.map((hit) => hit.key))) {
        const again = await search({ query: COMMON, in: corpus, within: key, limit: 500 });
        expect(sorted(again.hits.map(placeOf))).toEqual(
          sorted(hits.filter((hit) => hit.key === key).map(placeOf)),
        );
      }
    },
  );

  it('leads to the provision, for a citation', async () => {
    const cited = (await everyHit()).filter(({ citation }) => citation !== undefined);
    expect(cited.length).toBeGreaterThan(50);
    for (const { citation = '', key } of cited) {
      const { results } = (await call(getSectionTool, { citations: [citation] })).data;
      expect(results.flatMap(({ units }) => units.map((unit) => unit.key))).toContain(key);
    }
  });

  it('is a target of uscode_find_references, for a law', async () => {
    const { hits } = await search({ query: 'act', in: 'names' });
    expect(sorted(hits.flatMap(({ law }) => law ?? []))).toEqual([
      'June 25, 1938, ch. 675',
      'June 6, 1934, ch. 404',
      'Pub. L. 104\u{2013}199',
      'Pub. L. 106\u{2013}313',
      'Pub. L. 107\u{2013}207',
      'Pub. L. 112\u{2013}231',
      'Pub. L. 117\u{2013}228',
      'Pub. L. 91\u{2013}538',
    ]);
    for (const { key, law } of hits) {
      if (law === undefined) continue;
      const { references, target } = (await call(findReferencesTool, { target: law, limit: 1500 }))
        .data;
      expect(target).toMatchObject({ kind: 'law', citation: law });
      expect(references.map((reference) => reference.key)).toContain(key);
    }
  });

  it('takes a section number behind it, for a law', async () => {
    const [hit] = (await search({ query: 'detainers', in: 'names' })).hits;
    const { references } = (await call(findReferencesTool, { target: `${hit?.law}, § 1` })).data;
    expect(references.map(({ key }) => key)).toEqual(['/us/usc/t18a/pl/91/538/s1']);
  });
});

describe('the query', () => {
  it.each([
    ['civil AND action', 'civil action'],
    ['“suit in equity”', '"suit in equity"'],
    ['self\u{2013}injury', '"self injury"'],
    ['retaliation OR  equity  -foreign', 'retaliation OR equity -foreign'],
    ['TeleMarket*', 'TeleMarket*'],
    ['civil NOT rights', 'civil -rights'],
    ['civil AND NOT "good time"', 'civil -"good time"'],
    ['(retaliation) OR (suit equity)', 'retaliation OR (suit equity)'],
    ['civil -(rights action)', 'civil -(rights action)'],
    ['(-foreign) (civil OR suit)', 'civil OR suit -foreign'],
    ['employee(s) OR equity', '"employee s" OR equity'],
  ])(
    '%s is echoed as it was read, and reads the same when it is sent again',
    async (query, read) => {
      const first = await search({ query });
      expect(first.effectiveQuery).toBe(read);
      expect(first.hits.length).toBeGreaterThan(0);
      expect(await search({ query: read })).toEqual(first);
    },
  );

  it.each([
    ['the Respect for Marriage Act', 'Respect for Marriage Act', 1],
    ['The Marriage Act (1799)', 'Marriage Act', 2],
    ['the Marriage Act of 1799 -respect', 'Marriage Act -respect', 1],
    [
      '(the Marriage Act) OR (the Securities Act of 1934)',
      '(Marriage Act) OR (Securities Act of 1934)',
      3,
    ],
    ['"the" act', '"the" act', 0],
  ])('%s is echoed for the names as it was searched', async (query, read, count) => {
    const first = await search({ query, in: 'names' });
    expect(first.effectiveQuery).toBe(read);
    expect(first.hits).toHaveLength(count);
    expect(first.matches.names).toBe(count);
    const again = await search({ query: read, in: 'names' });
    expect({ ...again, notice: '' }).toEqual({ ...first, notice: '' });
  });

  it('is searched as it was given in the text and the notes, and as a name in the names', async () => {
    const query = 'the Respect for Marriage Act';
    const [text, notes] = await Promise.all([search({ query }), search({ query, in: 'notes' })]);
    expect([text.effectiveQuery, notes.effectiveQuery]).toEqual([query, query]);
    expect(notes.matches).toEqual(text.matches);
    expect(text.matches.names).toBe(1);
    const asked = await search({ query: 'marriage act of 1799' });
    expect(asked.effectiveQuery).toBe('marriage act of 1799');
    expect(asked.matches.names).toBe(0);
  });

  it('finds what each of two groups says', async () => {
    const places = async (query: string) =>
      (await search({ query, limit: 500 })).hits.map(placeOf).toSorted();
    const [equity, rights] = await Promise.all([places('suit equity'), places('civil credit')]);
    expect(equity).toContain('/us/usc/t42/s1983');
    expect(equity).not.toEqual(rights);
    expect(await places('(suit equity) OR (civil credit)')).toEqual(
      [...new Set([...equity, ...rights])].toSorted(),
    );
    const civil = await places('civil');
    expect(await places('civil -(suit equity)')).toEqual(
      civil.filter((place) => !equity.includes(place)),
    );
  });

  it('is shown in the text', async () => {
    const { text } = await call(searchSectionsTool, { query: 'suit  "in equity"' });
    expect(text).toContain('Query: `suit "in equity"`');
  });

  it.each([
    ['a minus', 'civil -rights'],
    ['an upper-case NOT', 'civil NOT rights'],
  ])('leaves out what holds a word behind %s', async (_, query) => {
    const all = await search({ query: 'civil', limit: 500 });
    const both = await search({ query: 'civil rights', limit: 500 });
    const { hits, totalCount } = await search({ query, limit: 500 });
    const excluded = new Set(both.hits.map(placeOf));
    expect(excluded).toContain('/us/usc/t42/s1983');
    expect(sorted(hits.map(placeOf))).toEqual(
      sorted(all.hits.map(placeOf).filter((place) => !excluded.has(place))),
    );
    expect(totalCount).toBe(all.totalCount - both.totalCount);
  });

  it.each([
    ['in lower case', 'not granted'],
    ['between quotation marks', '"NOT" granted'],
  ])('keeps not as a word %s', async (_, query) => {
    const { effectiveQuery, hits } = await search({ query });
    expect(effectiveQuery).toBe(query);
    expect(hits.map(placeOf)).toContain('/us/usc/t42/s1983');
  });
});

describe('a query that cannot run', () => {
  const RECOVERY =
    'Give 1 to 50 words to match, at most 10 of them with a * after three or more letters, or call uscode_browse_titles to look through a title.';
  /** Different words: `word0`, `word1`, and so on. */
  const words = (count: number, end = ''): string =>
    Array.from({ length: count }, (_, at) => `word${at}${end}`).join(' ');

  const NO_WORD = 'The query has no word to look for.';
  const ONLY_EXCLUDES = 'The query only excludes words, so there is nothing to look for.';
  const TOO_MANY = 'The query has 51 different terms, and one search takes at most 50.';

  it.each([
    ['holds no letter or digit', '§ "" (*) \u{2014}', NO_WORD],
    ['is blank', '  \n', NO_WORD],
    ['is only an operator', 'NOT', NO_WORD],
    ['only excludes', '-tax -"capital gains"', ONLY_EXCLUDES],
    ['only excludes with NOT', 'NOT tax', ONLY_EXCLUDES],
    ['only excludes in parentheses', '(-tax) -(capital gains)', ONLY_EXCLUDES],
    ['has 51 terms', words(51), TOO_MANY],
    ['has 51 terms with the excluded one', `${words(50)} -other`, TOO_MANY],
    [
      'repeats its terms over 1,000 words',
      `${Array.from({ length: 49 }, (_, at) => `(${words(at + 1)})`).join(' OR ')}`,
      'The query has 1225 words with those it repeats, and one search takes at most 1000.',
    ],
    [
      'has 11 prefixes',
      words(11, '*'),
      'The query has 11 terms that end in *, and one search takes at most 10.',
    ],
    [
      'has a prefix of two characters',
      'marriage ab*',
      'The prefix "ab*" matches too many words. Give at least 3 characters before the *.',
    ],
  ])('is refused when it %s', async (_, query, message) => {
    for (const corpus of CORPORA) {
      const refusal = await fail(searchSectionsTool, { query, in: corpus });
      expect(refusal.code).toBe(JsonRpcErrorCode.ValidationError);
      expect(refusal.message).toBe(message);
      expect(refusal.data).toEqual({ reason: 'invalid_query', recovery: { hint: RECOVERY } });
    }
  });

  it.each([
    ['50 terms', words(50)],
    ['those terms in many groups', `(${words(26)}) OR (${words(50)}) OR (${words(49)})`],
    ['51 words that are 50 terms', `${words(50)} WORD0`],
    ['10 prefixes', words(10, '*')],
    ['a prefix of three characters', 'mar*'],
  ])('is not one with %s', async (_, query) => {
    expect((await search({ query })).effectiveQuery).not.toBe('');
  });

  it.each([
    ['an empty query', { query: '' }, 'query: Too small: expected string to have >=1 characters'],
    ['an unknown corpus', { query: 'tax', in: 'statutes' }, 'in: Invalid option'],
  ])('has arguments of another shape: %s', async (_, input, message) => {
    const refusal = await fail(searchSectionsTool, input as { query: string });
    expect(refusal.code).toBe(JsonRpcErrorCode.InvalidParams);
    expect(refusal.message).toContain(message);
  });
});
