/**
 * @fileoverview Tests for the section citations that OLRC did not link and only the wording makes.
 * Unless a test says otherwise, the text stands in title 10, whose bare numbers mean title 10.
 * @module tests/services/us-code/uslm/text-citations.test
 */

import { describe, expect, it } from 'vitest';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import { type CitationContext, readTextCitations } from '@/services/us-code/uslm/text-citations.js';
import { fixtureUnit, renderUnit } from '../../../helpers/uslm.js';
import { countWork } from '../../../helpers/work-meter.js';

const TITLE_10: CitationContext = {
  bareMeansSameTitle: true,
  links: [],
  quotesOtherActs: false,
  title: '10',
};

/** Citations as `<title>:<number>/<path>`. */
function cited(text: string, context: Partial<CitationContext> = {}): string[] {
  return readTextCitations(text, { ...TITLE_10, ...context }).map(
    ({ number, path, title }) => `${title}:${number}${path && `/${path}`}`,
  );
}

/** Reads a text whose bare numbers mean nothing, as in a note or a title that is not law. */
const citedInNote = (text: string, context: Partial<CitationContext> = {}) =>
  cited(text, { bareMeansSameTitle: false, ...context });

describe('the title of a list', () => {
  it.each([
    ['sections 2104 and 2105, respectively, of title 5', ['5:2104', '5:2105']],
    [
      '(except sections 3302, 3501(b), and 4711) of subtitle I of title 41',
      ['41:3302', '41:3501/b', '41:4711'],
    ],
    ['section 1030, or 1367 or chapter 119 or 206 of title 18', ['18:1030', '18:1367']],
    ['(as defined in section 61) of the taxpayer', ['10:61']],
    ['(as defined in sections 501 and 510) of such Act', []],
    ['section 6301(a) and (b)(1)\u{2013}(3) of title 41', ['41:6301/a']],
    ['section 2104 of title 5 applies', ['5:2104']],
    ['section 2104 of title 50 Appendix', []],
    ['section 5 of title 14, Code of Federal Regulations', []],
  ])('is found, or left alone, past what stands before it: %s', (text, citations) => {
    expect(cited(text)).toEqual(citations);
    expect(cited(`The Secretary may, under ${text}, act.`)).toEqual(citations);
  });

  it.each([
    ['sections 603 and 604 of this title', ['10:603', '10:604']],
    ['Sections 603 to 605 of this title', ['10:603', '10:605']],
    ['section 552a(b)(7) of title 5', ['5:552a/b/7']],
    ['section 1395w-4 of title 42', ['42:1395w\u{2013}4']],
    ['section 1395w\u{2013}4(c)(1)(A) of title 42', ['42:1395w\u{2013}4/c/1/A']],
    ['section 501(c)(3) or (6) of title 26', ['26:501/c/3']],
    ['section 7 of title 05', ['5:7']],
    ['section 632(p)(5) [^1] of title 15', ['15:632/p/5']],
    ['sections 3 [^1], 4 ^2 and 5 of title 2', ['2:3', '2:4', '2:5']],
    ['section 4 (relating to fees) of title 7', ['7:4']],
    ['sections 11 and 12, inclusive, of title 9', ['9:11', '9:12']],
    ['section 14 of chapter 3 of title 21', ['21:14']],
    ['section 14 in title 21', ['21:14']],
  ])('is read from the words that follow it: %s', (text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
  });

  it.each([
    'section 5 of the Clean Air Act',
    'sections 3 and 4 of such Act',
    'section 12 of Pub. L. 100\u{2013}1',
    'section 27.952 of title 14, Code of Federal Regulations',
    'section 5 of title 40, C.F.R.',
    'section 5 of title 40 CFR',
    'section 5 of title 5, Appendix',
    'section 5 of the title',
    'section 14 of the Act of 1934',
  ])('is none where the words name another act or another code: %s', (text) => {
    expect(cited(text)).toEqual([]);
  });
});

describe('a list without a title', () => {
  it.each([
    ['under section 6013, the Secretary', ['10:6013']],
    ['sections 601, 602, and 603 apply', ['10:601', '10:602', '10:603']],
    ['section 601 or 602(a).', ['10:601', '10:602/a']],
    ['section 6013', ['10:6013']],
  ])('means the same title where bare numbers do: %s', (text, citations) => {
    expect(cited(text)).toEqual(citations);
    expect(citedInNote(text)).toEqual([]);
  });

  it('ends before a tail that only commas join, since that may count something else', () => {
    expect(cited('under section 14526, 75 percent of the funds')).toEqual(['10:14526']);
    expect(cited('sections 5 and 6, 30 days after enactment')).toEqual(['10:5', '10:6']);
  });

  it('keeps such a tail when a title follows it', () => {
    expect(citedInNote('section 14526, 75 of this title')).toEqual(['10:14526', '10:75']);
    expect(citedInNote('sections 5, 6, 7 of title 2')).toEqual(['2:5', '2:6', '2:7']);
  });

  it('is not read from numbers that are not sections', () => {
    expect(
      cited('subsection 5 and paragraphs 6 and 7; section (a); sections of this title'),
    ).toEqual([]);
    expect(cited('section 1.401 of the regulations')).toEqual([]);
  });
});

describe('a citation of the Code by its abbreviation', () => {
  it.each([
    ['42 U.S.C. 1320a\u{2013}7b', ['42:1320a\u{2013}7b']],
    ['(5 U.S.C. 552a(b))', ['5:552a/b']],
    ['42 U.S.C. \u{a7} 405(g)', ['42:405/g']],
    ['28 U. S. C. \u{a7}\u{a7} 1331', ['28:1331']],
  ])('is read anywhere: %s', (text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
    expect(cited(text)).toEqual(citations);
  });
});

describe('a quotation', () => {
  const quoted =
    'Pub. L. 1\u{2013}2 provided: “Sections 1908 and 1909 of this title [amending section 4 of this title] shall expire.” See section 5 of this title.';

  it('of another act means a title of that act, outside square brackets', () => {
    expect(citedInNote(quoted, { quotesOtherActs: true })).toEqual(['10:4', '10:5']);
  });

  it('of the Code itself means the title of the text', () => {
    expect(citedInNote(quoted, { quotesOtherActs: false })).toEqual([
      '10:1908',
      '10:1909',
      '10:4',
      '10:5',
    ]);
  });

  it('goes on over paragraphs that each open with a mark', () => {
    expect(
      citedInNote(
        '“(a) section 1 of this title.\n“(b) section 2 of this title.”\nSection 3 of this title.',
        { quotesOtherActs: true },
      ),
    ).toEqual(['10:3']);
  });

  it('that names a title by its number means that title', () => {
    expect(citedInNote('“section 5 of title 28”', { quotesOtherActs: true })).toEqual(['28:5']);
  });

  it('in the published notes is told from the brackets inside it', () => {
    const [note] = renderNotes(fixtureUnit('usc21-unquoted-name.xml', '/us/usc/t21/s301').notes);
    if (!note) throw new Error('The section has a note');
    // `[sections 1 to 5, 7 to 15, and 372a of this title]` stands in brackets inside the quotation.
    expect(
      citedInNote(note.text, { links: note.links, quotesOtherActs: true, title: '21' }),
    ).toEqual(['21:1', '21:5', '21:7', '21:15', '21:372a']);
  });
});

describe('links', () => {
  const text = 'sections 77q(a) and 78i of this title and section 78o of this title';
  const at = (words: string) => ({
    start: text.indexOf(words),
    end: text.indexOf(words) + words.length,
  });

  it('are left to OLRC, and the rest of their list is read', () => {
    expect(citedInNote(text, { links: [at('77q(a)')] })).toEqual(['10:78i', '10:78o']);
    expect(citedInNote(text, { links: [at('section 78o'), at('78i')] })).toEqual(['10:77q/a']);
  });

  it('in a published section leave what they do not cover', () => {
    const { links, text: words } = renderUnit(
      fixtureUnit('usc15-names-in-text.xml', '/us/usc/t15/s78j'),
    );
    expect(citedInNote(words, { links, title: '15' })).toEqual([
      '15:78i',
      '15:78o',
      '15:78p',
      '15:78t',
      '15:78u\u{2013}1',
    ]);
  });
});

describe('the place of a citation', () => {
  it('is the word before the first number, and each further number', () => {
    const text = 'See sections 603, 604(a), and 605 of this title, and 5 U.S.C. 552.';
    expect(
      readTextCitations(text, TITLE_10).map(({ at, number }) => [number, text.slice(at, at + 8)]),
    ).toEqual([
      ['603', 'sections'],
      ['604', '604(a), '],
      ['605', '605 of t'],
      ['552', '5 U.S.C.'],
    ]);
  });
});

describe('published sections', () => {
  it('of title 26 cite by bare number', () => {
    const { links, text } = renderUnit(
      fixtureUnit('usc26-bare-citations.xml', '/us/usc/t26/s1252'),
    );
    expect(cited(text, { links, title: '26' })).toEqual(['26:175', '26:175', '26:1245']);
  });

  it('cite a range by its ends, and more than one title', () => {
    const quoted = renderUnit(fixtureUnit('usc05-quoted-labels.xml', '/us/usc/t5/s9507')).text;
    expect(cited(quoted, { title: '5' }).slice(0, 4)).toEqual([
      '5:9502',
      '5:9510',
      '5:4703',
      '5:4701/a/4',
    ]);
    const { links, text } = renderUnit(fixtureUnit('usc18-flush-text.xml', '/us/usc/t18/s2326'));
    expect(cited(text, { links, title: '18' })).toEqual([
      '18:1028',
      '18:1029',
      '18:1341',
      '18:1342',
      '18:1343',
      '18:1344',
      '18:1347',
    ]);
  });
});

describe('the scan', () => {
  const run = (piece: string, length: number) => piece.repeat(Math.ceil(length / piece.length));
  const read = (text: string) => readTextCitations(text, { ...TITLE_10, quotesOtherActs: true });

  /** Runs that a pattern can go back over, with how many citations 100,000 characters hold. */
  const RUNS: [what: string, opening: string, piece: string, citations: number][] = [
    ['numbers in one list', 'section ', '1, ', 1],
    ['numbers joined by a word', 'sections ', '12 and ', 14_286],
    ['subdivisions of one section', 'section 1', '(a)', 1],
    ['spaced subdivisions of one section', 'section 1', ' (a) and', 1],
    ['list openings', '', 'section ', 0],
    ['sections without an end', '', 'section 5 or chapter ', 4_762],
    ['parts before a title that never comes', 'section 5', ' of subtitle I', 0],
    ['open parentheses', '', 'section 5 (', 9_091],
    ['closed parentheses', '', 'section 5) of ', 7_143],
    ['chapters that share a title', 'section 5 or chapter ', '1 or ', 1],
    ['footnote calls', 'section 5', ' [^1]', 1],
    ['digits', 'section ', '1', 0],
    ['digits with letters', 'section ', '1a', 0],
    ['quotation marks', 'section 5 of this title', '“”[', 1],
    ['citations by abbreviation', '', '5 U.S.C. 552 ', 7_693],
    ['numbers before no abbreviation', '', '5 U. S. ', 0],
    ['spaces', 'section 5', ' ', 1],
  ];
  /** Repeated groups, which the work meter follows by recursion and so only so far. */
  const NESTED = new Set(['subdivisions of one section', 'footnote calls']);

  it.each(RUNS)('does work in proportion to a long run of %s', (what, opening, piece) => {
    const length = NESTED.has(what) ? 150 : 5_000;
    const work = (size: number) => {
      const text = opening + run(piece, size);
      return countWork(() => read(text));
    };
    // Four times the text takes four times the work. Quadratic work would take sixteen times.
    expect(work(length * 4) / work(length)).toBeLessThan(4.4);
  });

  it.each(RUNS)('reads 100,000 characters of %s', (_, opening, piece, citations) => {
    expect(read(opening + run(piece, 100_000))).toHaveLength(citations);
  });
});
