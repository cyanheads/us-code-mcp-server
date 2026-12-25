/**
 * @fileoverview Tests for `within`, `note_topics`, and the counts of `uscode_search_sections`: which
 * part of the Code an answer covers, and whether each count is of what its corpus returns.
 * @module tests/tools/search-sections-scope.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { describe, expect, it } from 'vitest';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { CORPORA, placeOf, type SearchInput, search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { fail } from '../helpers/tool-calls.js';
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { writeSection } from '../helpers/written-sections.js';

/** A section with two subsections (a), as Congress sometimes enacts them. */
const WRITTEN = writeSection({
  title: '11',
  number: '1',
  heading: 'Animals',
  chapeau:
    '<subsection identifier="/us/usc/t11/s1/a"><num value="a">(a)</num><content> A quokka.</content></subsection>',
  parts: { a: 'A numbat.', b: 'A bilby.' },
});

serveIndex(() => [...packFixtures(), ...packTitles([{ number: '11', content: WRITTEN }])]);

/** Every title and appendix that the cut files are from. */
const TITLES =
  '1 2 3 5 5a 7 8 10 11 11a 15 16 18 18a 21 25 26 28 28a 29 37 42 47 48 50 50a 54'.split(' ');

async function placesOf(input: SearchInput): Promise<string[]> {
  const { hits, nextOffset, totalCount } = await search({ limit: 500, ...input });
  expect(nextOffset).toBeUndefined();
  expect(totalCount).toBe(hits.length);
  return hits.map(placeOf).toSorted();
}

const TWO_CHAPTERS =
  'within names 2 units, all of them covered: /us/usc/t26/stD/ch38~1 (REPEALED); /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES).';

describe('within', () => {
  it.each([
    ['a title', 'Title 42', '/us/usc/t42/'],
    ['the number of a title', '42', '/us/usc/t42/'],
    ['an appendix', '28a', '/us/usc/t28a/'],
    ['a chapter', '15 U.S.C. ch. 2B', '/us/usc/t15/s78'],
    ['the key of a title', '/us/usc/t18', '/us/usc/t18/'],
    ['the key of a chapter', '/us/usc/t15/ch2B', '/us/usc/t15/s78'],
    ['the key of a part', '/us/usc/t10/stA/ptII', '/us/usc/t10/s'],
    ['the citation of a section', '42 U.S.C. § 1983', '/us/usc/t42/s1983'],
  ])('takes %s', async (_, within, start) => {
    const query = 'person OR rule OR act';
    const everywhere = await placesOf({ query });
    const inside = everywhere.filter((place) => place.startsWith(start));
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.length).toBeLessThan(everywhere.length);
    expect(await placesOf({ query, within })).toEqual(inside);
    expect((await search({ query, within })).notice ?? '').not.toContain('within');
  });

  const SETS = '/us/usc/t28a/courtRules';
  it.each([
    ['Fed. R. Civ. P.', `${SETS}/Civil`],
    ['the Federal Rules of Civil Procedure', `${SETS}/Civil`],
    ['Federal Rules of Evidence (FRE)', `${SETS}/Evid`],
    [' fre ', `${SETS}/Evid`],
    ['F. R. APP. P.', `${SETS}/App`],
    ['Fed. R. Crim. P.', '/us/usc/t18a/courtRules/Crim'],
    ['Bankruptcy Rules', '/us/usc/t11a/~1'],
  ])('takes the name of a set of court rules, as it takes its key: %s', async (within, key) => {
    const query = 'rule OR court OR rules';
    const inSet = await search({ query, in: 'text', within: key });
    expect(inSet.totalCount).toBeGreaterThan(0);
    expect(await search({ query, in: 'text', within })).toEqual(inSet);
  });

  it('covers both sets of supplemental rules under a name that means both, and says so', async () => {
    const query = 'rules OR action OR claims OR social';
    const answers = await Promise.all(
      [
        'Supp. R.',
        'Suppl. R.',
        'Fed. R. Civ. P. Supp. R.',
        'Supplemental Rules of Civil Procedure',
      ].map((within) => search({ query, within })),
    );
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(answers[0]?.notice).toContain(
      'within names 2 units, all of them covered: /us/usc/t28a/courtRules/Civil/',
    );
    expect(answers[0]?.notice).toContain('(SUPPLEMENTAL RULES FOR ADMIRALTY OR MARITIME CLAIMS');
    expect(answers[0]?.notice).toContain('(SUPPLEMENTAL RULES FOR SOCIAL SECURITY ACTIONS');
    const one = await search({ query, within: 'Supplemental Admiralty Rules' });
    expect(one.hits.map(placeOf)).toEqual(['/us/usc/t28a/courtRules/Civil/ruleA']);
    expect(one.notice ?? '').not.toContain('within');
  });

  it.each([
    'Social Security',
    'Admiralty',
    'Supp.',
    'Civil',
    'Evidence',
    'Federal Rules',
    'Local Rules',
    'Supplemental Rules of Evidence',
    'former Supplemental Rules',
    'FRE and FRCP',
    'Federal Rules of Evidence (FRCP)',
    'Cal. R. Civ. P.',
    'Civ. R.',
  ])('refuses words that name no one set of court rules: %s', async (within) => {
    const { data } = await fail(searchSectionsTool, { query: 'rule', within });
    expect(data.reason).toBe('within_not_found');
  });

  it('keeps a rule, a title, and the habeas rules what they were', async () => {
    const places = await placesOf({ query: 'rule OR testimony OR expert', within: 'FRE 702' });
    expect(places).toEqual(['/us/usc/t28a/courtRules/Evid/rule702']);
    const title = { query: 'title OR section OR act', limit: 500 };
    expect(await search({ ...title, within: 'Bankruptcy Code' })).toEqual(
      await search({ ...title, within: '11' }),
    );
    const { message } = await fail(searchSectionsTool, {
      query: 'rule',
      within: 'Rules Governing Section 2254 Cases',
    });
    expect(message).toContain('only in the notes of 28 U.S.C. § 2254');
  });

  it('keeps a title and its appendix apart', async () => {
    expect(await placesOf({ query: 'court', within: '28' })).toEqual(['/us/usc/t28/s1932~2']);
    expect(await placesOf({ query: 'court', within: '28a' })).toEqual([
      '/us/usc/t28a/courtRules/Civil/rule1~1',
      '/us/usc/t28a/courtRules/Evid/rule702',
    ]);
    expect(await placesOf({ query: 'act', in: 'names', within: '5' })).toEqual([]);
    expect(await placesOf({ query: 'act', in: 'names', within: '5a' })).toEqual([
      '/us/usc/t5a/~1/~1#1',
    ]);
  });

  it('covers the notes of a unit and of everything under it', async () => {
    const inNotes = (query: string, within: string) => placesOf({ query, within, in: 'notes' });
    expect(await inNotes('writs OR lunatic', 'Title 1')).toEqual([
      '/us/usc/t1#3',
      '/us/usc/t1/s1#1',
    ]);
    // The note on writs sits on the title, above its only chapter.
    expect(await inNotes('writs OR lunatic', '1 U.S.C. ch. 1')).toEqual(['/us/usc/t1/s1#1']);
    expect(await inNotes('writs OR lunatic', '1 U.S.C. § 7')).toEqual([]);
    expect(await inNotes('import', '/us/usc/t26/stD/ch38~2')).toEqual(['/us/usc/t26/stD/ch38~2#1']);
  });

  it('limits the names to those printed in it', async () => {
    const names = async (within: string) =>
      (await search({ query: 'act', in: 'names', within })).hits.map(({ name }) => name).toSorted();
    expect(await names('8 U.S.C. ch. 13')).toEqual([
      'Immigration Services and Infrastructure Improvements Act of 2000',
    ]);
    expect(await names('8 U.S.C. ch. 12')).toEqual([]);
    expect(await names('18a')).toEqual(['Interstate Agreement on Detainers Act']);
  });

  it('covers both units that share a number, and says so', async () => {
    const chapters = await search({ query: 'imported', in: 'notes', within: '26 U.S.C. ch. 38' });
    expect(chapters.hits.map(placeOf).toSorted()).toEqual([
      '/us/usc/t26/s4521#1',
      '/us/usc/t26/s4531 /us/usc/t26/s4532#1',
      '/us/usc/t26/s4551...4553#1',
      '/us/usc/t26/stD/ch38~2#1',
    ]);
    expect(chapters.notice).toBe(TWO_CHAPTERS);
    const sections = await search({ query: 'credit OR panel', within: '28 U.S.C. § 1932' });
    expect(sections.hits.map(placeOf).toSorted()).toEqual([
      '/us/usc/t28/s1932~1',
      '/us/usc/t28/s1932~2',
    ]);
    expect(sections.matches.text).toBe(2);
    expect(sections.notice).toBe(
      'within names 2 units, all of them covered: /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation); /us/usc/t28/s1932~2 (Revocation of earned release credit).',
    );
  });

  it.each(['1 U.S.C. § 7(b)', '/us/usc/t1/s7/b'])(
    'covers the whole section of the subdivision %s, and says so',
    async (within) => {
      // The word is in subsection (c) alone.
      const { hits, notice } = await search({ query: 'jurisdiction', within });
      expect(hits.map(placeOf)).toEqual(['/us/usc/t1/s7']);
      expect(notice).toBe(
        'within goes down to whole sections, so all of 1 U.S.C. § 7 (Marriage) was covered.',
      );
    },
  );

  it('covers a section once when two of its subdivisions share the label', async () => {
    const { hits, notice, totalCount } = await search({ query: 'bilby', within: '11 USC 1(a)' });
    expect(hits.map(placeOf)).toEqual(['/us/usc/t11/s1']);
    expect(totalCount).toBe(1);
    expect(notice).toBe(
      'within goes down to whole sections, so all of 11 U.S.C. § 1 (Animals) was covered.',
    );
  });

  it.each(['', '   ', '\n'])('is the whole Code when it is blank: %j', async (within) => {
    for (const corpus of CORPORA) {
      const blank = await search({ query: 'marriage', in: corpus, within });
      expect(blank).toEqual(await search({ query: 'marriage', in: corpus }));
    }
  });

  it.each([
    [
      'a title that does not exist',
      'Title 99',
      'within "Title 99" names no single part of the Code. The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
    [
      'a chapter that does not exist',
      '42 U.S.C. ch. 999',
      'within "42 U.S.C. ch. 999" names no single part of the Code. Nothing in the Code has this address. Call uscode_browse_titles with unit /us/usc/t42 to see what it holds.',
    ],
    [
      'a list',
      ' 42 U.S.C. 1983, 1985 ',
      'within "42 U.S.C. 1983, 1985" names no single part of the Code.',
    ],
    [
      'a list whose first section does not exist',
      '42 U.S.C. 1985, 1983',
      'within "42 U.S.C. 1985, 1983" names no single part of the Code.',
    ],
  ])('is refused when it is %s', async (_, within, message) => {
    for (const corpus of CORPORA) {
      const refusal = await fail(searchSectionsTool, { query: 'marriage', in: corpus, within });
      expect(refusal.code).toBe(JsonRpcErrorCode.NotFound);
      expect(refusal.message).toBe(message);
      expect(refusal.data).toEqual({
        reason: 'within_not_found',
        recovery: {
          hint: 'Call uscode_browse_titles with no unit to list titles, then pass a key it returns as within. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy.',
        },
      });
    }
  });

  it.each([
    ['a range', '26 U.S.C. §§ 1245 to 1252'],
    ['a range that holds one section', '42 U.S.C. §§ 1983 to 1985'],
    ['words', 'civil rights'],
    ['a law', 'Pub. L. 117-228'],
    ['a subdivision that does not exist', '42 U.S.C. § 1983(z)'],
  ])('is refused when it is %s', async (_, within) => {
    const { data, message } = await fail(searchSectionsTool, { query: 'marriage', within });
    expect(data.reason).toBe('within_not_found');
    expect(message).toContain(`within "${within}" names no single part of the Code.`);
  });
});

describe('note_topics', () => {
  const AMENDED = ['/us/usc/t1/s7#1', '/us/usc/t26/s1252#1'];
  const PRIOR = ['/us/usc/t10/s883#1', '/us/usc/t26/stD/ch38~2#1'];

  it.each([
    ['one topic', ['amendments'], AMENDED],
    ['another case', ['AMENDments'], AMENDED],
    ['space around it', ['  amendments\n'], AMENDED],
    ['blanks beside it', ['', 'amendments', '   '], AMENDED],
    ['the same topic twice', ['amendments', 'Amendments'], AMENDED],
    ['two topics', ['amendments', 'priorProvisions'], [...AMENDED, ...PRIOR].toSorted()],
    ['one that exists and one that does not', ['nonsense', 'PRIORPROVISIONS'], PRIOR],
    ['one without its closing s', ['amendment'], AMENDED],
    ['the words OLRC prints as a heading', ['Prior Provisions'], PRIOR],
    ['underscores', ['prior_provisions'], PRIOR],
    ['hyphens, capitals, and no closing s', [' PRIOR-Provision '], PRIOR],
    ['one topic in several spellings', ['priorProvision', 'prior provisions'], PRIOR],
  ])('selects notes with %s', async (_, note_topics, expected) => {
    expect(await placesOf({ query: 'section', in: 'notes', note_topics })).toEqual(expected);
  });

  it('matches a topic as a whole', async () => {
    const effective = { query: 'effective', in: 'notes', limit: 500 } as const;
    const topicsOf = async (note_topics: string[]) => {
      const { hits } = await search({ ...effective, note_topics });
      return [...new Set(hits.map(({ note }) => note?.topic))];
    };
    expect(await topicsOf(['effectiveDate'])).toEqual(['effectiveDate']);
    expect(await topicsOf(['effectiveDateOfAmendment'])).toEqual(['effectiveDateOfAmendment']);
    expect(await topicsOf(['effective', 'effective%', 'effectiveDate*'])).toEqual([]);
    expect(await topicsOf(['effective date'])).toEqual(['effectiveDate']);
    expect(await topicsOf(['Effective Dates of Amendments'])).toEqual([]);
  });

  it.each([
    ['Effective Date', 'effective_date', 'effectiveDate'],
    ['short title of amendment', 'shortTitleOfAmendments', 'shortTitleOfAmendment'],
  ])('gives one answer for each way to write a topic: %s, %s, %s', async (...spellings) => {
    const [first, ...others] = await Promise.all(
      spellings.map((topic) =>
        search({ query: 'section OR act', in: 'notes', note_topics: [topic], limit: 500 }),
      ),
    );
    expect(first?.totalCount).toBeGreaterThan(0);
    for (const other of others) expect(other).toEqual(first);
  });

  it('finds nothing when no note has any of the topics', async () => {
    const { hits, matches, totalCount } = await search({
      query: 'section',
      in: 'notes',
      note_topics: ['statutoryNotes', 'editorialNotes'],
    });
    expect({ hits, matches, totalCount }).toEqual({
      hits: [],
      matches: { text: 23, notes: 44, names: 0 },
      totalCount: 0,
    });
  });

  it('is every note when it holds only blanks', async () => {
    const every = await search({ query: 'section', in: 'notes' });
    expect(await search({ query: 'section', in: 'notes', note_topics: ['', '  '] })).toEqual(every);
    expect(await search({ query: 'section', in: 'notes', note_topics: [] })).toEqual(every);
  });

  it('goes together with within', async () => {
    const input = { query: 'section', in: 'notes', note_topics: ['amendments'] } as const;
    const places = async (within: string) =>
      placesOf({ ...input, note_topics: [...input.note_topics], within });
    expect(await places('Title 1')).toEqual(['/us/usc/t1/s7#1']);
    expect(await places('26')).toEqual(['/us/usc/t26/s1252#1']);
    expect(await places('42')).toEqual([]);
  });

  it.each(['text', 'names'] as const)('changes nothing in %s, and says so', async (corpus) => {
    const plain = await search({ query: 'marriage', in: corpus });
    const { notice, ...given } = await search({
      query: 'marriage',
      in: corpus,
      note_topics: ['codification'],
    });
    const { notice: plainNotice, ...expected } = plain;
    expect(given).toEqual(expected);
    expect(notice).toBe(
      `note_topics applies to in: "notes" only and was set aside. ${plainNotice}`,
    );
    const blank = await search({ query: 'marriage', in: corpus, note_topics: [' '] });
    expect(blank).toEqual(plain);
  });
});

describe('matches', () => {
  it.each([
    ['marriage', undefined, { text: 1, notes: 4, names: 2 }],
    ['marriage', 'Title 1', { text: 1, notes: 4, names: 2 }],
    ['marriage', '1 U.S.C. § 1', { text: 0, notes: 2, names: 2 }],
    ['marriage', '1 U.S.C. § 7', { text: 1, notes: 2, names: 0 }],
    ['marriage', '42', { text: 0, notes: 0, names: 0 }],
    ['imported', '26 U.S.C. ch. 38', { text: 1, notes: 4, names: 0 }],
    ['section', undefined, { text: 23, notes: 44, names: 0 }],
    ['act', undefined, { text: 9, notes: 34, names: 9 }],
  ])('of %s within %s are what each corpus returns', async (query, within, expected) => {
    for (const corpus of CORPORA) {
      const scope = within === undefined ? {} : { within };
      const found = await search({ query, in: corpus, limit: 500, ...scope });
      expect(found.matches).toEqual(expected);
      expect(found.totalCount).toBe(expected[corpus]);
      expect(found.hits).toHaveLength(expected[corpus]);
      expect(new Set(found.hits.map((hit) => `${placeOf(hit)} ${hit.name}`)).size).toBe(
        expected[corpus],
      );
    }
  });

  it('of the titles add up to those of the Code', async () => {
    const sum = { text: 0, notes: 0, names: 0 };
    for (const within of TITLES) {
      const { matches } = await search({ query: 'act OR section OR person', within });
      for (const corpus of CORPORA) sum[corpus] += matches[corpus];
    }
    expect(sum).toEqual((await search({ query: 'act OR section OR person' })).matches);
    expect(Math.min(...Object.values(sum))).toBeGreaterThan(0);
  });

  it('count notes of every topic, whichever are asked for', async () => {
    const every = await search({ query: 'section', in: 'notes', limit: 500 });
    const topics = [...new Set(every.hits.map(({ note }) => note?.topic ?? ''))];
    expect(topics.length).toBeGreaterThan(8);
    let sum = 0;
    for (const topic of topics) {
      const { hits, matches, totalCount } = await search({
        query: 'section',
        in: 'notes',
        note_topics: [topic],
        limit: 500,
      });
      expect(matches).toEqual(every.matches);
      expect(totalCount).toBe(hits.length);
      sum += totalCount;
    }
    expect(sum).toBe(every.matches.notes);
  });

  it('stay the same on every page', async () => {
    const pages = [{ offset: 0 }, { offset: 1 }, { offset: 3 }, { offset: 50 }];
    for (const page of pages) {
      const { matches, totalCount } = await search({
        query: 'marriage',
        in: 'notes',
        limit: 1,
        ...page,
      });
      expect({ matches, totalCount }).toEqual({
        matches: { text: 1, notes: 4, names: 2 },
        totalCount: 4,
      });
    }
  });
});
