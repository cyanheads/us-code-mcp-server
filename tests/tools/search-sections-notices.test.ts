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
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
import { note, writeSection } from '../helpers/written-sections.js';

/** A name with a word that is like an operator, which no name in the cut titles has. */
const WRITTEN = writeSection({
  title: '11',
  number: '1',
  heading: 'Quokkas',
  words: 'A quokka rests.',
  notes: [
    note(
      'miscellaneous',
      '<ref href="/us/pl/108/10/s1">Pub. L. 108\u{2013}10, \u{a7} 1</ref>, provided that: \u{201c}This Act may be cited as the \u{2018}Do Not Quokka Act of 2003\u{2019}.\u{201d}',
      'Short Title',
    ),
  ],
});

serveIndex(() => [...packFixtures(), ...packTitles([{ number: '11', content: WRITTEN }])]);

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
  'Only notes with topic codification were searched. Omit note_topics to search every note.';
/** Topics of the notes in the cut titles, the most frequent first. */
const TOPICS =
  "OLRC's topics: miscellaneous, removalDescription, codification, effectiveDate, shortTitleOfAmendment, referencesInText, amendments, effectiveDateOfAmendment, priorProvisions, enacting, executiveOrder, historicalAndRevision, separability.";
const SET_ASIDE = 'note_topics applies to in: "notes" only and was set aside.';
const CHANGES =
  'To list what a law changed, call uscode_find_references with its law value. Add a section number to find where that section is codified.';
const TWO_NAMES = '2 names of laws match. Call again with in: "names" to find the law itself.';
const ONE_NAME = '1 name of a law matches. Call again with in: "names" to find the law itself.';
const DROP_MARKS = 'Words in quotation marks must match as they stand. Send the name without them.';
const OR_AS_WORD =
  '"or" was searched as a word. Write OR to accept either side, with parentheses around a side of several words.';
const NOT_AS_WORD = '"not" was searched as a word. Write NOT or a leading minus to exclude.';
const LONE_MARK = 'A quotation mark without a partner was left out.';
const DEEP = 'Parentheses more than 20 deep were left out, and the words in them are not grouped.';
const withoutYear = (year: number) => `No name matches with the year ${year}, so it was left out.`;
const OTHER_YEAR = 'These can be laws of another year.';

/** Groups that stand this deep, each one alternative of the group around it. */
const nested = (depth: number, middle: string): string =>
  `${'marriage act OR ('.repeat(depth)}${middle}${')'.repeat(depth)}`;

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
        'No matches in names. 3 in text; call again with in: "text". 1 in notes; call again with in: "notes". Few acronyms are among the names: to find a law, give its full name.',
      ],
      [
        'from the text to the names as well',
        { query: 'marriage', within: '1 U.S.C. § 1' },
        `No matches in text. 2 in notes; call again with in: "notes". 2 in names; call again with in: "names". Only 1 U.S.C. § 1 (Words denoting number, gender, and so forth) was searched. Omit within to search the whole Code.`,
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
      [
        'of words in one of two groups',
        { query: '(marriage zyzzyva) OR (qwertyuiop union)' },
        NO_PROVISION,
      ],
      ['not of a group that is only excluded', { query: 'zyzzyva -(marriage act)' }, NOTHING],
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

  describe('says how a name is found that was not', () => {
    itSays('nothing', [
      [
        'with an acronym, by the full name',
        { query: 'president', in: 'names' },
        'No matches in names. 3 in text; call again with in: "text". 1 in notes; call again with in: "notes". Few acronyms are among the names: to find a law, give its full name.',
      ],
      [
        'with two acronyms, by the full name',
        { query: 'president OR lunatic', in: 'names' },
        'No matches in names. 3 in text; call again with in: "text". 2 in notes; call again with in: "notes". Few acronyms are among the names: to find a law, give its full name.',
      ],
      [
        'in quotation marks, without them',
        { query: '"the Respect for Marriage Act"', in: 'names' },
        `No matches in names. 1 in notes; call again with in: "notes". ${DROP_MARKS}`,
      ],
      [
        'in quotation marks with a year',
        { query: '"Respect for Marriage Act of 2022"', in: 'names' },
        DROP_MARKS,
      ],
      [
        'in quotation marks beside another word',
        { query: '"Marriage Respect" act', in: 'names' },
        DROP_MARKS,
      ],
      [
        'not where no name has the words without the marks either',
        { query: '"suit in equity"', in: 'names' },
        'No matches in names. 1 in text; call again with in: "text".',
      ],
      [
        'not where the name stands outside within',
        { query: '"the Respect for Marriage Act"', in: 'names', within: '42' },
        ONLY_TITLE_42,
      ],
      ['not in the text', { query: '"marriage respect"' }, NOTHING],
    ]);
  });

  describe('is about the name as it was given', () => {
    itSays('nothing', [
      [
        'when it is not found without its year either',
        { query: 'Unicorn Marriage Act of 2022', in: 'names' },
        NO_NAME,
      ],
      [
        'when it stands with its year outside within',
        { query: 'Securities Exchange Act of 1934', in: 'names', within: '1' },
        `${NO_NAME} ${ONLY_TITLE_1}`,
      ],
      [
        'when it stands without its year outside within',
        { query: 'Respect for Marriage Act of 2022', in: 'names', within: '42' },
        `${NO_NAME} ${ONLY_TITLE_42}`,
      ],
    ]);
  });

  describe('says how it read the query', () => {
    itSays('nothing', [
      ['with or', { query: 'zyzzyva or marriage' }, `${OR_AS_WORD} ${NO_PROVISION}`],
      ['with not', { query: 'zyzzyva not marriage' }, `${NOT_AS_WORD} ${NO_PROVISION}`],
      [
        'with or, for names',
        { query: 'marriage act or securities act', in: 'names' },
        `${OR_AS_WORD} ${NO_NAME}`,
      ],
      ['with a quotation mark', { query: '"zyzzyva' }, `${LONE_MARK} ${NOTHING}`],
      [
        'with three quotation marks, for names',
        { query: '"Marriage Respect" "act', in: 'names' },
        `${LONE_MARK} ${DROP_MARKS}`,
      ],
      [
        'with or, and points to the text that has the heading, without a word on or',
        { query: 'Statements or entries generally', in: 'names' },
        `No matches in names. 2 in text; call again with in: "text". ${NO_NAME}`,
      ],
    ]);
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
        'within names 2 units, all of them covered: /us/usc/t26/stD/ch38~1 (REPEALED); /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES). Only 26 U.S.C. ch. 38 (REPEALED) and 26 U.S.C. ch. 38 (ENVIRONMENTAL TAXES) were searched. Omit within to search the whole Code.',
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
        'with two topics, as OLRC spells them',
        { query: 'zyzzyva', in: 'notes', note_topics: [' Codification', '', 'amendment'] },
        'Only notes with topic codification, amendments were searched. Omit note_topics to search every note.',
      ],
      [
        'with one topic in two spellings, once',
        { query: 'zyzzyva', in: 'notes', note_topics: ['Prior Provisions', 'prior_provision'] },
        'Only notes with topic priorProvisions were searched. Omit note_topics to search every note.',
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
        `No matches in notes with these topics. 1 in text; call again with in: "text". 2 in names; call again with in: "names". ${ONLY_CODIFICATION}`,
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

  describe('names a topic that no note has', () => {
    itSays('nothing', [
      [
        'beside the topics that were searched',
        { query: 'zyzzyva', in: 'notes', note_topics: ['statutoryNotes', 'codifications'] },
        `No note in the Code has the topic statutoryNotes. ${TOPICS} ${ONLY_CODIFICATION}`,
      ],
      [
        'and says of no topic that it was searched when it knows none',
        { query: 'lunatic', in: 'notes', note_topics: ['statutoryNotes'] },
        `No note in the Code has the topic statutoryNotes. ${TOPICS}`,
      ],
      [
        'and leaves the query and within alone, which are not why nothing was found',
        {
          query: 'marriage union',
          in: 'notes',
          note_topics: ['statutoryNotes'],
          within: '1',
        },
        `No note in the Code has the topic statutoryNotes. ${TOPICS}`,
      ],
      [
        'and still points to the other corpora',
        { query: 'marriage', in: 'notes', note_topics: ['effective%'] },
        `No note in the Code has the topic effective%. ${TOPICS} No matches in notes with these topics. 1 in text; call again with in: "text". 2 in names; call again with in: "names".`,
      ],
      [
        'where the query matches nothing at all',
        { query: 'zyzzyva', in: 'notes', note_topics: ['statutoryNotes'] },
        `No note in the Code has the topic statutoryNotes. ${TOPICS}`,
      ],
      [
        'several of them in one sentence, each once and as it was given',
        {
          query: 'zyzzyva',
          in: 'notes',
          note_topics: ['effectiveDate*', ' Legislative History ', '-', 'effectiveDate*'],
        },
        `No note in the Code has the topic effectiveDate* or Legislative History or -. ${TOPICS}`,
      ],
      [
        'not where topics do not apply',
        { query: 'zyzzyva', note_topics: ['statutoryNotes'] },
        `${SET_ASIDE} ${NOTHING}`,
      ],
      [
        'not when it has notes outside within only',
        { query: 'zyzzyva', in: 'notes', note_topics: ['separability'], within: '42' },
        `${ONLY_TITLE_42} Only notes with topic separability were searched. Omit note_topics to search every note.`,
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
        `limit 2000 was reduced to 500, the most one call returns. ${NOTHING}`,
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

  describe('says what of a name was left out', () => {
    itSays('found', [
      [
        'when it is a year',
        { query: 'Respect for Marriage Act of 2022', in: 'names' },
        `${withoutYear(2022)} ${OTHER_YEAR} ${CHANGES}`,
      ],
      [
        'on a later page',
        { query: 'Marriage Act (1799)', in: 'names', limit: 1, offset: 1 },
        `${withoutYear(1799)} ${OTHER_YEAR}`,
      ],
      [
        'not when it is an article',
        { query: 'the Respect for Marriage Act', in: 'names' },
        CHANGES,
      ],
      [
        'not when a name has the year',
        { query: 'Securities Exchange Act of 1934', in: 'names' },
        CHANGES,
      ],
    ]);
  });

  describe('counts the names without an article', () => {
    itSays('found', [
      ['from the text', { query: 'the marriage' }, TWO_NAMES],
      ['from the notes', { query: 'the Respect for Marriage Act', in: 'notes' }, ONE_NAME],
      ['not without a year', { query: 'marriage 2022', in: 'notes' }, undefined],
      ['not without another word', { query: 'marriage the', in: 'notes' }, undefined],
    ]);
  });

  describe('says that parentheses were left out', () => {
    itSays('found', [
      ['21 deep', { query: `${nested(21, 'zyzzyva act')}`, in: 'notes' }, `${DEEP} ${TWO_NAMES}`],
      ['not 20 deep', { query: `${nested(20, 'zyzzyva act')}`, in: 'notes' }, TWO_NAMES],
      ['not around one word', { query: `${'('.repeat(40)}marriage${')'.repeat(40)}` }, TWO_NAMES],
    ]);
  });

  describe('says which words were not read as operators', () => {
    itSays('found', [
      ['or', { query: 'civil or action' }, OR_AS_WORD],
      ['or with a capital', { query: 'civil Or action' }, OR_AS_WORD],
      ['or between groups', { query: '(civil) or (suit equity)' }, OR_AS_WORD],
      ['or that is there twice, once', { query: 'civil or action or suit' }, OR_AS_WORD],
      ['not', { query: 'fraud not section' }, NOT_AS_WORD],
      ['both', { query: 'fraud or not section' }, `${OR_AS_WORD} ${NOT_AS_WORD}`],
      ['or in the notes', { query: 'marriage or act', in: 'notes' }, OR_AS_WORD],
      ['or on a later page', { query: 'civil or action', offset: 1 }, OR_AS_WORD],
      [
        'or beside parentheses that were left out',
        { query: `(civil or action) OR (${nested(20, 'zyzzyva act')})` },
        `${DEEP} ${OR_AS_WORD} ${TWO_NAMES}`,
      ],
      ['not and', { query: 'civil and action' }, undefined],
      ['not OR', { query: 'civil OR action' }, undefined],
      ['not or in quotation marks', { query: '"State or Territory"' }, undefined],
      ['not or at the end', { query: 'civil or' }, undefined],
      ['not or at the start', { query: 'or civil' }, undefined],
      ['not or beside OR', { query: 'civil OR or action' }, undefined],
      ['not one at the end', { query: 'civil not' }, undefined],
    ]);
  });

  describe('takes or and not as words of a heading or a name without a word', () => {
    itSays('found', [
      ['for a heading', { query: 'Statements or entries generally' }, undefined],
      ['for a heading in capitals', { query: 'CONTRACT or GRANT SPECIFICATIONS' }, undefined],
      [
        'for a heading on a later page',
        { query: 'Statements or entries generally', limit: 1, offset: 1 },
        undefined,
      ],
      [
        'but not for one outside within',
        { query: 'Statements or entries generally', within: 'Title 11, Appendix' },
        OR_AS_WORD,
      ],
      ['but not for a part of one', { query: 'statements or entries' }, OR_AS_WORD],
      [
        'but not for one with alternatives',
        { query: 'statements or entries generally OR zyzzyva' },
        OR_AS_WORD,
      ],
      ['for a name', { query: 'do not quokka', in: 'names' }, CHANGES],
      [
        'for a name without its year',
        { query: 'Do Not Quokka Act of 2004', in: 'names' },
        `${withoutYear(2004)} ${OTHER_YEAR} ${CHANGES}`,
      ],
      [
        'but not for a name in the notes',
        { query: 'do not quokka', in: 'notes' },
        `${NOT_AS_WORD} ${ONE_NAME}`,
      ],
    ]);
  });

  describe('says that a quotation mark was left out', () => {
    itSays('found', [
      ['at the start', { query: '"suit in equity' }, LONE_MARK],
      ['as a curly one', { query: '\u{201c}suit in equity' }, LONE_MARK],
      ['at the end', { query: 'suit in equity"' }, LONE_MARK],
      ['beside a phrase', { query: '"suit in equity" "law' }, LONE_MARK],
      ['beside or', { query: '"law or equity' }, `${LONE_MARK} ${OR_AS_WORD}`],
      ['of a heading', { query: '"Statements or entries generally' }, LONE_MARK],
      ['in the names', { query: '"marriage act', in: 'names' }, `${LONE_MARK} ${CHANGES}`],
      ['not with its partner', { query: '\u{201c}suit in equity"' }, undefined],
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

  describe('names a topic that no note has', () => {
    const UNKNOWN = `No note in the Code has the topic statutoryNotes. ${TOPICS}`;
    const note_topics = ['codification', 'statutoryNotes'];

    itSays('found', [
      [
        'though another one matches',
        { query: 'section', in: 'notes', note_topics, within: '50' },
        UNKNOWN,
      ],
      [
        'on a later page as well',
        { query: 'section', in: 'notes', note_topics, limit: 1, offset: 1 },
        UNKNOWN,
      ],
      [
        'in front of what to call next',
        { query: 'marriage', in: 'notes', note_topics: ['amendment', 'statutoryNotes'] },
        `${UNKNOWN} ${TWO_NAMES}`,
      ],
      [
        'not when every topic is known',
        { query: 'section', in: 'notes', note_topics: ['codification', 'priorProvision'] },
        undefined,
      ],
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
    expect(await past({ query: 'marriage act of 1799', in: 'names' })).toBe(
      `offset 40 is past the end of the list, which has 2 rows. ${withoutYear(1799)}`,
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

  it('is not asked whether its or is an operator', async () => {
    const notice = await noticeOf({ query: '5 U.S.C. \u{a7} 552 or 552a' });
    expect(notice).toBe(
      `${NO_PROVISION} This reads as a citation. Call uscode_get_section with "5 U.S.C. \u{a7} 552 or 552a".`,
    );
  });

  it('is said in every corpus, beside the rows it found', async () => {
    const reads = 'This reads as a citation. Call uscode_get_section with "Title 42".';
    const { hits, notice } = await search({ query: 'Title 42', in: 'notes' });
    expect(hits.length).toBeGreaterThan(0);
    expect(notice).toBe(reads);
    expect(await noticeOf({ query: 'Title 42', in: 'names' })).toContain(reads);
  });
});

describe('a query that names a section of an act', () => {
  it('is not asked whether a word of the name is an operator', async () => {
    const query = 'Do Not Quokka Act of 2003 \u{a7} 1';
    const { hits, notice } = await search({ query });
    expect(hits).toEqual([]);
    expect(notice).toBe(
      `No matches in text. 1 in notes; call again with in: "notes". ${NO_PROVISION} This names a section of an act. To find where it is codified, call uscode_find_references with "${query}".`,
    );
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
