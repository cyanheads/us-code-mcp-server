/**
 * @fileoverview Tests for the section citations that OLRC did not link and only the wording makes.
 * Unless a test says otherwise, the text stands in title 10, whose bare numbers mean title 10.
 * @module tests/services/us-code/uslm/text-citations.test
 */

import { describe, expect, it } from 'vitest';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import {
  type CitationContext,
  dispositionDirections,
  readTextCitations,
  type TextCitation,
} from '@/services/us-code/uslm/text-citations.js';
import { fixtureUnit, renderUnit } from '../../../helpers/uslm.js';
import { countWork } from '../../../helpers/work-meter.js';

const TITLE_10: CitationContext = {
  bareMeansSameTitle: true,
  links: [],
  quotesOtherActs: false,
  title: '10',
};

/** `<title>:<number>/<path>` */
const short = ({ number, path, title }: Omit<TextCitation, 'at'>): string =>
  `${title}:${number}${path && `/${path}`}`;

/** Citations in short. */
function cited(text: string, context: Partial<CitationContext> = {}): string[] {
  return readTextCitations(text, { ...TITLE_10, ...context }).citations.map(short);
}

/** Reads a text whose bare numbers mean nothing, as in a note or a title that is not law. */
const citedInNote = (text: string, context: Partial<CitationContext> = {}) =>
  cited(text, { bareMeansSameTitle: false, ...context });

describe('directions in placeholder notes', () => {
  it.each([
    [
      'See, generally, sections 3201, 3203, 3204, and 3205 of this title.',
      ['10:3201', '10:3203', '10:3204', '10:3205'],
    ],
    ['See, now, sections 35 to 37 of Title 30.', ['30:35', '30:37']],
    ['See sections 6271 to 6283, repsectively, of Title 10.', ['10:6271', '10:6283']],
    [
      'See sections 20102, 20103 note, 20108, and 24902 of Title 49.',
      ['49:20102', '49:20108', '49:24902'],
    ],
    [
      'See section 101 et seq. and 103 et seq. of Title 28, and section 7 of this title.',
      ['28:101', '28:103', '10:7'],
    ],
    ['See section 1 of this title. Under section 2 and section 3 of this title.', ['10:1']],
    ['See Codification note set out under section 8 of this title.', []],
    ['See section 9 of Pub. L. 111–4.', []],
    ['Loans under sections 1 to 3 of this title.', []],
  ])('takes only the directed list from %s', (words, expected) => {
    expect(dispositionDirections(words, '10').map(short)).toEqual(expected);
  });

  it('reads this title in an appendix as the title itself', () => {
    expect(dispositionDirections('See section 924 of this title.', '18a').map(short)).toEqual([
      '18:924',
    ]);
  });
});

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
    [
      'section 6301(a) and (b)(1)\u{2013}(3) of title 41',
      ['41:6301/a', '41:6301/b/1', '41:6301/b/3'],
    ],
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
    ['section 501(c)(3) or (6) of title 26', ['26:501/c/3', '26:501/c/6']],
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

describe('a list of subdivisions', () => {
  it.each([
    ['section 401(a) or (k) of title 26', ['26:401/a', '26:401/k']],
    ['section 552(b)(6), (7)(C), and (c) of title 5', ['5:552/b/6', '5:552/b/7/C', '5:552/c']],
    [
      'sections 1323(2)(A)(iii), (2)(B), and 1324(b), (c) of this title',
      ['10:1323/2/A/iii', '10:1323/2/B', '10:1324/b', '10:1324/c'],
    ],
    [
      'section 2000e\u{2013}5(f) or 2000e\u{2013}5(k) of title 42',
      ['42:2000e\u{2013}5/f', '42:2000e\u{2013}5/k'],
    ],
    ['section 8412 (a) or (b) of title 5', ['5:8412/a', '5:8412/b']],
    ['section 632(p)(5) [^1] or (6) [^2] of title 15', ['15:632/p/5', '15:632/p/6']],
    ['section 3771(a)(1) & (8) of title 18', ['18:3771/a/1', '18:3771/a/8']],
  ])('is read to its end, each label at its own level: %s', (text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
    expect(cited(`${text}, as amended`)).toEqual(citations);
  });

  it.each([
    ['section 6101(b) to (d) of title 41', ['41:6101/b', '41:6101/d']],
    [
      'section 8211(11)(A) through (G) and (I) of title 42',
      ['42:8211/11/A', '42:8211/11/G', '42:8211/11/I'],
    ],
    [
      'section 44907(a)\u{2013}(d)(1)(A) and (d)(1)(C)\u{2013}(f) of title 49',
      ['49:44907/a', '49:44907/d/1/A', '49:44907/d/1/C', '49:44907/f'],
    ],
    // `(v)` follows `(h)` and `(i)`. The end of a range has the labels around its start.
    ['section 5(h)(1)(A)(i) to (v) of title 5', ['5:5/h/1/A/i', '5:5/h/1/A/v']],
  ])('gives both ends of a range: %s', (text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
  });

  it.each([
    ['two levels fit', 'section 1396d(l)(2)(B)(i) and (ii) of title 42', ['42:1396d/l/2/B/i']],
    ['no level fits', 'section 1801(a), (1), (2), or (3) of title 50', ['50:1801/a']],
    [
      'an earlier one is not known',
      'section 408(a), (2), (b), and 409(b), (c) of title 26',
      ['26:408/a', '26:409/b', '26:409/c'],
    ],
    ['the section has none before it', 'section 361, (b), and (c) of title 11', ['11:361']],
  ])('leaves out a label when %s', (_, text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
  });

  it('is not made of the labels that count off a sentence', () => {
    expect(cited('if (A) the plan meets section 361, and (B) the debtor agrees')).toEqual([
      '10:361',
    ]);
    expect(cited('(1) under section 304(b), (2) the court')).toEqual(['10:304/b']);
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
    ['(5 U.S.C. 552(b)(6), (7)(C))', ['5:552/b/6', '5:552/b/7/C']],
    ['[21 U.S.C. 355, 360(k), 360c(f)(2), 360e]', ['21:355', '21:360/k', '21:360c/f/2', '21:360e']],
    ['(20 U.S.C. 1419, 1431 et seq.)', ['20:1419', '20:1431']],
    ['28 U.S.C. \u{a7}\u{a7} 2246 and 2247 and the decision', ['28:2246', '28:2247']],
    ['(5 U.S.C. 552a, 42 U.S.C. 1983)', ['5:552a', '42:1983']],
    ['(16 U.S.C. 1, 2\u{2013}4), as amended', ['16:1', '16:2\u{2013}4']],
    // A year, a percentage, and a short form of `460l\u{2013}11` are no sections of the title.
    ['18 U.S.C. 212, 1964 ed.', ['18:212']],
    ['5 U.S.C. 5376 to 102 percent of the rate', ['5:5376']],
    ['(16 U.S.C. 460l\u{2013}4 through 11)', ['16:460l\u{2013}4']],
  ])('is read anywhere: %s', (text, citations) => {
    expect(citedInNote(text)).toEqual(citations);
    expect(cited(text)).toEqual(citations);
  });
});

describe('a range of sections', () => {
  /** Ranges as `<title>:<from>..<to>`. */
  const ranges = (text: string, context: Partial<CitationContext> = {}) =>
    readTextCitations(text, { ...TITLE_10, bareMeansSameTitle: false, ...context }).ranges.map(
      ({ from, title, to }) =>
        `${short({ ...from, title })}..${short({ ...to, title }).replace(`${title}:`, '')}`,
    );

  it.each([
    ['sections 551 through 559 of title 5', ['5:551..559']],
    ['sections 551 to 559 of this title', ['10:551..559']],
    ['section 551 to 559 of this title', ['10:551..559']],
    ['sections 551, 553 through 559, and 701 through 706 of title 5', ['5:553..559', '5:701..706']],
    ['sections 218 [^1] to 220 of title 50', ['50:218..220']],
    ['sections 1463, to 1464, 1466a of title 12', ['12:1463..1464']],
    ['15 U.S.C. 80a\u{2013}1 to 80b\u{2013}2', ['15:80a\u{2013}1..80b\u{2013}2']],
    ['(42 U.S.C. 1521 to 1524, 1531 to 1536)', ['42:1521..1524', '42:1531..1536']],
    ['42 U.S.C. 300aa\u{2013}1\u{2013}300aa\u{2013}34', ['42:300aa\u{2013}1..300aa\u{2013}34']],
    ['40 U.S.C. 276a\u{2013}276a\u{2013}5', ['40:276a..276a\u{2013}5']],
    ['42 U.S.C. 2296a-2297h-13', ['42:2296a..2297h\u{2013}13']],
    ['sections 151\u{2014}156 of title 45', ['45:151..156']],
    ['sections 354(b) through 360 of title 47', ['47:354/b..360']],
    ['section 6101(b) to (d) of title 41', ['41:6101/b..6101/d']],
  ])('is told apart from its ends: %s', (text, expected) => {
    expect(ranges(text)).toEqual(expected);
  });

  it.each([
    ['whose second number is lower', '16 U.S.C. 460l\u{2013}4 through 11'],
    ['that can be the number of one section', 'sections 3114\u{2013}3116 of title 10'],
    ['of another act', 'sections 101 to 105 of the Clean Air Act'],
    ['between two citations', 'from section 5 to section 7 of this title'],
    ['of a number and a dash that ends a line', 'section 5\u{2014}7 days'],
  ])('is none %s', (_, text) => {
    expect(ranges(text)).toEqual([]);
  });

  it('is left out with the end of a list that may not belong to it', () => {
    const bare = { bareMeansSameTitle: true };
    expect(ranges('sections 5 to 7 apply', bare)).toEqual(['10:5..7']);
    expect(ranges('sections 5 and 6, 30 to 60, 90 days', bare)).toEqual(['10:30..60']);
    expect(ranges('5 U.S.C. 551 to 559, 90 days', bare)).toEqual(['5:551..559']);
  });

  it('stands where its first section does, also when OLRC linked that one', () => {
    const text = 'See sections 551, 553 to 559 of title 5 and 15 U.S.C. 77a to 77aa.';
    const link = { start: text.indexOf('15 U'), end: text.indexOf(' to 77aa') };
    const { citations, ranges: found } = readTextCitations(text, { ...TITLE_10, links: [link] });
    expect(found.map(({ at }) => text.slice(at, at + 12))).toEqual([
      '553 to 559 o',
      '15 U.S.C. 77',
    ]);
    expect(citations.map(short)).toEqual(['5:551', '5:553', '5:559', '15:77aa']);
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
      readTextCitations(text, TITLE_10).citations.map(({ at, number }) => [
        number,
        text.slice(at, at + 8),
      ]),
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
  const read = (text: string) =>
    readTextCitations(text, { ...TITLE_10, quotesOtherActs: true }).citations;

  /** Runs that a pattern can go back over, with how many citations 100,000 characters hold. */
  const RUNS: [what: string, opening: string, piece: string, citations: number][] = [
    ['numbers in one list', 'section ', '1, ', 1],
    ['numbers joined by a word', 'sections ', '12 and ', 14_286],
    ['subdivisions of one section', 'section 1', '(a)', 1],
    ['spaced subdivisions of one section', 'section 1', ' (a) and', 12_500],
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
    ['ranges in one list', 'sections ', '12 to 13, ', 20_000],
    ['ranges of subdivisions', 'section 1(a)', '\u{2013}(b)', 25_001],
    ['subdivisions that fit two levels', 'section 1(a)(1)(A)(i)', ' and (v)', 1],
    ['numbers with dashes', '5 U.S.C. ', '1\u{2013}', 25_000],
    ['numbers behind an abbreviation', '5 U.S.C. ', '1, ', 1],
    ['citations that end in a number', '', '5 U.S.C. 1, ', 8_334],
  ];
  /** Repeated groups, which the work meter follows by recursion and so only so far. */
  const NESTED = new Set(['subdivisions of one section', 'footnote calls']);

  it.each(RUNS)('does work in proportion to a long run of %s', (what, opening, piece) => {
    const length = NESTED.has(what) ? 150 : 5_000;
    const work = (size: number) => {
      const text = opening + run(piece, size);
      return countWork(() => read(text));
    };
    // Four times the text takes four times the work.
    expect(work(length * 4) / work(length)).toBeLessThan(4.4);
  });

  it.each(RUNS)('reads 100,000 characters of %s', (_, opening, piece, citations) => {
    expect(read(opening + run(piece, 100_000))).toHaveLength(citations);
  });
});
