/**
 * @fileoverview Tests for the queries on a finished index. Every answer comes out of a file the real
 * builder wrote, from cut titles or from a few sections written for one question.
 * @module tests/services/us-code/us-code-index.test
 */

import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { IndexFormatError } from '@/services/us-code/index-fault.js';
import { translateQuery } from '@/services/us-code/search-query.js';
import type {
  ReferenceFilter,
  SearchCorpus,
  SearchRequest,
  UnitScope,
} from '@/services/us-code/types.js';
import { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { changedCopy, damageTable } from '../../helpers/index-damage.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import {
  type BuiltIndex,
  buildFrom,
  packFixtures,
  packTitles,
  RELEASE,
  section,
} from '../../helpers/uslm-index.js';
import { note, writeSection } from '../../helpers/written-sections.js';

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

/** A copy of the index after a change to it. */
const changed = (name: string, sql: string): string =>
  changedCopy(code.path, join(directory, name), sql);

describe('opening', () => {
  it('tells the edition of the Code and when it was built', () => {
    expect(index.release).toEqual(RELEASE);
    expect(new Date(index.builtAt).toISOString()).toBe(index.builtAt);
  });

  it('reports section and linked-reference counts from meta and falls back to the tables when absent', () => {
    const expected = { sections: code.result.sections, linkedRefs: code.result.linkedReferences };
    expect(index.counts()).toEqual(expected);
    const withoutCounts = changed(
      'no-counts.db',
      "DELETE FROM meta WHERE key IN ('sections', 'linked_refs')",
    );
    const opened = UsCodeIndex.open(withoutCounts);
    onTestFinished(() => opened.close());
    expect(opened.counts()).toEqual(expected);
  });

  it.each(['schema_version', 'release_point', 'current_through', 'built_at', 'note_topics'])(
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

  it('fails on a file without the tables of an index, as an empty one is', () => {
    const empty = join(directory, 'empty.db');
    writeFileSync(empty, '');
    expect(() => UsCodeIndex.open(empty)).toThrow(IndexFormatError);
  });
});

describe('a file that turns out to be damaged', () => {
  const refusal = new Error('What the listener returned.');
  const S1983 = "(SELECT id FROM units WHERE key = '/us/usc/t42/s1983')";
  const s1983 = (from: UsCodeIndex) => idOf('/us/usc/t42/s1983', from);
  const target = { ownUnits: [], path: '', sectionNumber: '1738C', title: '28' };

  it.each<[what: string, sql: string, read: (from: UsCodeIndex) => unknown]>([
    [
      'a title whose unit is gone',
      "DELETE FROM units WHERE key = '/us/usc/t42'",
      (from) => from.titles(),
    ],
    [
      'a unit whose chapter is gone',
      "DELETE FROM units WHERE key = '/us/usc/t42/ch21'",
      (from) => from.summary(s1983(from)),
    ],
    [
      'a section number whose unit is gone',
      `DELETE FROM units WHERE id = ${S1983}`,
      (from) => {
        const units = from.sectionRecords('42').map(({ unit }) => unit);
        return units.map((unit) => from.unitById(unit));
      },
    ],
    [
      'a unit of a title that is not in the list',
      `UPDATE units SET title = '4b' WHERE id = ${S1983}`,
      (from) => from.summary(s1983(from)),
    ],
    ...(['text', 'outline', 'footnotes', 'sourceCredit', 'subdivisions'] as const).map(
      (method): [string, string, (from: UsCodeIndex) => unknown] => [
        `a section without its row of texts, by ${method}()`,
        `DELETE FROM texts WHERE id = ${S1983}`,
        (from) => from[method](s1983(from)),
      ],
    ),
    [
      'an outline that is no list',
      `UPDATE texts SET outline = '[["a",' WHERE id = ${S1983}`,
      (from) => from.outline(s1983(from)),
    ],
    [
      'credits that are no list',
      `UPDATE texts SET credits = 'R.S. 1979' WHERE id = ${S1983}`,
      (from) => from.sourceCredit(s1983(from)),
    ],
    [
      'a text that is no text',
      `UPDATE texts SET text = CAST(text AS BLOB) WHERE id = ${S1983}`,
      (from) => from.text(s1983(from)),
    ],
    [
      'a citation in a note that is gone',
      "DELETE FROM notes WHERE id IN (SELECT note FROM refs WHERE title = '28' AND num = '1738c')",
      (from) => from.references.toSection(target, {}, ALL),
    ],
    [
      'a law in a text that is gone',
      "DELETE FROM texts WHERE id IN (SELECT unit FROM laws WHERE law = '94-455')",
      (from) => from.references.toLaw({ law: '94-455' }, {}, ALL),
    ],
  ])('is noticed by %s', (what, sql, read) => {
    const path = changed(`${what.replace(/\W+/g, '-')}.db`, sql);
    const faults: unknown[] = [];
    const damaged = UsCodeIndex.open(path, (...fault) => {
      faults.push(fault);
      return refusal;
    });
    onTestFinished(() => damaged.close());
    expect(() => read(damaged)).toThrow(refusal);
    expect(faults).toEqual([['damaged', expect.any(IndexFormatError)]]);
    // What is sound is not read any more either.
    expect(() => damaged.unitByKey('/us/usc/t1/s1')).toThrow(refusal);
    expect(() => damaged.search.count('text', { match: 'marriage' })).toThrow(refusal);
    expect(() => damaged.references.countByNumber('28', '1738C')).toThrow(refusal);
  });

  it('is noticed by a prefix, which alone reads the list of words', () => {
    const path = changed('words.db', '');
    const damaged = UsCodeIndex.open(path, () => refusal);
    onTestFinished(() => damaged.close());
    damageTable(path, 'words');
    expect(damaged.search.count('text', { match: 'marriage' })).toBeGreaterThan(0);
    expect(() => damaged.search.words.termsForPrefix('regulat')).toThrow(refusal);
  });

  it('is not what a unit without a text means, nor an id that no unit has', () => {
    const chapter = idOf('/us/usc/t42/ch21');
    expect(index.text(chapter)).toBe('');
    expect(index.outline(chapter)).toEqual([]);
    expect(index.sourceCredit(chapter)).toBeUndefined();
    expect(index.summary(0)).toBeUndefined();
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

  it('have the topics that opening the index gives', () => {
    expect(index.noteTopics).toHaveLength(13);
    expect(index.noteTopics.slice(0, 3)).toEqual([
      'miscellaneous',
      'removalDescription',
      'codification',
    ]);
  });

  it('tell of changes that the text does not show, on a unit or on the nearest one around it', async () => {
    const change = (heading: string) =>
      `<notes><note topic="amendments"><p>Plain.</p></note><note topic="prospectiveAmendment"><heading>${heading}</heading><p>Will change.</p></note></notes>`;
    const unit = (kind: string, path: string, notes: string, content: string) =>
      `<${kind} identifier="/us/usc/t10/${path}"><num value="1">1\u{2014}</num><heading>UNIT</heading>${notes}${content}</${kind}>`;
    const sections = `${section('10', '1', 'One.')}${section('10', '2', 'Two.', {
      rest: change('Repeal of Section'),
    })}<section status="repealed" identifier="/us/usc/t10/s3"><num value="3">[\u{a7} 3.</num><heading> Repealed]</heading>${change('Termination of Repeal')}</section>`;
    const { index: changed } = await buildFrom(
      directory,
      packTitles([
        {
          content:
            unit(
              'chapter',
              'ch1',
              change('Termination of Chapter'),
              unit(
                'subchapter',
                'ch1/schI',
                change('Amendment of Analysis'),
                unit('part', 'ch1/schI/ptA', '', sections),
              ),
            ) +
            unit('chapter', 'ch2', change('Amendment of Analysis'), section('10', '4', 'Four.')),
        },
      ]),
    );
    const told = (key: string) => {
      const changes = changed.unshownChanges(idOf(`/us/usc/t10${key}`, changed));
      return changes && [changes.unit.key, ...changes.notes.map(({ heading }) => heading)];
    };
    expect(told('/s2')).toEqual(['/us/usc/t10/s2', 'Repeal of Section']);
    // Past the part, which has no note, and the subchapter, whose note is about its table.
    expect(told('/s1')).toEqual(['/us/usc/t10/ch1', 'Termination of Chapter']);
    expect(told('/ch1/schI/ptA')).toEqual(['/us/usc/t10/ch1', 'Termination of Chapter']);
    expect(told('/ch1/schI')).toEqual(['/us/usc/t10/ch1/schI', 'Amendment of Analysis']);
    expect(told('/s3')).toBeUndefined();
    expect(told('/s4')).toBeUndefined();
    expect(told('')).toBeUndefined();
    expect(changed.unshownChanges(0)).toBeUndefined();
    const { notes = [] } = changed.unshownChanges(idOf('/us/usc/t10/s2', changed)) ?? {};
    expect(notes).toEqual([changed.notes(idOf('/us/usc/t10/s2', changed))[1]]);
    changed.close();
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
    expect(notes.revisionSections('37', '310')).toEqual([
      { citation: '10 U.S.C. § 1', isNote: false },
    ]);
    expect(notes.revisionSections('37', '31')).toEqual([]);
    notes.close();
  });

  it('finds the sections that had a number before, by what their amendment notes say', async () => {
    const note = (words: string, topic = 'amendments') =>
      `<notes><note topic="${topic}"><p>2018—Pub. L. 115–282 ${words}.</p></note></notes>`;
    const { index: notes } = await buildFrom(
      directory,
      packTitles([
        {
          content:
            section('10', '522', 'One.', {
              rest: note('renumbered section 89 of this title as this section'),
            }) +
            section('10', '523', 'Two.', {
              rest: note('renumbered section 89 of this title as section 522'),
            }) +
            section('10', '524', 'Three.', {
              rest: note('renumbered section 89 of this title as this section', 'codification'),
            }) +
            section('10', '525', 'Four.', {
              rest: note('Renumbered section 90a of this title as this section'),
            }),
        },
      ]),
    );
    expect(notes.renumberedSections('10', '89')).toEqual(['10 U.S.C. § 522']);
    expect(notes.renumberedSections('10', '90A')).toEqual(['10 U.S.C. § 525']);
    expect(notes.renumberedSections('10', '8')).toEqual([]);
    expect(notes.renumberedSections('14', '89')).toEqual([]);
    notes.close();
  });
});

describe('where a placeholder points', () => {
  it('puts links first and splits a range only when no section has its whole number', async () => {
    const content = [
      ...['1', '2', '3', '1–2'].map((number) =>
        writeSection({ title: '10', number, words: 'One.' }),
      ),
      writeSection({
        title: '10',
        number: '4',
        status: 'repealed',
        notes: [
          note('codification', 'See sections 1–2 and 1–3 of this title.'),
          note(
            'removalDescription',
            'Under <ref href="/us/usc/t10/s3">section 3 of this title</ref>. See section 123(a) to (c) of Title 54.',
          ),
        ],
      }),
    ].join('');
    const { index: local } = await buildFrom(directory, packTitles([{ content }]));
    onTestFinished(() => local.close());
    expect(local.pointsTo(idOf('/us/usc/t10/s4', local))).toEqual([
      { citation: '10 U.S.C. § 3', key: '/us/usc/t10/s3', from: 'codification_note' },
      { citation: '10 U.S.C. § 1–2', key: '/us/usc/t10/s1–2', from: 'codification_note' },
      { citation: '10 U.S.C. § 1', key: '/us/usc/t10/s1', from: 'codification_note' },
      { citation: '54 U.S.C. § 123(a)', from: 'codification_note' },
      { citation: '54 U.S.C. § 123(c)', from: 'codification_note' },
    ]);
  });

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
        { citation: '42 U.S.C. \u{a7} 206', from: 'codification_note' },
        { citation: '42 U.S.C. \u{a7} 207', from: 'codification_note' },
        { citation: '42 U.S.C. \u{a7} 210', from: 'codification_note' },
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
    match: translateQuery(query, found.search.words).match,
    ...more,
  });
  const keys = (
    query: string,
    more?: Omit<SearchRequest, 'match'>,
    corpus: SearchCorpus = 'text',
  ) =>
    found.search
      .hits(corpus, request(query, more), ALL)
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

  it('keeps to note topics', () => {
    expect(keys('lighthouse', { noteTopics: ['effectiveDate'] }, 'notes')).toEqual(['10/s3']);
    expect(found.search.hits('notes', request('lighthouse'), ALL)[0]?.note).toMatchObject({
      number: 1,
    });
  });

  it('takes any number of topics with the statements it has', () => {
    const search = (noteTopics: readonly string[]) => {
      const wanted = request('lighthouse', { noteTopics });
      return [found.search.count('notes', wanted), found.search.hits('notes', wanted, ALL).length];
    };
    search(['amendments']);
    const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare');
    onTestFinished(() => prepare.mockRestore());
    expect(search(['amendments', 'effectiveDate'])).toEqual([2, 2]);
    expect(search(['codification', 'amendments', 'shortTitle'])).toEqual([1, 1]);
    expect(search([...Array(300_000).fill('codification'), 'amendments'])).toEqual([1, 1]);
    expect(prepare).not.toHaveBeenCalled();
  });

  it('pages without gaps or repeats, in document order where scores are equal', () => {
    const pages = Array.from({ length: 9 }, (_, page) =>
      found.search.hits('text', request('"an anchor" -harbor'), { limit: 7, offset: page * 7 }),
    );
    expect(pages.map((page) => page.length)).toEqual([7, 7, 7, 7, 7, 7, 7, 7, 1]);
    expect(pages.flat().map(({ unit }) => unit.key)).toEqual(
      SAME.map((number) => `/us/usc/t10/s${number}`),
    );
    expect(found.search.hits('text', request('anchor'), { limit: 7, offset: 58 })).toEqual([]);
  });

  it('counts exactly what it finds', () => {
    const within = [scopeOf('/us/usc/t10/ch2', found)];
    expect(found.search.count('text', request('anchor'))).toBe(58);
    expect(found.search.count('text', request('anchor', { within }))).toBe(57);
    expect(found.search.count('notes', request('lighthouse'))).toBe(2);
    expect(found.search.count('notes', request('lighthouse', { noteTopics: ['amendments'] }))).toBe(
      1,
    );
    expect(found.search.count('notes', request('lighthouse', { within }))).toBe(0);
    expect(found.search.count('text', request('nowhere'))).toBe(0);
  });

  it('ranks and marks the same hits by another expression when it is given one', () => {
    const ranking = '("harbor")';
    expect(keys('ships')).toEqual(['10/s1', '10/s2']);
    // Section 1 of title 11 has a harbor, and no ships.
    expect(keys('ships', { ranking })).toEqual(['10/s2', '10/s1']);
    expect(found.search.count('text', request('ships', { ranking }))).toBe(2);
    const [, second] = found.search.hits('text', request('ships', { ranking }), ALL);
    expect(second?.snippet).toBe('The \u{ab}harbor\u{bb} is deep. The \u{ab}harbor\u{bb} is wide.');

    const within = [scopeOf('/us/usc/t10/ch1', found)];
    expect(keys('anchor OR ships', { ranking, within })).toEqual(['10/s2', '10/s1']);
    const opening = { ranking: '("june" OR "lighthouse")' };
    expect(keys('lighthouse', opening, 'notes')).toEqual(['10/s3', '10/s1']);
    expect(keys('lighthouse', { ...opening, noteTopics: ['amendments'], within }, 'notes')).toEqual(
      ['10/s1'],
    );
  });

  it('quotes the text as it is, with marks around the words found', () => {
    const hit = found.search
      .hits('text', request('quiet'), ALL)
      .find(({ unit }) => unit.key === '/us/usc/t10/s4');
    const snippet = hit?.snippet ?? '';
    expect(snippet).toContain('\u{ab}quiet\u{bb}');
    const quoted = snippet.replace(/[\u{ab}\u{bb}]/gu, '').replace(/^\u{2026}|\u{2026}$/gu, '');
    expect(quoted.length).toBeGreaterThan(60);
    expect(found.text(hit?.unit.id ?? 0)).toContain(quoted);
  });

  describe('chooses the words around a hit', () => {
    let weighed: UsCodeIndex;
    const FAR = 'More filler follows. '.repeat(40);

    beforeAll(async () => {
      const note = (words: string) =>
        `<notes><note topic="miscellaneous"><p>${words}</p></note></notes>`;
      // What the other provisions say makes a word common. In their notes it is the other way round.
      const others = Array.from({ length: 12 }, (_, at) =>
        section(
          '12',
          String(100 + at),
          `What is the rule for the caf\u{e9} of ${at}? Who asks and how, by ship.`,
          { rest: note('A sail is what the notes are for.') },
        ),
      );
      ({ index: weighed } = await buildFrom(
        directory,
        packTitles([
          {
            number: '12',
            content: [
              section(
                '12',
                '1',
                `What is the rule for it? ${FAR} It is under penalty of perjury. ${FAR}`,
              ),
              section(
                '12',
                '2',
                `Who may ask is said here. ${FAR} In bankruptcy. ${FAR.repeat(3)}`,
              ),
              section('12', '3', `One petition is made. ${FAR} Petitions and petitioning. ${FAR}`),
              section('12', '4', `Some of the rule. ${FAR} A harbor. ${FAR} The harbor rule.`),
              section('12', '5', `A ship. ${FAR} A sail. ${FAR}`, {
                rest: note(`A sail. ${FAR} A ship. ${FAR}`),
              }),
              section('12', '6', `Caf\u{e9}. ${FAR} An anchor. ${FAR}`),
              ...others,
            ].join(''),
          },
        ]),
      ));
    });
    afterAll(() => weighed.close());

    const snippetOf = (query: string, number: string, corpus: SearchCorpus = 'text') => {
      const { match } = translateQuery(query, weighed.search.words);
      const hit = weighed.search
        .hits(corpus, { match }, ALL)
        .find(({ unit }) => unit.key === `/us/usc/t12/s${number}`);
      return hit?.snippet;
    };

    it('by how rare they are in the Code, not by how many there are', () => {
      expect(snippetOf('What is the penalty for perjury?', '1')).toContain(
        'It «is» under «penalty» of «perjury».',
      );
      // `who` is there once in this provision, and in nearly all others.
      expect(snippetOf('who bankruptcy', '2')).toContain('In «bankruptcy».');
    });

    it('with the forms of a word as one', () => {
      expect(snippetOf('petition', '3')).toMatch(/^One «petition» is made\./);
    });

    it('with a phrase as its rarest word', () => {
      expect(snippetOf('"of the" harbor', '4')).toContain('A «harbor».');
      expect(snippetOf('"the harbor" OR "of the" OR filler', '4')).toContain('«The harbor» rule.');
    });

    it('by the notes for a note, and by the text for a provision', () => {
      expect(snippetOf('ship sail', '5')).toContain('A «sail».');
      expect(snippetOf('ship sail', '5', 'notes')).toContain('A «ship».');
    });

    it('with a word that has an accent', () => {
      expect(snippetOf('cafe anchor', '6')).toContain('An «anchor».');
    });
  });

  it('of names gives the law, and the note or section that has the name', () => {
    const [marriage] = index.search.hits('names', request('"respect for marriage"'), ALL);
    expect(marriage).toMatchObject({
      name: 'Respect for Marriage Act',
      law: 'Pub. L. 117\u{2013}228',
      note: { heading: 'Short Title of 2022 Amendment', number: 2, topic: 'shortTitleOfAmendment' },
      unit: { key: '/us/usc/t1/s1' },
    });
    const [exchange] = index.search.hits('names', request('securities exchange'), ALL);
    expect(exchange).toMatchObject({
      law: 'June 6, 1934, ch. 404',
      unit: { key: '/us/usc/t15/s78a' },
    });
    expect(exchange).not.toHaveProperty('note');
    const within = [scopeOf('/us/usc/t15')];
    expect(index.search.count('names', request('act', { within }))).toBe(1);
    expect(index.search.hits('names', request('act', { within }), ALL)).toHaveLength(1);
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
    cited.references
      .toSection(target(path), filter, ALL)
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
    expect(cited.references.countToSection(target(''), {})).toEqual({
      total: 6,
      citingUnits: 4,
      ranges: 0,
      selfReferences: 2,
    });
    expect(cited.references.countByNumber('10', '5')).toBe(8);
  });

  it('to a subdivision take in what is below it, and not a label that only starts alike', () => {
    expect(rowsOf('c/3').map(([, , , cites]) => cites)).toEqual([
      '10 U.S.C. \u{a7} 5(c)(3)',
      '10 U.S.C. \u{a7} 5(c)(3)(A)',
      '10 U.S.C. \u{a7} 5(c)(3)',
    ]);
    expect(cited.references.countToWholeSection(target('c/3'), {})).toBe(1);
  });

  it.each([
    ['text only', { foundIn: 'text' as const }, 4],
    ['notes only', { foundIn: 'note' as const }, 2],
    ['headings, which name no sections', { foundIn: 'heading' as const }, 0],
    ['live provisions only', { currentOnly: true }, 5],
  ])('are limited to %s', (_, filter, total) => {
    expect(rowsOf('', filter)).toHaveLength(total);
    expect(cited.references.countToSection(target(''), filter).total).toBe(total);
  });

  it('are limited to a part of the Code, and paged without gaps', () => {
    expect(rowsOf('', { within: [scopeOf('/us/usc/t11', cited)] })).toHaveLength(1);
    const pages = [0, 2, 4, 6].map((offset) =>
      cited.references.toSection(target(''), {}, { limit: 2, offset }),
    );
    expect(pages.map((page) => page.length)).toEqual([2, 2, 2, 0]);
    expect(pages.flat()).toEqual(cited.references.toSection(target(''), {}, ALL));
  });

  it('name the citing subdivision and quote the words around the citation', () => {
    const [first] = index.references
      .toSection({ ownUnits: [], path: '', sectionNumber: '1245', title: '26' }, {}, ALL)
      .filter(({ unit }) => unit.key === '/us/usc/t26/s1252');
    expect(first).toMatchObject({ basis: 'wording', subdivision: '(b)' });
    expect(first?.snippet).toContain('rules similar to the rules of section 1245 shall be applied');
    expect(index.text(idOf('/us/usc/t26/s1252'))).toContain(first?.snippet);
  });
});

describe('references to a range', () => {
  let cited: UsCodeIndex;
  beforeAll(async () => {
    const placeholder = `<section status="repealed" identifier="/us/usc/t10/s6"><num value="6">[\u{a7} 6.</num><heading> Repealed]</heading><notes><note topic="codification"><p>See sections 3 to 9 of this title.</p></note></notes></section>`;
    ({ index: cited } = await buildFrom(
      directory,
      packTitles([
        {
          content:
            section('10', '1', 'See section 5, sections 3 to 9, and section 5(b)(1) to (9).') +
            ['3', '4'].map((number) => section('10', number, 'Words.')).join('') +
            section('10', '5', 'As sections 4 to 9 and section 5(b)(1) to (3) say.') +
            placeholder +
            section('10', '9', 'Words.'),
        },
        { number: '11', content: section('11', '1', 'See sections 3 through 9 of title 10.') },
      ]),
    ));
  });
  afterAll(() => cited.close());

  const target = (sectionNumber: string, path = '') => ({
    ownUnits: [cited.unitByKey(`/us/usc/t10/s${sectionNumber}`)?.id].filter(
      (id) => id !== undefined,
    ),
    path,
    sectionNumber,
    title: '10',
  });
  const RANGE = '10 U.S.C. \u{a7}\u{a7} 3 to 9';
  const rowsOf = (to: ReturnType<typeof target>, filter = {}) =>
    cited.references
      .toSection(to, filter, ALL)
      .map(({ basis, cites, unit }) => `${unit.key.replace('/us/usc/t', '')} ${cites} ${basis}`);

  it('stand among the citations of a section inside it, in document order', () => {
    expect(rowsOf(target('5'))).toEqual([
      '10/s1 10 U.S.C. \u{a7} 5 wording',
      `10/s1 ${RANGE} wording`,
      '10/s1 10 U.S.C. \u{a7} 5(b)(1) wording',
      '10/s1 10 U.S.C. \u{a7} 5(b)(9) wording',
      `10/s6 ${RANGE} wording`,
      `11/s1 ${RANGE} wording`,
    ]);
    expect(cited.references.countToSection(target('5'), {})).toEqual({
      total: 6,
      citingUnits: 3,
      ranges: 3,
      selfReferences: 3,
    });
  });

  it('cite an end once, and a number that no unit carries not at all', () => {
    for (const end of ['3', '9']) {
      expect(rowsOf(target(end)).filter((row) => row.startsWith('11/'))).toEqual([
        `11/s1 10 U.S.C. \u{a7} ${end} wording`,
      ]);
    }
    expect(rowsOf(target('7'))).toEqual([]);
    expect(cited.references.countToSection(target('7'), {}).total).toBe(0);
    // A placeholder carries its number.
    expect(rowsOf(target('6'))).toContain(`11/s1 ${RANGE} wording`);
  });

  it('cite the whole section when a subdivision is asked for', () => {
    expect(rowsOf(target('5', 'c'))).toEqual([]);
    expect(cited.references.countToWholeSection(target('5', 'c'), {})).toBe(4);
  });

  it('of subdivisions stand among the citations of one inside it, and of no other', () => {
    expect(rowsOf(target('5', 'b/2'))).toEqual([
      '10/s1 10 U.S.C. \u{a7} 5(b)(1) to (b)(9) wording',
    ]);
    expect(cited.references.countToSection(target('5', 'b/2'), {})).toEqual({
      total: 1,
      citingUnits: 1,
      ranges: 1,
      selfReferences: 1,
    });
    expect(rowsOf(target('5', 'b/9'))).toEqual(['10/s1 10 U.S.C. \u{a7} 5(b)(9) wording']);
    for (const other of ['b/10', 'c/2', 'b/2/A', 'b/B'])
      expect(rowsOf(target('5', other))).toEqual([]);
  });

  it.each<[Omit<ReferenceFilter, 'within'> & { readonly within?: readonly string[] }, number]>([
    [{ foundIn: 'text' as const }, 5],
    [{ foundIn: 'note' as const }, 1],
    [{ foundIn: 'heading' as const }, 0],
    [{ currentOnly: true }, 5],
    [{ within: ['/us/usc/t11'] }, 1],
  ])('are limited like every row: %j', ({ within, ...rest }, total) => {
    const filter = { ...rest, ...(within && { within: within.map((key) => scopeOf(key, cited)) }) };
    expect(rowsOf(target('5'), filter)).toHaveLength(total);
    expect(cited.references.countToSection(target('5'), filter).total).toBe(total);
  });

  it('are paged with the rest, without a gap or a repeat', () => {
    const pages = [0, 2, 4, 6].map((offset) =>
      cited.references.toSection(target('5'), {}, { limit: 2, offset }),
    );
    expect(pages.map((page) => page.length)).toEqual([2, 2, 2, 0]);
    expect(pages.flat()).toEqual(cited.references.toSection(target('5'), {}, ALL));
  });
});

describe('references to a law', () => {
  const placesOf = (law: string, sectionNumber?: string, filter = {}) =>
    index.references
      .toLaw({ law, ...(sectionNumber && { section: sectionNumber }) }, filter, ALL)
      .map(({ cites, foundIn, unit }) => [unit.key.replace('/us/usc/t', ''), foundIn, cites]);

  it('have one row for each place, in the order printed', () => {
    expect(placesOf('117-228')).toEqual([
      ['1/s1', 'note', '\u{a7} 1'],
      ['1/s7', 'source_credit', '\u{a7} 5'],
      ['1/s7', 'note', undefined],
      ['1/s7', 'note', '\u{a7} 8'],
      ['1/s7', 'note', '\u{a7} 6'],
    ]);
    expect(index.references.countToLaw({ law: '117-228' }, {})).toEqual({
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

  it('say that a citation of the Revised Statutes was read from the wording', () => {
    const rows = index.references.toLaw({ law: 'rs', section: '1979' }, {}, ALL);
    expect(
      rows.map(({ basis, cites, foundIn, unit }) => [unit.key, foundIn, cites, basis]),
    ).toEqual([['/us/usc/t42/s1983', 'source_credit', '\u{a7} 1979', 'wording']]);
    expect(rows[0]?.snippet).toMatch(/^\(R\.S\. \u{a7} 1979; Pub\. L\. 96\u{2013}170/u);
    expect(index.references.toLaw({ law: '96-170' }, {}, ALL)[0]?.basis).toBe('link');
  });

  it('list the Revised Statutes in a source credit as it is printed', () => {
    expect(index.sourceCredit(idOf('/us/usc/t25/s1'))?.entries).toEqual([
      { law: 'R.S.', provision: '\u{a7} 462', statutesAtLarge: [] },
    ]);
  });

  it('find a law that only a heading names, and leave placeholders out when asked', () => {
    const law = { law: '113-287' };
    const [row] = index.references.toLaw(law, {}, ALL);
    expect(row).toMatchObject({ foundIn: 'heading', cites: '\u{a7} 7' });
    expect(row?.snippet).toBe(
      'Repealed. Pub. L. 113\u{2013}287, \u{a7} 7, Dec. 19, 2014, 128 Stat. 3272',
    );
    expect(index.references.countToLaw(law, { currentOnly: true }).total).toBe(0);
  });
});

describe('every query', () => {
  it('uses an index, and reads no table from end to end', () => {
    // Without the statistics of so small a file, the planner decides as it does for a large one.
    const path = join(directory, 'plans.db');
    copyFileSync(code.path, path);
    const db = new DatabaseSync(path);
    db.exec('DELETE FROM sqlite_stat1; ANALYZE sqlite_schema;');
    db.close();

    const plans = new Map<string, string[]>();
    const original = DatabaseSync.prototype.prepare;
    const prepare = vi.spyOn(DatabaseSync.prototype, 'prepare').mockImplementation(function (
      this: DatabaseSync,
      sql: string,
    ) {
      // Asked of the same connection, since tables in `temp` are there and nowhere else.
      const plan = Reflect.apply(original, this, [`EXPLAIN QUERY PLAN ${sql}`]);
      const values = Array(sql.split('?').length - 1).fill('1') as string[];
      plans.set(
        sql,
        plan.all(...values).map(({ detail }) => String(detail)),
      );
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
      watched.unshownChanges(unit);
      watched.pointsTo(idOf('/us/usc/t50/s403\u{2013}1', watched));
      watched.revisionSections('37', '310');
      watched.renumberedSections('37', '310');
      watched.references.countByNumber('26', '175');
      for (const filter of [{}, { currentOnly: true, foundIn: 'text' as const, within }]) {
        watched.references.toSection(target, filter, ALL);
        watched.references.countToSection(target, filter);
        watched.references.countToWholeSection(target, filter);
        watched.references.toSection({ ...target, path: '' }, filter, ALL);
        watched.references.countToSection({ ...target, path: '' }, filter);
        watched.references.toLaw({ law: '94-455', section: '1901' }, filter, ALL);
        watched.references.countToLaw({ law: '94-455' }, filter);
      }
      for (const corpus of ['text', 'notes', 'names'] as const) {
        for (const more of [{}, { noteTopics: ['amendments'], within }]) {
          watched.search.hits(corpus, { match: '"act"', ...more }, ALL);
          watched.search.hits(corpus, { match: '"act"', ranking: '"act"', ...more }, ALL);
          watched.search.count(corpus, { match: '"act"', ...more });
        }
      }
      // More words start with each of these than are written out one by one.
      for (const prefix of ['con', 're']) watched.search.words.termsForPrefix(prefix);
    } finally {
      prepare.mockRestore();
      watched.close();
    }
    expect(plans.size).toBeGreaterThan(30);
    expect([...plans.keys()].filter((sql) => / FROM words WHERE stem >= /.test(sql))).toHaveLength(
      1,
    );
    const scans = [...plans.values()].flat().filter(
      (detail) =>
        /^SCAN (?!.*VIRTUAL TABLE)/.test(detail) &&
        // The two tables read once when a file is opened, the rows of a search index, which are
        // counted once, and the page that a query has just made.
        !/^SCAN (?:meta|titles|(?:note|text)_fts_docsize|hits|p|places|\(subquery-\d+\))(?= |$)/.test(
          detail,
        ),
    );
    expect(scans).toEqual([]);
  });
});
