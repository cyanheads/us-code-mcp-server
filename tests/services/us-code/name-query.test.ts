/**
 * @fileoverview Tests for reading a query as the name of a law: the article in front, the year at the
 * end, and quotation marks. Every reading runs against a real FTS5 table of names.
 * @module tests/services/us-code/name-query.test
 */

import { describe, expect, it } from 'vitest';
import {
  matchesWithoutMarks,
  type NameIndex,
  readName,
  translateName,
} from '@/services/us-code/name-query.js';
import { indexTexts } from '../../helpers/text-index.js';

const names = indexTexts({
  cleanAir: 'Clean Air Act',
  cleanAir1977: 'Clean Air Act Amendments of 1977',
  marriage: 'Respect for Marriage Act',
  voting: 'Voting Rights Act Amendments',
  voting1965: 'Voting Rights Act of 1965',
  naval: 'The Naval Stores Act',
  theInterior: 'Department of the Interior Appropriations Act',
  interior: 'Department of Interior Appropriations Act',
  authorities: 'Department of State Authorities Act, Fiscal Year 2017',
  columbia: '2005 District of Columbia Omnibus Act',
});

/** The names, of which only some are in the part that is searched. */
const indexOf = (isSearched: (name: string) => boolean = () => true): NameIndex => ({
  words: names.words,
  count: (match, part) =>
    names(match).filter((name) => part === 'everywhere' || isSearched(name)).length,
});
const EVERYWHERE = indexOf();

describe('a name', () => {
  it.each([
    ['the Clean Air Act', 'Clean Air Act', ['cleanAir', 'cleanAir1977']],
    ['THE Clean Air Act', 'Clean Air Act', ['cleanAir', 'cleanAir1977']],
    ['the the Clean Air Act', 'Clean Air Act', ['cleanAir', 'cleanAir1977']],
    ['(the) Clean Air Act', 'Clean Air Act', ['cleanAir', 'cleanAir1977']],
    ['-amendments the Clean Air Act', 'Clean Air Act -amendments', ['cleanAir']],
    ['the Naval Stores Act', 'Naval Stores Act', ['naval']],
    ['the "Clean Air" Act', '"Clean Air" Act', ['cleanAir', 'cleanAir1977']],
    [
      '(the Clean Air Act) OR (the Respect for Marriage Act)',
      '(Clean Air Act) OR (Respect for Marriage Act)',
      ['cleanAir', 'cleanAir1977', 'marriage'],
    ],
    ['act -(the Clean Air Act)', 'act -(Clean Air Act)', undefined],
    // The article inside a name tells it from another.
    [
      'the Department of the Interior Appropriations Act',
      'Department of the Interior Appropriations Act',
      ['theInterior'],
    ],
  ])('goes without the article in front of it: %s', (query, effectiveQuery, found) => {
    const { query: read, yearLeftOut } = readName(query, EVERYWHERE);
    expect(read.effectiveQuery).toBe(effectiveQuery);
    expect(yearLeftOut).toBeUndefined();
    if (found) expect(names(read.match)).toEqual(found);
    else expect(names(read.match)).toHaveLength(8);
    expect(translateName(query, names.words)).toEqual(read);
  });

  it.each([
    ['Clean Air Act of 1963', 'Clean Air Act', '1963', ['cleanAir', 'cleanAir1977']],
    ['Clean Air Act, 1963', 'Clean Air Act', '1963', ['cleanAir', 'cleanAir1977']],
    ['The Clean Air Act (1963)', 'Clean Air Act', '1963', ['cleanAir', 'cleanAir1977']],
    ['the Clean Air Act (of 1963)', 'Clean Air Act', '1963', ['cleanAir', 'cleanAir1977']],
    ['Clean Air Act 1963', 'Clean Air Act', '1963', ['cleanAir', 'cleanAir1977']],
    ['Clean Air Act of 1963 -amendments', 'Clean Air Act -amendments', '1963', ['cleanAir']],
    ['"Respect for Marriage Act" of 2022', '"Respect for Marriage Act"', '2022', ['marriage']],
    [
      'Clean OR Voting Act of 1799',
      'Clean OR Voting Act',
      '1799',
      ['cleanAir', 'cleanAir1977', 'voting', 'voting1965'],
    ],
    [
      'Department of State Authorities Act, Fiscal Year 2018',
      'Department of State Authorities Act Fiscal Year',
      '2018',
      ['authorities'],
    ],
  ])('goes without a year that no name has: %s', (query, effectiveQuery, year, found) => {
    const { query: read, yearLeftOut } = readName(query, EVERYWHERE);
    expect(read.effectiveQuery).toBe(effectiveQuery);
    expect(yearLeftOut).toBe(year);
    expect(names(read.match)).toEqual(found);
    // A count of names beside a search of the text says how many have the year.
    expect(names(translateName(query, names.words).match)).toEqual([]);
  });

  it.each([
    ['a name with this year', 'Voting Rights Act of 1965', ['voting1965']],
    ['a year alone', '1965', ['voting1965']],
    ['a year that is all of it', 'of 1963', []],
    ['a year beside an OR', 'Clean Air Act 1963 OR 1977', ['cleanAir1977']],
    ['a year in quotation marks', 'Clean Air Act "1963"', []],
    ['an "of" in quotation marks', 'Respect for Marriage Act "of" 2022', []],
    ['a year in front', '2004 District of Columbia Omnibus Act', []],
    ['words behind the year', 'Clean Air Act of 1963 as amended', []],
    ['a number that is no year', 'Clean Air Act of 1650', []],
    ['two years in one', 'Clean Air Act of 1963-1977', []],
    ['a year in a group', '(Clean Air Act of 1963) OR (Clean Air Act of 1970)', []],
    ['another word that no name has', 'Unicorn Act of 1963', []],
    ['an article alone', 'the', ['naval', 'theInterior']],
    ['an article beside an OR', 'the OR marriage', ['marriage', 'naval', 'theInterior']],
    ['an article in quotation marks', '"the" Naval Stores Act', ['naval']],
    ['an article with nothing but an exclusion', 'the -naval', ['theInterior']],
    ['a phrase that starts with an article', '"the Clean Air Act"', []],
  ])('is read as it was given with %s', (_, query, found) => {
    const { query: read, yearLeftOut } = readName(query, EVERYWHERE);
    expect(yearLeftOut).toBeUndefined();
    expect(names(read.match)).toEqual(found);
    const again = readName(read.effectiveQuery, EVERYWHERE);
    expect(again.yearLeftOut).toBeUndefined();
    expect(again.query.match).toBe(read.match);
    expect(again.query.effectiveQuery).toBe(read.effectiveQuery);
  });

  it('keeps its year when the name with it stands outside the part searched', () => {
    const inPart = indexOf((name) => name === 'voting');
    const { query: read, yearLeftOut } = readName('Voting Rights Act of 1965', inPart);
    expect(yearLeftOut).toBeUndefined();
    expect(read.effectiveQuery).toBe('Voting Rights Act of 1965');
  });

  it('keeps its year when the part searched has no name without it either', () => {
    const inPart = indexOf((name) => name === 'voting');
    expect(readName('Clean Air Act of 1963', inPart).query.effectiveQuery).toBe(
      'Clean Air Act of 1963',
    );
    expect(readName('Voting Rights Act of 1963', inPart)).toMatchObject({
      query: { effectiveQuery: 'Voting Rights Act' },
      yearLeftOut: '1963',
    });
  });
});

describe('a name without its quotation marks', () => {
  it.each([
    ['with an article', '"the Clean Air Act"'],
    ['with a year', '"Respect for Marriage Act of 2022"'],
    ['with words in another order', '"Marriage Respect Act"'],
    ['with a phrase that a prefix ends', '"Air Clean Amend"*'],
    ['with two phrases', '"Air Clean" "Act Amendments"'],
    ['in a group', '("the Clean Air Act") OR (unicorn act)'],
  ])('matches %s', (_, query) => {
    expect(names(readName(query, EVERYWHERE).query.match)).toEqual([]);
    expect(matchesWithoutMarks(query, EVERYWHERE)).toBe(true);
  });

  it.each([
    ['of words that no name has', '"Clean Unicorn Act"'],
    ['of words that are in no name together', '"Clean Marriage Act"'],
    ['that has no phrase', 'Clean Unicorn Act'],
    ['with one word in quotation marks', '"unicorn"'],
    ['with a hyphen in place of quotation marks', 'clean-act'],
    ['with too many words for one search', `"${'a b c d e '.repeat(4)}${words(60)}"`],
  ])('does not match %s', (_, query) => {
    expect(matchesWithoutMarks(query, EVERYWHERE)).toBe(false);
  });

  it('is looked for in the part searched', () => {
    const inPart = indexOf((name) => name === 'voting');
    expect(matchesWithoutMarks('"the Clean Air Act"', inPart)).toBe(false);
  });
});

/** Different words: `word0`, `word1`, and so on. */
function words(count: number): string {
  return Array.from({ length: count }, (_, at) => `word${at}`).join(' ');
}
