/**
 * @fileoverview Tests for the queries on a finished index. Every answer comes out of a file the real
 * builder wrote, from cut titles or from a few sections written for one question.
 * @module tests/services/us-code/us-code-index.test
 */

import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { translateQuery } from '@/services/us-code/search-query.js';
import type { SearchCorpus, SearchRequest, UnitScope } from '@/services/us-code/types.js';
import { IndexFormatError, UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import {
  type BuiltIndex,
  buildFrom,
  packFixtures,
  packTitles,
  RELEASE,
  section,
} from '../../helpers/uslm-index.js';

const directory = temporaryDirectory();
const ALL = { limit: 1_000, offset: 0 };

let code: BuiltIndex;
let index: UsCodeIndex;

beforeAll(async () => {
  code = await buildFrom(directory, packFixtures());
  ({ index } = code);
});
afterAll(() => index.close());

function idOf(key: string, from: UsCodeIndex = index): number {
  const unit = from.unitByKey(key);
  if (!unit) throw new Error(`The index holds no ${key}`);
  return unit.id;
}

function scopeOf(key: string, from: UsCodeIndex = index): UnitScope {
  const scope = from.scope(idOf(key, from));
  if (!scope) throw new Error(`The index holds no ${key}`);
  return scope;
}

/** Position of a subdivision in the outline of its unit. */
function entryOf(unitId: number, path: string, nth = 1): number {
  const entries = [...index.outline(unitId).entries()].filter(([, [at]]) => at === path);
  const [position] = entries[nth - 1] ?? [];
  if (position === undefined) throw new Error(`The unit has no ${path}`);
  return position;
}

describe('opening', () => {
  it('tells the edition of the Code and when it was built', () => {
    expect(index.release).toEqual(RELEASE);
    expect(new Date(index.builtAt).toISOString()).toBe(index.builtAt);
  });

  /** A copy of the index after a change to it. */
  function changed(name: string, sql: string): string {
    const path = join(directory, name);
    copyFileSync(code.path, path);
    const db = new DatabaseSync(path);
    db.exec(sql);
    db.close();
    return path;
  }

  it.each(['schema_version', 'release_point', 'current_through', 'built_at'])(
    'fails without a %s, which a build writes last',
    (key) => {
      const path = changed(`no-${key}.db`, `DELETE FROM meta WHERE key = '${key}'`);
      expect(() => UsCodeIndex.open(path)).toThrow(IndexFormatError);
    },
  );

  it('fails on another schema version, on a missing file, and on a file of another kind', () => {
    const newer = changed('newer.db', "UPDATE meta SET value = '999' WHERE key = 'schema_version'");
    expect(() => UsCodeIndex.open(newer)).toThrow(IndexFormatError);
    expect(() => UsCodeIndex.open(join(directory, 'missing.db'))).toThrow();
    const text = join(directory, 'text.db');
    writeFileSync(text, 'not a database '.repeat(1_000));
    expect(() => UsCodeIndex.open(text)).toThrow();
  });
});

describe('units', () => {
  it('are summarized with everything around them', () => {
    expect(index.summary(idOf('/us/usc/t42/s1983'))).toEqual({
      id: idOf('/us/usc/t42/s1983'),
      key: '/us/usc/t42/s1983',
      kind: 'section',
      title: '42',
      label: '\u{a7} 1983',
      citation: '42 U.S.C. \u{a7} 1983',
      heading: 'Civil action for deprivation of rights',
      status: 'current',
      positiveLaw: false,
      sectionCount: 0,
      noteCount: 0,
      sourceUrl: 'https://uscode.house.gov/us/usc/t42/s1983/',
      location:
        'Title 42\u{2014}THE PUBLIC HEALTH AND WELFARE \u{203a} CHAPTER 21\u{2014}CIVIL RIGHTS \u{203a} SUBCHAPTER I\u{2014}GENERALLY',
      ancestors: [
        { key: '/us/usc/t42', label: 'Title 42', heading: 'THE PUBLIC HEALTH AND WELFARE' },
        { key: '/us/usc/t42/ch21', label: 'CHAPTER 21', heading: 'CIVIL RIGHTS' },
        { key: '/us/usc/t42/ch21/schI', label: 'SUBCHAPTER I', heading: 'GENERALLY' },
      ],
    });
    expect(index.summary(0)).toBeUndefined();
  });

  it('are found by identifier, all that share it, and by the path of their page', () => {
    expect(index.unitsByIdentifier('/us/usc/t28/s1932').map(({ key }) => key)).toEqual([
      '/us/usc/t28/s1932~1',
      '/us/usc/t28/s1932~2',
    ]);
    expect(index.unitByUrlPath('/us/usc/t28/s1932-1/')?.key).toBe('/us/usc/t28/s1932~2');
    expect(index.unitByKey('/us/usc/t28/s1932')).toBeUndefined();
  });

  it('name an appendix once in a location, though its number is its name', () => {
    expect(index.summary(idOf('/us/usc/t5a/~1/~1'))?.location).toBe(
      'Title 5\u{2014}APPENDIX \u{203a} FEDERAL ADVISORY COMMITTEE ACT',
    );
  });

  it('are listed under a unit page by page', () => {
    const parent = idOf('/us/usc/t26/stD/ch38~1');
    const pages = [0, 1, 2, 3].flatMap((offset) => index.childPage(parent, { limit: 1, offset }));
    expect(pages.map(({ status }) => status)).toEqual(['repealed', 'repealed', 'repealed']);
    expect(pages.map(({ id }) => id)).toEqual(index.children(parent).map(({ id }) => id));
    expect(index.childCount(parent)).toBe(3);
    expect(index.childCount(idOf('/us/usc/t42/s1983'))).toBe(0);
  });

  it('are listed as titles in order, with the standing of each', () => {
    expect(index.titles().map(({ title }) => title)).toHaveLength(26);
    expect(index.title('26')).toEqual({
      name: 'INTERNAL REVENUE CODE',
      number: '26',
      positiveLaw: false,
    });
    expect(index.title('99')).toBeUndefined();
  });

  it('give one array of section numbers for each title', () => {
    expect(index.sectionRecords('26')).toHaveLength(7);
    expect(index.sectionRecords('26')).toBe(index.sectionRecords('26'));
    expect(index.sectionRecords('nowhere')).toEqual([]);
  });
});

describe('subdivisions', () => {
  it('are read at the left margin, with their own parts further in', () => {
    const unit = idOf('/us/usc/t26/s1252');
    expect(index.subdivisionText(unit, entryOf(unit, 'a/1/B')).split('\n')).toEqual([
      '(B) the excess of\u{2014}',
      expect.stringMatching(/^ {2}\(i\) the amount realized /),
      '  (ii) the adjusted basis of such land,',
      expect.stringMatching(/^shall be treated as ordinary income\. /),
    ]);
  });

  it('are listed one level at a time, with keys that select one each', () => {
    const unit = idOf('/us/usc/t8/s1182');
    expect(
      index.subdivisions(unit).map(({ heading, key, label }) => [key, label, heading]),
    ).toEqual([
      ['/us/usc/t8/s1182/t~1', '(t)', 'Nonimmigrant professionals; labor attestations'],
      ['/us/usc/t8/s1182/t~2', '(t)', 'Foreign residence requirement'],
    ]);
    const second = index.subdivisions(unit, entryOf(unit, 't', 2));
    expect(second.map(({ key }) => key)).toEqual([
      '/us/usc/t8/s1182/t/1~2',
      '/us/usc/t8/s1182/t/2~2',
    ]);
    for (const { characters, index: at } of second) {
      expect(index.subdivisionText(unit, at)).toHaveLength(characters);
    }
    expect(index.subdivisions(idOf('/us/usc/t42/s1983'))).toEqual([]);
  });

  it('stand in the words of each level around them, their neighbors left out', () => {
    const unit = idOf('/us/usc/t26/s1252');
    const levels = index.context(unit, entryOf(unit, 'a/1/B/ii'));
    // The section and subsection (a) only hold their parts, and (a) has a heading.
    expect(levels.map(({ label }) => label)).toEqual(['(a)', '(a)(1)', '(a)(1)(B)']);
    expect(levels[0]?.text).toBe('(a) General rule\n\u{2026}');
    expect(levels[1]?.text).toMatch(
      /^\(1\) Ordinary income\n {2}Except as otherwise .*the lower of\u{2014}\n\u{2026}$/u,
    );
    expect(levels[2]?.text).toBe(
      '(B) the excess of\u{2014}\n\u{2026}\nshall be treated as ordinary income. Such gain shall be recognized notwithstanding any other provision of this subtitle.',
    );
  });

  it('have the opening and flush words of the section as their context', () => {
    const unit = idOf('/us/usc/t10/s883');
    expect(index.context(unit, entryOf(unit, '2'))).toEqual([
      {
        label: '\u{a7} 883',
        text: 'Any person subject to this chapter who, with the intent to avoid work, duty, or service\u{2014}\n\u{2026}\nshall be punished as a court-martial may direct.',
      },
    ]);
  });
});

describe('credits, footnotes, and notes', () => {
  it('print each law and link what the official site answers', () => {
    const { entries = [] } = index.sourceCredit(idOf('/us/usc/t26/s1252')) ?? {};
    expect(entries[1]).toEqual({
      law: 'Pub. L. 94\u{2013}455',
      provision: 'title XIX, \u{a7}\u{a7} 1901(b)(3)(K), 1906(b)(13)(A)',
      date: '1976-10-04',
      statutesAtLarge: [
        { citation: '90 Stat. 1793', url: 'https://www.govinfo.gov/link/statute/90/1793' },
        { citation: '90 Stat. 1834', url: 'https://www.govinfo.gov/link/statute/90/1834' },
      ],
    });
    expect(entries.at(-1)?.url).toBe(
      'https://www.govinfo.gov/link/plaw/115/public/141?link-type=html',
    );
    expect(index.sourceCredit(idOf('/us/usc/t50/s858'))?.entries[0]).toEqual({
      law: 'Aug. 1, 1956, ch. 849',
      provision: '\u{a7} 10',
      date: '1956-08-01',
      statutesAtLarge: [],
    });
    expect(index.sourceCredit(idOf('/us/usc/t42/s1...1j'))).toBeUndefined();
  });

  it('list a footnote with its section, and notes with their length and text', () => {
    expect(index.footnotes(idOf('/us/usc/t28/s1932~2'))).toEqual([
      { marker: '1', text: 'Another section 1932 is set out preceding this section.' },
    ]);
    const notes = index.notes(idOf('/us/usc/t50/s858'));
    expect(notes.map(({ group, number, topic }) => [number, topic, group])).toEqual([
      [1, 'referencesInText', 'editorialNotes'],
      [2, 'codification', 'editorialNotes'],
      [3, 'effectiveDate', 'statutoryNotes'],
    ]);
    const text = index.noteContent(notes[1]?.id ?? 0)?.text;
    expect(text).toBe(
      'Section was not enacted as part of the Internal Security Act of 1950 which comprises subchapters I to III of this chapter.',
    );
    expect(notes[1]?.characters).toBe(text?.length);
    expect(index.noteContent(0)).toBeUndefined();
  });

  it('count the revision notes that name a former section', async () => {
    const note = (topic: string) =>
      `<notes><note topic="${topic}"><p>Based on 37:310 and 37:3101.</p></note></notes>`;
    const { index: notes } = await buildFrom(
      directory,
      packTitles([
        {
          content:
            section('10', '1', 'One.', { rest: note('historicalAndRevision') }) +
            section('10', '2', 'Two.', { rest: note('amendments') }),
        },
      ]),
    );
    expect(notes.revisionNoteCount('37', '310')).toBe(1);
    expect(notes.revisionNoteCount('37', '31')).toBe(0);
    notes.close();
  });
});

describe('where a placeholder points', () => {
  it.each([
    [
      '/us/usc/t50/s403\u{2013}1',
      [{ citation: '50 U.S.C. \u{a7} 3024', from: 'codification_note', key: '/us/usc/t50/s3024' }],
    ],
    [
      // Both paragraphs of the note link the section.
      '/us/usc/t2/s3 /us/usc/t2/s4',
      [{ citation: '2 U.S.C. \u{a7} 2a', from: 'codification_note', key: '/us/usc/t2/s2a' }],
    ],
    ['/us/usc/t10/s114a', [{ citation: '10 U.S.C. \u{a7} 221', from: 'heading' }]],
    ['/us/usc/t10/s929a', [{ citation: '10 U.S.C. \u{a7} 929(b)', from: 'codification_note' }]],
    [
      '/us/usc/t42/s1...1j',
      [
        { citation: '42 U.S.C. \u{a7} 202', from: 'codification_note' },
        { citation: '42 U.S.C. \u{a7} 203', from: 'codification_note' },
      ],
    ],
    // A live section with a linked codification note.
    ['/us/usc/t8/s1551', []],
  ])('is read from its notes or heading: %s', (key, targets) => {
    expect(index.pointsTo(idOf(key))).toEqual(targets);
  });
});

describe('search', () => {
  let found: UsCodeIndex;
  const SAME = Array.from({ length: 57 }, (_, at) => String(100 + at));

  beforeAll(async () => {
    const note = (topic: string, words: string) =>
      `<notes><note topic="${topic}"><heading>Note</heading><p>${words}</p></note></notes>`;
    const chapter = (number: string, content: string) =>
      `<chapter identifier="/us/usc/t10/ch${number}"><num value="${number}">CHAPTER ${number}\u{2014}</num><heading>CHAPTER</heading>${content}</chapter>`;
    ({ index: found } = await buildFrom(
      directory,
      packTitles([
        {
          content:
            chapter(
              '1',
              section('10', '1', 'The harbor is deep. The harbor is wide.', {
                heading: 'Ships',
                rest: note('amendments', 'A lighthouse was added.'),
              }) +
                section('10', '2', 'Ships may enter it.', { heading: 'Harbor' }) +
                section('10', '3', 'Clean water and clean air.', {
                  rest: note('effectiveDate', 'The lighthouse opens in June.'),
                }) +
                section(
                  '10',
                  '4',
                  `${'Filler words go here. '.repeat(40)}Clean air | \u{201c}and\u{201d} [quiet] water <b>matter</b>.\n${'More filler follows. '.repeat(40)}`,
                ),
            ) + chapter('2', SAME.map((number) => section('10', number, 'An anchor.')).join('')),
        },
        { number: '11', content: section('11', '1', 'An anchor and a harbor.') },
      ]),
    ));
  });
  afterAll(() => found.close());

  const request = (query: string, more: Omit<SearchRequest, 'match'> = {}): SearchRequest => ({
    match: translateQuery(query, found).match,
    ...more,
  });
  const keys = (
    query: string,
    more?: Omit<SearchRequest, 'match'>,
    corpus: SearchCorpus = 'text',
  ) =>
    found
      .search(corpus, request(query, more), ALL)
      .map(({ unit }) => unit.key.replace('/us/usc/t', ''));

  it('puts a word in the heading above the same word in the text', () => {
    expect(keys('harbor')[0]).toBe('10/s2');
    expect(keys('ships')[0]).toBe('10/s1');
  });

  it('finds a phrase only where the words stand together, and leaves out what is excluded', () => {
    expect(keys('clean water').toSorted()).toEqual(['10/s3', '10/s4']);
    expect(keys('"clean water"')).toEqual(['10/s3']);
    expect(keys('clean -"clean water"')).toEqual(['10/s4']);
  });

  it('stays within the units given, for text and for notes', () => {
    const [first, second, other] = ['10/ch1', '10/ch2', '11'].map((key) =>
      scopeOf(`/us/usc/t${key}`, found),
    ) as [UnitScope, UnitScope, UnitScope];
    expect(keys('anchor', { within: [first] })).toEqual([]);
    expect(keys('anchor', { within: [second] })).toHaveLength(57);
    expect(keys('harbor', { within: [first, other] }).toSorted()).toEqual([
      '10/s1',
      '10/s2',
      '11/s1',
    ]);
    expect(keys('lighthouse', { within: [first] }, 'notes')).toHaveLength(2);
    // A chapter without notes holds none, and not all.
    expect(second.notes).toBeUndefined();
    expect(keys('lighthouse', { within: [second] }, 'notes')).toEqual([]);
  });

  it('keeps to note topics, in any case', () => {
    expect(keys('lighthouse', { noteTopics: ['EFFECTIVEDATE'] }, 'notes')).toEqual(['10/s3']);
    expect(found.search('notes', request('lighthouse'), ALL)[0]?.note).toMatchObject({ number: 1 });
  });

  it('takes any number of topics with the statements it has', () => {
    const search = (noteTopics: readonly string[]) => {
      const wanted = request('lighthouse', { noteTopics });
      return [found.searchCount('notes', wanted), found.search('notes', wanted, ALL).length];
    };
    search(['amendments']);
    const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare');
    onTestFinished(() => prepare.mockRestore());
    expect(search(['amendments', 'effectiveDate'])).toEqual([2, 2]);
    expect(search(['codification', 'amendments', 'shortTitle'])).toEqual([1, 1]);
    // More than SQLite takes as parameters of one statement.
    expect(search([...Array(300_000).fill('codification'), 'amendments'])).toEqual([1, 1]);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('pages without gaps or repeats, in document order where scores are equal', () => {
    const pages = Array.from({ length: 9 }, (_, page) =>
      found.search('text', request('"an anchor" -harbor'), { limit: 7, offset: page * 7 }),
    );
    expect(pages.map((page) => page.length)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 1]);
    expect(pages.flat().map(({ unit }) => unit.key)).toEqual(
      SAME.map((number) => `/us/usc/t10/s${number}`),
    );
    expect(found.search('text', request('anchor'), { limit: 7, offset: 58 })).toEqual([]);
  });

  it('counts exactly what it finds', () => {
    const within = [scopeOf('/us/usc/t10/ch2', found)];
    expect(found.searchCount('text', request('anchor'))).toBe(58);
    expect(found.searchCount('text', request('anchor', { within }))).toBe(57);
    expect(found.searchCount('notes', request('lighthouse'))).toBe(2);
    expect(found.searchCount('notes', request('lighthouse', { noteTopics: ['amendments'] }))).toBe(
      1,
    );
    expect(found.searchCount('notes', request('lighthouse', { within }))).toBe(0);
    expect(found.searchCount('text', request('nowhere'))).toBe(0);
  });

  it('quotes the text as it is, with marks around the words found', () => {
    const hit = found
      .search('text', request('quiet'), ALL)
      .find(({ unit }) => unit.key === '/us/usc/t10/s4');
    const snippet = hit?.snippet ?? '';
    expect(snippet).toContain('\u{ab}quiet\u{bb}');
    const quoted = snippet.replace(/[\u{ab}\u{bb}]/gu, '').replace(/^\u{2026}|\u{2026}$/gu, '');
    expect(quoted.length).toBeGreaterThan(60);
    expect(found.text(hit?.unit.id ?? 0)).toContain(quoted);
  });

  it('of names gives the law, and the note or section that has the name', () => {
    const [marriage] = index.search('names', request('"respect for marriage"'), ALL);
    expect(marriage).toMatchObject({
      name: 'Respect for Marriage Act',
      law: 'Pub. L. 117\u{2013}228',
      note: { heading: 'Short Title of 2022 Amendment', number: 2, topic: 'shortTitleOfAmendment' },
      unit: { key: '/us/usc/t1/s1' },
    });
    const [exchange] = index.search('names', request('securities exchange'), ALL);
    expect(exchange).toMatchObject({
      law: 'June 6, 1934, ch. 404',
      unit: { key: '/us/usc/t15/s78a' },
    });
    expect(exchange).not.toHaveProperty('note');
    const within = [scopeOf('/us/usc/t15')];
    expect(index.searchCount('names', request('act', { within }))).toBe(1);
    expect(index.search('names', request('act', { within }), ALL)).toHaveLength(1);
  });
});

describe('references to a section', () => {
  let cited: UsCodeIndex;
  beforeAll(async () => {
    const link = (path: string) => `<ref href="/us/usc/t10/s5${path}">section 5</ref>`;
    ({ index: cited } = await buildFrom(
      directory,
      packTitles([
        {
          content: `${section('10', '1', `See ${link('/c/3')}.`, {
            rest: `<notes><note topic="amendments"><heading>Amendments</heading><p>Like ${link('/c')}.</p></note></notes>`,
          })}${section('10', '2', 'See section 5(c)(30) and section 5.')}${section(
            '10',
            '5',
            `This is ${link('/a')}, and section 5(c).`,
          )}<section status="repealed" identifier="/us/usc/t10/s7"><num value="7">[\u{a7} 7.</num><heading> Repealed]</heading><notes><note topic="codification"><p>See ${link('/c/3/A')}.</p></note></notes></section>`,
        },
        { number: '11', content: section('11', '1', 'See section 5(c)(3) of title 10.') },
      ]),
    ));
  });
  afterAll(() => cited.close());

  const target = (path: string) => ({
    ownUnits: [idOf('/us/usc/t10/s5', cited)],
    path,
    sectionNumber: '5',
    title: '10',
  });
  const rowsOf = (path: string, filter = {}) =>
    cited
      .sectionReferences(target(path), filter, ALL)
      .map(({ basis, cites, foundIn, unit }) => [unit.citation, foundIn, basis, cites]);

  it('come in document order, without the citations a section makes of itself', () => {
    expect(rowsOf('')).toEqual([
      ['10 U.S.C. \u{a7} 1', 'text', 'link', '10 U.S.C. \u{a7} 5(c)(3)'],
      ['10 U.S.C. \u{a7} 1', 'note', 'link', '10 U.S.C. \u{a7} 5(c)'],
      ['10 U.S.C. \u{a7} 2', 'text', 'wording', '10 U.S.C. \u{a7} 5(c)(30)'],
      ['10 U.S.C. \u{a7} 2', 'text', 'wording', '10 U.S.C. \u{a7} 5'],
      ['10 U.S.C. \u{a7} 7', 'note', 'link', '10 U.S.C. \u{a7} 5(c)(3)(A)'],
      ['11 U.S.C. \u{a7} 1', 'text', 'wording', '10 U.S.C. \u{a7} 5(c)(3)'],
    ]);
    expect(cited.sectionReferenceCounts(target(''), {})).toEqual({
      total: 6,
      citingUnits: 4,
      selfReferences: 2,
    });
    expect(cited.referenceCount('10', '5')).toBe(8);
  });

  it('to a subdivision take in what is below it, and not a label that only starts alike', () => {
    expect(rowsOf('c/3').map(([, , , cites]) => cites)).toEqual([
      '10 U.S.C. \u{a7} 5(c)(3)',
      '10 U.S.C. \u{a7} 5(c)(3)(A)',
      '10 U.S.C. \u{a7} 5(c)(3)',
    ]);
    expect(cited.wholeSectionReferenceCount(target('c/3'), {})).toBe(1);
  });

  it.each([
    ['text only', { foundIn: 'text' as const }, 4],
    ['notes only', { foundIn: 'note' as const }, 2],
    ['headings, which name no sections', { foundIn: 'heading' as const }, 0],
    ['live provisions only', { currentOnly: true }, 5],
  ])('are limited to %s', (_, filter, total) => {
    expect(rowsOf('', filter)).toHaveLength(total);
    expect(cited.sectionReferenceCounts(target(''), filter).total).toBe(total);
  });

  it('are limited to a part of the Code, and paged without gaps', () => {
    expect(rowsOf('', { within: [scopeOf('/us/usc/t11', cited)] })).toHaveLength(1);
    const pages = [0, 2, 4, 6].map((offset) =>
      cited.sectionReferences(target(''), {}, { limit: 2, offset }),
    );
    expect(pages.map((page) => page.length)).toEqual([2, 2, 2, 0]);
    expect(pages.flat()).toEqual(cited.sectionReferences(target(''), {}, ALL));
  });

  it('name the citing subdivision and quote the words around the citation', () => {
    const [first] = index
      .sectionReferences({ ownUnits: [], path: '', sectionNumber: '1245', title: '26' }, {}, ALL)
      .filter(({ unit }) => unit.key === '/us/usc/t26/s1252');
    expect(first).toMatchObject({ basis: 'wording', subdivision: '(b)' });
    expect(first?.snippet).toContain('rules similar to the rules of section 1245 shall be applied');
    expect(index.text(idOf('/us/usc/t26/s1252'))).toContain(first?.snippet);
  });
});

describe('references to a law', () => {
  const placesOf = (law: string, sectionNumber?: string, filter = {}) =>
    index
      .lawReferences({ law, ...(sectionNumber && { section: sectionNumber }) }, filter, ALL)
      .map(({ cites, foundIn, unit }) => [unit.key.replace('/us/usc/t', ''), foundIn, cites]);

  it('have one row for each place, in the order printed', () => {
    expect(placesOf('117-228')).toEqual([
      ['1/s1', 'note', '\u{a7} 1'],
      ['1/s7', 'source_credit', '\u{a7} 5'],
      ['1/s7', 'note', undefined],
      ['1/s7', 'note', '\u{a7} 8'],
      ['1/s7', 'note', '\u{a7} 6'],
    ]);
    expect(index.lawReferenceCounts({ law: '117-228' }, {})).toEqual({
      total: 5,
      citingUnits: 2,
      selfReferences: 0,
    });
  });

  it('match a section wherever the provision names it, as a whole number', () => {
    expect(placesOf('93-112', '504')).toEqual([
      ['29/s794', 'source_credit', 'title V, \u{a7} 504'],
    ]);
    expect(placesOf('93-112', '50')).toEqual([]);
    expect(placesOf('1934-06-06/404', '1')).toEqual([
      ['15/s78a', 'source_credit', 'title I, \u{a7} 1'],
    ]);
    expect(placesOf('1934-06-06/404', '10')).toEqual([
      ['15/s78j', 'source_credit', expect.any(String)],
    ]);
    // Printed after the link, which holds only `title XIX`.
    expect(placesOf('94-455', '1906', { foundIn: 'source_credit' }).map(([unit]) => unit)).toEqual([
      '26/s1245',
      '26/s1252',
    ]);
  });

  it('find a law that only a heading names, and leave placeholders out when asked', () => {
    const law = { law: '113-287' };
    const [row] = index.lawReferences(law, {}, ALL);
    expect(row).toMatchObject({ foundIn: 'heading', cites: '\u{a7} 7' });
    expect(row?.snippet).toBe(
      'Repealed. Pub. L. 113\u{2013}287, \u{a7} 7, Dec. 19, 2014, 128 Stat. 3272',
    );
    expect(index.lawReferenceCounts(law, { currentOnly: true }).total).toBe(0);
  });
});

describe('every query', () => {
  it('uses an index, and reads no table from end to end', () => {
    // Without the statistics of so small a file, the planner decides as it does for a large one.
    const path = join(directory, 'plans.db');
    copyFileSync(code.path, path);
    const db = new DatabaseSync(path);
    db.exec('DELETE FROM sqlite_stat1; ANALYZE sqlite_schema;');

    const statements = new Set<string>();
    const original = DatabaseSync.prototype.prepare;
    const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (
      this: DatabaseSync,
      sql: string,
    ) {
      statements.add(sql);
      return Reflect.apply(original, this, [sql]);
    });
    const watched = UsCodeIndex.open(path);
    try {
      const unit = idOf('/us/usc/t26/s1252', watched);
      const within = [scopeOf('/us/usc/t26', watched)];
      const target = { ownUnits: [unit], path: 'a', sectionNumber: '175', title: '26' };
      watched.unitsByIdentifier('/us/usc/t26/s1252');
      watched.unitByUrlPath('/us/usc/t26/s1252/');
      watched.children(unit);
      watched.childPage(unit, ALL);
      watched.childCount(unit);
      watched.sectionRecords('26');
      watched.subdivisions(unit);
      watched.sourceCredit(unit);
      watched.footnotes(unit);
      watched.noteContent(watched.notes(unit)[0]?.id ?? 0);
      watched.pointsTo(idOf('/us/usc/t50/s403\u{2013}1', watched));
      watched.revisionNoteCount('37', '310');
      watched.referenceCount('26', '175');
      for (const filter of [{}, { currentOnly: true, foundIn: 'text' as const, within }]) {
        watched.sectionReferences(target, filter, ALL);
        watched.sectionReferenceCounts(target, filter);
        watched.wholeSectionReferenceCount(target, filter);
        watched.lawReferences({ law: '94-455', section: '1901' }, filter, ALL);
        watched.lawReferenceCounts({ law: '94-455' }, filter);
      }
      for (const corpus of ['text', 'notes', 'names'] as const) {
        for (const more of [{}, { noteTopics: ['amendments'], within }]) {
          watched.search(corpus, { match: '"act"', ...more }, ALL);
          watched.searchCount(corpus, { match: '"act"', ...more });
        }
      }
    } finally {
      prepare.mockRestore();
      watched.close();
    }
    expect(statements.size).toBeGreaterThan(30);
    const scans = [...statements].flatMap((sql) =>
      db
        .prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .all(...(Array(sql.split('?').length - 1).fill('1') as string[]))
        .map(({ detail }) => String(detail))
        .filter((detail) => /^SCAN (?!.*VIRTUAL TABLE)/.test(detail))
        // The two tables read once when a file is opened, and the page that a query has just made.
        .filter(
          (detail) => !/^SCAN (?:meta|titles|hits|p|places|\(subquery-\d+\))(?= |$)/.test(detail),
        ),
    );
    db.close();
    expect(scans).toEqual([]);
  });
});
