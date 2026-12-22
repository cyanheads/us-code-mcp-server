/**
 * @fileoverview Tests for the notice of `uscode_search_sections`: each sentence where it applies, and
 * the cases next to it where it does not. A notice is compared whole, so a sentence that should not
 * be there fails a test as well as one that is missing.
 * @module tests/tools/search-sections-notices.test
 */

import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { type SearchData, type SearchInput, search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

serveIndex(() => packFixtures());

type Case = [name: string, input: SearchInput, notice: string | undefined];

const NOTHING = 'Nothing in the Code matches. Try other words, or the official name of the law.';
const NO_PROVISION =
  'No provision searched matches the whole query. Remove a word or join alternatives with OR.';
const NO_NOTE =
  'No note searched matches the whole query. Remove a word or join alternatives with OR.';
const NO_NAME =
  'No name searched matches the whole query. Remove a word or join alternatives with OR.';
const ONLY_TITLE_1 =
  'Only Title 1 (GENERAL PROVISIONS) was searched. Omit within to search the whole Code.';
const ONLY_TITLE_42 =
  'Only Title 42 (THE PUBLIC HEALTH AND WELFARE) was searched. Omit within to search the whole Code.';
const ONLY_CODIFICATION =
  'Only notes with topic codification were searched. A topic is spelled in full: amendments, not amendment. Omit note_topics to search every note.';
const SET_ASIDE = 'note_topics applies to in: "notes" only and was set aside.';
const CHANGES =
  'To list what a law changed, call uscode_find_references with its law value. Add a section number to find where that section is codified.';
const TWO_NAMES = '2 names of laws match. Call again with in: "names" to find the law itself.';

async function noticeOf(input: SearchInput): Promise<string | undefined> {
  return (await search(input)).notice;
}

/** Runs each case, and holds it to be of an answer with rows or of one without. */
function itSays(kind: 'found' | 'nothing', cases: readonly Case[]): void {
  it.each(cases)('%s', async (_, input, expected) => {
    const { hits, notice, totalCount } = await search(input);
    expect({ found: hits.length > 0, any: totalCount > 0 }).toEqual({
      found: kind === 'found',
      any: kind === 'found',
    });
    expect(notice).toBe(expected);
  });
}

describe('an answer without rows', () => {
  describe('points to the corpora that have some', () => {
    itSays('nothing', [
      [
        'from the text to the notes',
        { query: 'lunatic' },
        'No matches in text. 1 in notes; call again with in: "notes".',
      ],
      [
        'from the notes to the text',
        { query: 'malingering', in: 'notes' },
        'No matches in notes. 1 in text; call again with in: "text".',
      ],
      [
        'from the names to both others',
        { query: 'president', in: 'names' },
        'No matches in names. 3 in text; call again with in: "text". 1 in notes; call again with in: "notes".',
      ],
      [
        'from the text to the names as well',
        { query: 'marriage', within: '1 U.S.C. § 1' },
        `No matches in text. 2 in notes; call again with in: "notes". 2 in names; call again with in: "names". Only 1 U.S.C. § 1 (Words denoting number, gender, and so forth) was searched. Omit within to search the whole Code. ${TWO_NAMES}`,
      ],
      [
        'inside within only',
        { query: 'malingering', in: 'notes', within: 'Title 1' },
        ONLY_TITLE_1,
      ],
    ]);
  });

  describe('says that no row matches the whole query', () => {
    itSays('nothing', [
      ['of a provision', { query: 'marriage zyzzyva' }, NO_PROVISION],
      ['of a note', { query: 'marriage zyzzyva', in: 'notes' }, NO_NOTE],
      ['of a name', { query: 'marriage zyzzyva', in: 'names' }, NO_NAME],
      ['of alternatives and a word', { query: 'marriage OR union zyzzyva' }, NO_PROVISION],
      [
        'of words that the notes hold',
        { query: 'marriage union' },
        `No matches in text. 1 in notes; call again with in: "notes". ${NO_PROVISION}`,
      ],
      ['not of one word', { query: 'zyzzyva' }, NOTHING],
      ['not of the same word twice', { query: 'zyzzyva Zyzzyva' }, NOTHING],
      ['not of a phrase', { query: '"zyzzyva marriage"' }, NOTHING],
      ['not of alternatives alone', { query: 'zyzzyva OR qwertyuiop' }, NOTHING],
      ['not of one word beside an excluded one', { query: 'zyzzyva -marriage' }, NOTHING],
    ]);

    it.each<Case>([
      [
        'notes of other topics',
        { query: 'marriage union', in: 'notes', note_topics: ['codification'] },
        `${NO_NOTE} ${ONLY_CODIFICATION}`,
      ],
      [
        'notes of other topics, and the text',
        { query: 'marriage between', in: 'notes', note_topics: ['codification'] },
        `No matches in notes with these topics. 1 in text; call again with in: "text". ${NO_NOTE} ${ONLY_CODIFICATION}`,
      ],
      [
        'provisions outside within',
        { query: 'civil action', within: 'Title 1' },
        `No matches in text. 1 in notes; call again with in: "notes". ${NO_PROVISION} ${ONLY_TITLE_1}`,
      ],
      [
        'notes outside within',
        { query: 'marriage union', in: 'notes', within: '42' },
        `${NO_NOTE} ${ONLY_TITLE_42}`,
      ],
      [
        'names outside within',
        { query: 'marriage act', in: 'names', within: '42' },
        `${NO_NAME} ${ONLY_TITLE_42}`,
      ],
      ['a provision with an excluded word', { query: 'illness service -duty' }, NO_PROVISION],
    ])('and no more than that when the words are together in %s', async (_, input, expected) => {
      const { in: corpus = 'text', query } = input;
      const words = await search({ query: query.replace(/ -\w+$/, ''), in: corpus });
      expect(words.totalCount).toBeGreaterThan(0);
      const { hits, notice } = await search(input);
      expect(hits).toEqual([]);
      expect(notice).toBe(expected);
    });
  });

  describe('names the part that was searched', () => {
    itSays('nothing', [
      ['with within', { query: 'zyzzyva', within: '1' }, ONLY_TITLE_1],
      [
        'with a key that has no citation',
        { query: 'zyzzyva', within: '/us/usc/t5/ptIII' },
        'Only /us/usc/t5/ptIII (EMPLOYEES) was searched. Omit within to search the whole Code.',
      ],
      [
        'with within for two chapters',
        { query: 'zyzzyva', within: '26 U.S.C. ch. 38' },
        'within names 2 units, all of them covered: /us/usc/t26/stD/ch38~1 (REPEALED); /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES). Only 26 U.S.C. ch. 38 (REPEALED) and 26 U.S.C. ch. 38 (ENVIRONMENTAL TAXES) was searched. Omit within to search the whole Code.',
      ],
      [
        'with words that nothing holds',
        { query: 'zyzzyva marriage', within: '1' },
        `${NO_PROVISION} ${ONLY_TITLE_1}`,
      ],
      ['not with a blank within', { query: 'zyzzyva', within: ' ' }, NOTHING],
    ]);
  });

  describe('names the topics that were searched', () => {
    itSays('nothing', [
      [
        'with a topic',
        { query: 'zyzzyva', in: 'notes', note_topics: ['codification'] },
        ONLY_CODIFICATION,
      ],
      [
        'with two topics, as they were given',
        { query: 'zyzzyva', in: 'notes', note_topics: [' Codification', '', 'amendment'] },
        'Only notes with topic Codification, amendment were searched. A topic is spelled in full: amendments, not amendment. Omit note_topics to search every note.',
      ],
      [
        'with within as well',
        { query: 'zyzzyva', in: 'notes', note_topics: ['codification'], within: '1' },
        `${ONLY_TITLE_1} ${ONLY_CODIFICATION}`,
      ],
      [
        'where the text has matches and no note has',
        { query: 'malingering', in: 'notes', note_topics: ['codification'] },
        `No matches in notes. 1 in text; call again with in: "text". ${ONLY_CODIFICATION}`,
      ],
      [
        'where the text and other notes have matches',
        { query: 'marriage', in: 'notes', note_topics: ['codification'] },
        `No matches in notes with these topics. 1 in text; call again with in: "text". 2 in names; call again with in: "names". ${ONLY_CODIFICATION} ${TWO_NAMES}`,
      ],
      [
        'where only other notes have matches',
        { query: 'lunatic', in: 'notes', note_topics: ['codification'] },
        ONLY_CODIFICATION,
      ],
      ['not with blank topics', { query: 'zyzzyva', in: 'notes', note_topics: ['', ' '] }, NOTHING],
      [
        'not where topics do not apply',
        { query: 'zyzzyva', note_topics: ['codification'] },
        `${SET_ASIDE} ${NOTHING}`,
      ],
    ]);
  });

  describe('says that nothing matches', () => {
    itSays('nothing', [
      ['in the text', { query: 'zyzzyva' }, NOTHING],
      ['in the notes', { query: 'zyzzyva', in: 'notes' }, NOTHING],
      ['in the names', { query: 'zyzzyva', in: 'names' }, NOTHING],
      ['past the first page', { query: 'zyzzyva', offset: 20 }, NOTHING],
      [
        'beside a reduced limit',
        { query: 'zyzzyva', limit: 2000 },
        `limit 2000 was reduced to 1500, the most one call returns. ${NOTHING}`,
      ],
      [
        'beside what the query reads as',
        { query: '"42 U.S.C. § 1983"' },
        `${NOTHING} This reads as a citation. Call uscode_get_section with "42 U.S.C. § 1983".`,
      ],
    ]);
  });
});

describe('an answer with rows', () => {
  describe('points to the names of laws', () => {
    itSays('found', [
      ['from the text', { query: 'marriage' }, TWO_NAMES],
      ['from the notes', { query: 'marriage', in: 'notes' }, TWO_NAMES],
      ['on a later page', { query: 'marriage', in: 'notes', offset: 2 }, TWO_NAMES],
      [
        'when there is one',
        { query: 'securities' },
        '1 name of a law matches. Call again with in: "names" to find the law itself.',
      ],
      ['not when no name matches', { query: 'president' }, undefined],
      [
        'not when no name matches inside within',
        { query: 'marriage', within: '1 USC 7' },
        undefined,
      ],
      ['not from the names', { query: 'marriage', in: 'names' }, CHANGES],
    ]);
  });

  describe('says how to follow a law', () => {
    itSays('found', [
      ['on the first page of names', { query: 'act', in: 'names' }, CHANGES],
      ['on a first page that is not the last', { query: 'act', in: 'names', limit: 2 }, CHANGES],
      ['not on a later page', { query: 'act', in: 'names', limit: 2, offset: 2 }, undefined],
      ['not when no name has a law', { query: 'advisory', in: 'names' }, undefined],
      ['not for the text', { query: 'president' }, undefined],
      ['not for the notes', { query: 'president', in: 'notes' }, undefined],
    ]);
  });

  it('says nothing about an empty result when the page is past its end', async () => {
    const past = async (input: SearchInput) => noticeOf({ ...input, offset: 40 });
    expect(await past({ query: 'president' })).toBe(
      'offset 40 is past the end of the list, which has 3 rows.',
    );
    expect(await past({ query: 'marriage act', in: 'names', within: '1' })).toBe(
      'offset 40 is past the end of the list, which has 2 rows.',
    );
    expect(await past({ query: 'marriage', in: 'notes' })).toBe(
      `offset 40 is past the end of the list, which has 4 rows. ${TWO_NAMES}`,
    );
  });

  it('comes in one string, in a block that keeps the calls to copy', async () => {
    const { data, markdown } = await call(searchSectionsTool, {
      query: 'marriage',
      note_topics: ['codification'],
    });
    expect(data.notice).toBe(`${SET_ASIDE} ${TWO_NAMES}`);
    expect(markdown.blocks.at(-1)).toBe(`${SET_ASIDE} ${TWO_NAMES}`);
  });
});

/** The value that a notice tells the caller to pass to another tool. */
function valueFor(tool: string, { notice = '' }: SearchData): string {
  return new RegExp(`call ${tool} with "(.*?)"\\.(?: |$)`, 'i').exec(notice)?.[1] ?? '';
}

describe('a query that reads as a citation', () => {
  it.each([
    ['42 U.S.C. 1983', '42 U.S.C. 1983', '/us/usc/t42/s1983'],
    ['  42 U.S.C. § 1983 ', '42 U.S.C. § 1983', '/us/usc/t42/s1983'],
    ['"42 U.S.C. § 1983"', '42 U.S.C. § 1983', '/us/usc/t42/s1983'],
    ['section 1983 of title 42', 'section 1983 of title 42', '/us/usc/t42/s1983'],
    ['Fed. R. Evid. 702', 'Fed. R. Evid. 702', '/us/usc/t28a/courtRules/Evid/rule702'],
    ['/us/usc/t28/s1932~2', '/us/usc/t28/s1932~2', '/us/usc/t28/s1932~2'],
    ['42 U.S.C. ch. 21', '42 U.S.C. ch. 21', '/us/usc/t42/ch21'],
    ['\u{201c}42 USC 1983\u{201d}', undefined, '/us/usc/t42/s1983'],
  ])('%s is sent to uscode_get_section, which takes the value', async (query, value, key) => {
    const answer = await search({ query });
    const given = valueFor('uscode_get_section', answer);
    expect(answer.notice).toContain(
      `This reads as a citation. Call uscode_get_section with "${given}".`,
    );
    if (value !== undefined) expect(given).toBe(value);
    const { results } = (await call(getSectionTool, { citations: [given] })).data;
    expect(results.flatMap(({ units }) => units.map((unit) => unit.key))).toEqual([key]);
    expect(answer.notice).not.toContain('uscode_find_references');
  });

  it.each(['1983', 'civil action 42', '42 U.S.C. 1983 rights', 'title insurance', 'section'])(
    'is not %s',
    async (query) => {
      expect((await noticeOf({ query })) ?? '').not.toContain('reads as a citation');
    },
  );

  it('is said in every corpus, beside the rows it found', async () => {
    const reads = 'This reads as a citation. Call uscode_get_section with "Title 42".';
    const { hits, notice } = await search({ query: 'Title 42', in: 'notes' });
    expect(hits.length).toBeGreaterThan(0);
    expect(notice).toBe(reads);
    expect(await noticeOf({ query: 'Title 42', in: 'names' })).toContain(reads);
  });
});

describe('a query that reads as a law', () => {
  it.each([
    ['Pub. L. 117-228', 'Pub. L. 117-228', '/us/usc/t1/s7'],
    ['"Public Law 117\u{2013}228"', 'Public Law 117\u{2013}228', '/us/usc/t1/s7'],
    ['P.L. 91-538 § 1', 'P.L. 91-538 § 1', '/us/usc/t18a/pl/91/538/s1'],
    ['June 6, 1934, ch. 404', 'June 6, 1934, ch. 404', '/us/usc/t15/s78a'],
  ])('%s is sent to uscode_find_references, which takes the value', async (query, value, key) => {
    const answer = await search({ query });
    expect(answer.notice).toContain(
      `To list the sections this law enacted, amended, or repealed, call uscode_find_references with "${value}".`,
    );
    expect(valueFor('uscode_find_references', answer)).toBe(value);
    const { references } = (await call(findReferencesTool, { target: value })).data;
    expect(references.map((reference) => reference.key)).toContain(key);
    expect(answer.notice).not.toContain('reads as a citation');
  });

  it.each(['117-228', 'public law', 'Respect for Marriage Act', 'Pub. L. 117-228 marriage'])(
    'is not %s',
    async (query) => {
      expect((await noticeOf({ query })) ?? '').not.toContain('uscode_find_references');
    },
  );

  it('is said in every corpus, beside the rows it found', async () => {
    const { hits, notice } = await search({ query: 'Pub. L. 117-228', in: 'notes' });
    expect(hits).toHaveLength(4);
    expect(notice).toBe(
      'To list the sections this law enacted, amended, or repealed, call uscode_find_references with "Pub. L. 117-228".',
    );
  });
});
