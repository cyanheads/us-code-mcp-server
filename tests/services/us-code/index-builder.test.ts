/**
 * @fileoverview Tests for the index builder. A zip of cut title files goes in, and what a build
 * wrote is read back from the database.
 * @module tests/services/us-code/index-builder.test
 */

import { existsSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { buildIndex, IndexBuildError } from '@/services/us-code/index-builder.js';
import { toIndexProblem } from '@/services/us-code/index-problem.js';
import type { BuildProgress } from '@/services/us-code/types.js';
import { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { UslmError } from '@/services/us-code/uslm/uslm-reader.js';
import { ZipError } from '@/services/us-code/zip-reader.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { titleFile } from '../../helpers/uslm.js';
import {
  type BuiltIndex,
  buildFrom,
  buildPaths,
  packFixtures,
  packTitles,
  placeholder,
  RELEASE,
  section,
} from '../../helpers/uslm-index.js';
import { note, writeSection } from '../../helpers/written-sections.js';
import { type EndRecord, type PackedFile, STORED, zip } from '../../helpers/zip.js';

const directory = temporaryDirectory();

/** Rows of a query on a finished index, as lists of values. */
function rowsOf(path: string, sql: string, ...values: (number | string)[]): unknown[][] {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db
      .prepare(sql)
      .all(...values)
      .map((row) => Object.values(row));
  } finally {
    db.close();
  }
}

describe('an index of the cut titles', () => {
  let code: BuiltIndex;
  const rows = (sql: string, ...values: (number | string)[]) => rowsOf(code.path, sql, ...values);
  const column = (sql: string, ...values: (number | string)[]) =>
    rows(sql, ...values).map(([value]) => value);

  beforeAll(async () => {
    code = await buildFrom(directory, packFixtures());
  });
  afterAll(() => code.index.close());

  it('holds the titles in the order of the Code, each appendix after its title', () => {
    expect(code.result.files).toEqual([
      'usc01.xml',
      'usc02.xml',
      'usc03.xml',
      'usc05.xml',
      'usc05A.xml',
      'usc07.xml',
      'usc08.xml',
      'usc10.xml',
      'usc11A.xml',
      'usc15.xml',
      'usc16.xml',
      'usc18.xml',
      'usc18A.xml',
      'usc21.xml',
      'usc25.xml',
      'usc26.xml',
      'usc28.xml',
      'usc28A.xml',
      'usc29.xml',
      'usc37.xml',
      'usc42.xml',
      'usc47.xml',
      'usc48.xml',
      'usc50.xml',
      'usc50A.xml',
      'usc54.xml',
    ]);
    expect(column('SELECT number FROM titles ORDER BY unit').join(' ')).toBe(
      '1 2 3 5 5a 7 8 10 11a 15 16 18 18a 21 25 26 28 28a 29 37 42 47 48 50 50a 54',
    );
  });

  it('says which titles are positive law', () => {
    expect(column('SELECT number FROM titles WHERE positive_law = 1 ORDER BY unit')).toEqual([
      '1',
      '3',
      '5',
      '10',
      '18',
      '28',
      '37',
      '54',
    ]);
  });

  it('counts what it wrote', () => {
    const [[units, sections, notes, names, links, wording] = []] = rows(`SELECT
      (SELECT count(*) FROM units), (SELECT count(*) FROM units WHERE kind = 'section'),
      (SELECT count(*) FROM notes), (SELECT count(*) FROM names),
      (SELECT count(*) FROM refs WHERE basis = 0), (SELECT count(*) FROM refs WHERE basis = 1)`);
    expect(code.result).toMatchObject({
      units,
      sections,
      notes,
      names,
      linkedReferences: links,
      wordingReferences: wording,
    });
    expect(sections).toBe(49);
  });

  it('numbers the units in document order, each before the units inside it', () => {
    const units = rows('SELECT id, parent, last FROM units ORDER BY id') as [
      number,
      number | null,
      number,
    ][];
    const last = new Map(units.map(([id, , end]) => [id, end]));
    units.forEach(([id, parent, end], index) => {
      expect(id).toBe(index + 1);
      expect(end).toBeGreaterThanOrEqual(id);
      if (parent === null) return;
      expect(parent).toBeLessThan(id);
      expect(last.get(parent)).toBeGreaterThanOrEqual(end);
    });
  });

  it('gives every unit a key of its own', () => {
    const keys = column('SELECT key FROM units');
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each([
    ['a section', '\u{a7} 1983', '/us/usc/t42/s1983'],
    ['a number with a dash', '\u{a7} 1395w\u{2013}4', '/us/usc/t42/s1395w\u{2013}4'],
    ['a list', '\u{a7}\u{a7} 3, 4', '/us/usc/t2/s3 /us/usc/t2/s4'],
    ['a range', '\u{a7}\u{a7} 1 to 1j', '/us/usc/t42/s1...1j'],
    ['a rule', 'Rule 702', '/us/usc/t28a/courtRules/Evid/rule702'],
  ])('keys %s by its identifier', (_, label, key) => {
    expect(column('SELECT key FROM units WHERE label = ?', label)).toEqual([key]);
  });

  it('sets units with one identifier apart by a number', () => {
    expect(
      rows("SELECT key, heading FROM units WHERE key LIKE '%~_' AND identifier IS NOT NULL"),
    ).toEqual([
      ['/us/usc/t26/stD/ch38~1', 'REPEALED'],
      ['/us/usc/t26/stD/ch38~2', 'ENVIRONMENTAL TAXES'],
      ['/us/usc/t28/s1932~1', 'Judicial Panel on Multidistrict Litigation'],
      ['/us/usc/t28/s1932~2', 'Revocation of earned release credit'],
      ['/us/usc/t28a/courtRules/Civil/rule1~1', 'Scope and Purpose'],
      [
        '/us/usc/t28a/courtRules/Civil/rule1~2',
        'Review of Social Security Decisions Under 42 U.S.C. \u{a7} 405(g)',
      ],
    ]);
  });

  it('keys a unit without an identifier by its place in its parent', () => {
    expect(rows('SELECT key, kind FROM units WHERE identifier IS NULL ORDER BY id')).toEqual([
      ['/us/usc/t5a/~1', 'compiledAct'],
      ['/us/usc/t5a/~1/~1', 'section'],
      ['/us/usc/t5a/~1/~2', 'section'],
      ['/us/usc/t11a/~1', 'courtRules'],
      ['/us/usc/t18a/~1', 'level'],
      ['/us/usc/t18a/~1/~1', 'section'],
      ['/us/usc/t28a/courtRules/App/~2', 'level'],
      ['/us/usc/t28a/courtRules/Civil/~2', 'level'],
      ['/us/usc/t28a/courtRules/Civil/~3', 'level'],
      ['/us/usc/t50a', 'appendix'],
    ]);
  });

  it.each([
    ['/us/usc/t42/s1983', '/us/usc/t42/s1983/'],
    ['/us/usc/t42/s1395w\u{2013}4', '/us/usc/t42/s1395w-4/'],
    ['/us/usc/t42/s1...1j', '/us/usc/t42/s1/'],
    ['/us/usc/t2/s3 /us/usc/t2/s4', '/us/usc/t2/s3/'],
    ['/us/usc/t10/s2891', '/us/usc/t10/s2891/'],
    ['/us/usc/t10/s2891 /us/usc/t10/s2892', '/us/usc/t10/s2891-1/'],
    ['/us/usc/t28/s1932~1', '/us/usc/t28/s1932/'],
    ['/us/usc/t28/s1932~2', '/us/usc/t28/s1932-1/'],
    ['/us/usc/t18a/pl/96/456/s4', '/us/usc/t18a/pl/96/456/s4/'],
    ['/us/usc/t18a/courtRules/Crim/rule2', '/us/usc/t18a/courtRules/Crim/tI/rule2/'],
    ['/us/usc/t28a/courtRules/App/rule5.1', '/us/usc/t28a/courtRules/App/tII/rule5.1/'],
    ['/us/usc/t28a/courtRules/Civil/rule1~1', '/us/usc/t28a/courtRules/Civil/tI/rule1/'],
    [
      '/us/usc/t28a/courtRules/Civil/rule1~2',
      '/us/usc/t28a/courtRules/Civil/socialSecurity/rule1/',
    ],
    ['/us/usc/t28a/courtRules/Civil/ruleA', '/us/usc/t28a/courtRules/Civil/admiralty/ruleA/'],
    ['/us/usc/t28a/courtRules/Evid/rule702', '/us/usc/t28a/courtRules/Evid/aVII/rule702/'],
    ['/us/usc/rule1001', '/us/usc/t11a/courtRules/Bankr/rule1001/'],
    ['/us/usc/ptVII/rule7012', '/us/usc/t11a/courtRules/Bankr/ptVII/rule7012/'],
    ['/us/usc/t5a/reorgPlan/1949/1', '/us/usc/t5a/reorgPlans/1949/1/'],
    ['/us/usc/t42', '/us/usc/t42/'],
    ['/us/usc/t28a', '/us/usc/t28a/'],
    ['/us/usc/t50a', '/us/usc/t50a/'],
    ['/us/usc/t42/ch21', null],
    ['/us/usc/t28a/courtRules/App/6', null],
    ['/us/usc/t5a/~1/~1', null],
  ])('links %s to its page', (key, path) => {
    expect(column('SELECT url_path FROM units WHERE key = ?', key)).toEqual([path]);
  });

  it('gives no two units one page', () => {
    const paths = column('SELECT url_path FROM units WHERE url_path IS NOT NULL');
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('writes citations that lead back to their units', () => {
    const cited = rows('SELECT id, citation FROM units WHERE citation IS NOT NULL') as [
      number,
      string,
    ][];
    expect(cited.length).toBeGreaterThan(80);
    for (const [id, citation] of cited) {
      const { results } = resolveCitations([citation], code.index, 25);
      const found = results.flatMap(({ units }) => units.map(({ unit }) => unit.id));
      expect([citation, found]).toEqual([citation, expect.arrayContaining([id])]);
    }
  });

  it.each([': ', ' - ', '. ', ' '])('are read with their headings behind %j', (joint) => {
    const cited = rows('SELECT id, citation, heading FROM units WHERE citation IS NOT NULL') as [
      number,
      string,
      string,
    ][];
    for (const [id, citation, heading] of cited) {
      const text = `${citation.replace(/\.$/, '')}${joint}${heading}`;
      const { results } = resolveCitations([text], code.index, 25);
      const found = results.flatMap(({ outcome, units }) =>
        units.map(({ unit }) => [outcome, unit.id]),
      );
      expect([text, found]).toEqual([text, [['found', id]]]);
    }
  });

  it('counts the sections, rules, and plans inside a unit, placeholders with them', () => {
    const counts = new Map(rows('SELECT key, section_count FROM units') as [string, number][]);
    expect(counts.get('/us/usc/t26')).toBe(6);
    expect(counts.get('/us/usc/t26/stD')).toBe(4);
    expect(counts.get('/us/usc/t26/stD/ch38~1')).toBe(3);
    expect(counts.get('/us/usc/t28a')).toBe(5);
    expect(counts.get('/us/usc/t5a')).toBe(4);
    expect(counts.get('/us/usc/t50a')).toBe(0);
    expect(counts.get('/us/usc/t42/s1983')).toBe(0);
  });

  it('keeps the notes of a subtree together', () => {
    const units = rows(
      'SELECT id, last, first_note, last_note, note_count FROM units ORDER BY id',
    ) as [number, number, number | null, number | null, number][];
    for (const [id, last, first, final, own] of units) {
      const held = column('SELECT id FROM notes WHERE unit BETWEEN ? AND ? ORDER BY id', id, last);
      expect(held).toEqual(
        first === null || final === null
          ? []
          : Array.from({ length: final - first + 1 }, (_, index) => first + index),
      );
      expect(column('SELECT count(*) FROM notes WHERE unit = ?', id)).toEqual([own]);
    }
  });

  it('numbers the notes under each unit from one', () => {
    for (const [unit] of rows('SELECT DISTINCT unit FROM notes')) {
      const numbers = column('SELECT number FROM notes WHERE unit = ? ORDER BY id', Number(unit));
      expect(numbers).toEqual(numbers.map((_, index) => index + 1));
    }
  });

  it('lists the topics of the notes, the most frequent first and equal ones by name', () => {
    const [[topics] = []] = rows("SELECT value FROM meta WHERE key = 'note_topics'");
    expect(JSON.parse(String(topics))).toEqual([
      'miscellaneous',
      'removalDescription',
      'codification',
      'effectiveDate',
      'shortTitleOfAmendment',
      'referencesInText',
      'amendments',
      'effectiveDateOfAmendment',
      'priorProvisions',
      'enacting',
      'executiveOrder',
      'historicalAndRevision',
      'separability',
    ]);
  });

  it('lists no topic when the notes have none', async () => {
    const { index, path } = await buildFrom(
      directory,
      packTitles([
        {
          content: section('10', '1', 'One.', {
            rest: '<notes><note><p>Plain.</p></note></notes>',
          }),
        },
      ]),
    );
    expect(rowsOf(path, 'SELECT count(*), count(topic) FROM notes')).toEqual([[1, 0]]);
    expect(rowsOf(path, "SELECT value FROM meta WHERE key = 'note_topics'")).toEqual([['[]']]);
    expect(index.noteTopics).toEqual([]);
    index.close();
  });

  it('writes a row of text for each section, rule, and plan, and for units with words of their own', () => {
    expect(
      column(`SELECT u.key FROM units u JOIN texts t ON t.id = u.id
        WHERE u.kind NOT IN ('section', 'courtRule', 'reorganizationPlan') ORDER BY u.id`),
    ).toEqual([
      // A footnote on its heading.
      '/us/usc/t26/stD/ch38~1',
      '/us/usc/t28a/courtRules/App/Form /us/usc/t28a/courtRules/App/1',
      '/us/usc/t28a/courtRules/App/6',
      '/us/usc/t28a/courtRules/Civil/~2',
      '/us/usc/t28a/courtRules/Civil/~3',
    ]);
    expect(
      column(`SELECT count(*) FROM units WHERE kind IN ('section', 'courtRule', 'reorganizationPlan')
        AND id NOT IN (SELECT id FROM texts)`),
    ).toEqual([0]);
  });

  it('reads the ends of a range that names its second section without a path', () => {
    expect(
      rows(
        `SELECT u.key, n.tier, n.lo < n.hi FROM section_numbers n JOIN units u ON u.id = n.unit
         WHERE u.status IS NOT NULL AND n.title = '26' ORDER BY n.lo`,
      ),
    ).toEqual([
      ['/us/usc/t26/s4521', 1, 0],
      ['/us/usc/t26/s4531 /us/usc/t26/s4532', 1, 0],
      ['/us/usc/t26/s4531 /us/usc/t26/s4532', 1, 0],
      ['/us/usc/t26/s4551...4553', 2, 1],
    ]);
  });

  it('numbers no sections of appendix acts', () => {
    expect(column("SELECT count(*) FROM section_numbers WHERE title LIKE '%a'")).toEqual([0]);
  });

  it('is the same whatever the order of the files in the zip', async () => {
    const reversed = await buildFrom(directory, packFixtures().reverse());
    reversed.index.close();
    expect(reversed.result).toEqual(code.result);
    for (const table of [
      'units',
      'texts',
      'notes',
      'refs',
      'ref_ranges',
      'laws',
      'names',
      'section_numbers',
    ]) {
      const sql = `SELECT * FROM ${table} ORDER BY rowid`;
      expect(rowsOf(reversed.path, sql)).toEqual(rows(sql));
    }
  });
});

describe('the laws of a unit', () => {
  let code: BuiltIndex;
  beforeAll(async () => {
    code = await buildFrom(
      directory,
      packFixtures([
        'usc01-title-notes.xml',
        'usc16-law-in-heading.xml',
        'usc26-bare-citations.xml',
        'usc50-transfer.xml',
      ]),
    );
  });
  afterAll(() => code.index.close());

  const lawsOf = (key: string, place: number) =>
    rowsOf(
      code.path,
      `SELECT l.law, l.provision, l.sections FROM laws l JOIN units u ON u.id = l.unit
       WHERE u.key = ? AND l.place = ? ORDER BY l.rowid`,
      key,
      place,
    );

  it('in its source credit have every section printed', () => {
    expect(lawsOf('/us/usc/t26/s1252', 1).slice(0, 3)).toEqual([
      ['91-172', 'title II, \u{a7} 214(a)', ',214,'],
      ['94-455', 'title XIX, \u{a7}\u{a7} 1901(b)(3)(K), 1906(b)(13)(A)', ',1901,1906,'],
      ['98-369', 'div. A, title IV, \u{a7} 492(b)(5)', ',492,'],
    ]);
  });

  it('in the heading of a placeholder are kept, and in no other heading', () => {
    expect(lawsOf('/us/usc/t16/s470f', 3)).toEqual([['113-287', '\u{a7} 7', ',7,']]);
    expect(
      rowsOf(
        code.path,
        'SELECT count(*) FROM laws l JOIN units u ON u.id = l.unit WHERE l.place = 3 AND u.status IS NULL',
      ),
    ).toEqual([[0]]);
  });

  it('in a note have the provision of the link, one row for each', () => {
    // The amendments note names each law once with every provision of it.
    expect(lawsOf('/us/usc/t26/s1252', 2)).toEqual(
      expect.arrayContaining([
        ['115-141', '\u{a7} 401(b)(32)(A)', ',401,'],
        ['115-141', '\u{a7} 401(b)(32)(B)', ',401,'],
        ['99-514', null, null],
        ['113-295', 'section 221(b)', ',221,'],
      ]),
    );
  });

  it('are the Revised Statutes wherever the words name a section or a title of them', async () => {
    const written = await buildFrom(
      directory,
      packTitles([
        {
          number: '43',
          content: [
            writeSection({
              title: '43',
              number: '932',
              status: 'repealed',
              heading: 'Repealed. R.S. § 2477',
              notes: [
                note('codification', 'Section, R.S. § 2477, and R.S. § 2477 again, and R.S. 2478.'),
              ],
            }),
            writeSection({
              title: '43',
              number: '933',
              heading: 'Saving clause of R.S. § 5595',
              words:
                'Sections 1977 to 1980 of the Revised Statutes and title 62 of the Revised Statutes.',
            }),
          ].join(''),
        },
      ]),
    );
    const rows = rowsOf(
      written.path,
      `SELECT u.num, l.place, l.note, l.provision, l.sections, l.at FROM laws l JOIN units u ON u.id = l.unit
       WHERE l.law = 'rs' ORDER BY l.unit, l.place, l.at`,
    );
    written.index.close();
    expect(rows).toEqual([
      ['932', 2, 1, '§ 2477', ',2477,', 9],
      ['932', 2, 1, 'R.S. 2478', ',2478,', 49],
      ['932', 3, null, '§ 2477', ',2477,', 10],
      ['933', 0, null, 'Sections 1977 to 1980', ',1977,1978,1979,1980,', 0],
      ['933', 0, null, 'title 62', null, 50],
    ]);
  });

  it('are keyed by date and chapter when they are acts', () => {
    expect(lawsOf('/us/usc/t50/s858', 1)).toEqual([
      ['1956-08-01/849', '\u{a7} 10', ',10,'],
      ['87-845', '\u{a7} 13', ',13,'],
    ]);
  });

  it('give a name in a section the first law of its credit, and a name in a note its own', async () => {
    const names = await buildFrom(
      directory,
      packFixtures([
        'usc01-title-notes.xml',
        'usc15-names-in-text.xml',
        'usc18a-acts-and-rules.xml',
        'usc21-unquoted-name.xml',
      ]),
    );
    names.index.close();
    expect(
      rowsOf(
        names.path,
        `SELECT m.name, m.law, u.key, n.number FROM names m JOIN units u ON u.id = m.unit
         LEFT JOIN notes n ON n.id = m.note WHERE m.name NOT LIKE '1 U.%' ORDER BY m.id`,
      ),
    ).toEqual([
      ['Respect for Marriage Act', '117-228', '/us/usc/t1/s1', 2],
      ['21st Century Language Act of 2012', '112-231', '/us/usc/t1/s1', 3],
      ['Born-Alive Infants Protection Act of 2002', '107-207', '/us/usc/t1/s1', 4],
      ['Defense of Marriage Act', '104-199', '/us/usc/t1/s1', 5],
      ['Securities Exchange Act of 1934', '1934-06-06/404', '/us/usc/t15/s78a', null],
      ['Interstate Agreement on Detainers Act', '91-538', '/us/usc/t18a/pl/91/538/s1', null],
      ['Federal Food, Drug, and Cosmetic Act', '1938-06-25/675', '/us/usc/t21/s301', null],
    ]);
  });
});

describe('the law of a name in a note', () => {
  it('is the act of the source credit when the note speaks of it, for a title as well', async () => {
    const credit =
      '<sourceCredit>(<ref href="/us/act/1890-07-02/ch647/s1">July 2, 1890, ch. 647, § 1</ref>, <ref href="/us/stat/26/209">26 Stat. 209</ref>; <ref href="/us/pl/93/528/s3">Pub. L. 93–528, § 3</ref>.)</sourceCredit>';
    const notes =
      '<notes><note topic="shortTitle"><heading>Short Title</heading><p>Pub. L. 94–435, title III, § 305(a), Sept. 30, 1976, 90 Stat. 1397, added immediately following the enacting clause of act July 2, 1890, the following: “That this Act may be cited as the ‘Sherman Act’.”</p><p>Pub. L. 107–273, § 14101, provided that: “This title may be cited as the ‘Antitrust Technical Corrections Act of 2002’.”</p></note></notes>';
    const { index, path } = await buildFrom(
      directory,
      packTitles([
        {
          number: '15',
          content: section('15', '1', 'Every contract is illegal.', { rest: credit + notes }),
        },
        { number: '26', content: credit + notes },
      ]),
    );
    index.close();
    expect(
      rowsOf(
        path,
        'SELECT u.kind, m.name, m.law FROM names m JOIN units u ON u.id = m.unit ORDER BY m.id',
      ),
    ).toEqual(
      ['section', 'title'].flatMap((kind) => [
        [kind, 'Sherman Act', '1890-07-02/647'],
        [kind, 'Antitrust Technical Corrections Act of 2002', '107-273'],
      ]),
    );
  });
});

describe('references read from the wording', () => {
  const note = (topic: string, words: string) =>
    `<notes><note topic="${topic}"><heading>Note</heading><p>${words}</p></note></notes>`;

  /** Citing unit, cited section, and basis, in document order. */
  async function referencesIn(titles: Parameters<typeof packTitles>[0]): Promise<string[]> {
    const { index, path } = await buildFrom(directory, packTitles(titles));
    index.close();
    return rowsOf(
      path,
      `SELECT replace(u.key, '/us/usc/t', ''), coalesce(r.from_path, ''), r.note IS NOT NULL, r.title, r.num, r.path, r.basis
       FROM refs r JOIN units u ON u.id = r.unit ORDER BY r.unit, r.note, r.at, r.rowid`,
    ).map(
      ([unit, from, inNote, title, number, cited, basis]) =>
        `${unit}${from && `(${from})`}${inNote ? ' note' : ''} -> ${title}:${number}${cited && `/${cited}`} ${basis === 0 ? 'link' : 'wording'}`,
    );
  }

  it('take a bare number for the same title in positive law and in title 26 only', async () => {
    const title = (number: string, positiveLaw: boolean) => ({
      number,
      positiveLaw,
      content: section(number, '1', 'One.') + section(number, '2', 'As in section 1, or so.'),
    });
    expect(await referencesIn([title('10', true), title('26', false), title('42', false)])).toEqual(
      ['10/s2 -> 10:1 wording', '26/s2 -> 26:1 wording'],
    );
  });

  it('take no bare number in a note', async () => {
    expect(
      await referencesIn([
        {
          content:
            section('10', '1', 'One.') +
            section('10', '2', 'Two.', {
              rest: note('miscellaneous', 'See section 1, and section 1(a) of this title.'),
            }),
        },
      ]),
    ).toEqual(['10/s2 note -> 10:1/a wording']);
  });

  it('are left out of revision notes, which cite superseded editions', async () => {
    const words = 'Based on section 1 of this title and 10 U.S.C. 1.';
    expect(
      await referencesIn([
        {
          content:
            section('10', '1', 'One.', { rest: note('historicalAndRevision', words) }) +
            section('10', '2', 'Two.', { rest: note('priorProvisions', words) }),
        },
      ]),
    ).toEqual(['10/s2 note -> 10:1 wording', '10/s2 note -> 10:1 wording']);
  });

  it.each([
    ['amendments', 1],
    ['priorProvisions', 1],
    ['effectiveDate', 0],
    ['miscellaneous', 0],
  ])('inside a quotation count in a note on %s: %i', async (topic, count) => {
    expect(
      await referencesIn([
        {
          content: section('10', '1', 'One.', {
            rest: note(topic, 'It read: “as in section 1 of this title”.'),
          }),
        },
      ]),
    ).toHaveLength(count);
  });

  it('are kept only when the section exists', async () => {
    expect(
      await referencesIn([
        {
          content:
            section('10', '1', 'As in section 2, section 3, and section 7 of title 11.') +
            section('10', '2', 'Two.'),
        },
        { number: '11', content: section('11', '5', 'As in section 1 of title 10.') },
      ]),
    ).toEqual(['10/s1 -> 10:2 wording', '11/s5 -> 10:1 wording']);
  });

  it('are kept when a placeholder covers the number', async () => {
    const placeholder = (identifier: string) =>
      `<section status="repealed" identifier="${identifier}"><num value="x">[\u{a7}\u{a7} x.</num><heading> Repealed]</heading></section>`;
    expect(
      await referencesIn([
        {
          content:
            section('10', '1', 'Sections 20, 25a, 30, 31, 40, and 41 apply.') +
            placeholder('/us/usc/t10/s20...30') +
            placeholder('/us/usc/t10/s40 /us/usc/t10/s42'),
        },
      ]),
    ).toEqual([
      '10/s1 -> 10:20 wording',
      '10/s1 -> 10:25a wording',
      '10/s1 -> 10:30 wording',
      '10/s1 -> 10:40 wording',
    ]);
  });

  it('split a range written with a dash into its ends, unless it is a section', async () => {
    expect(
      await referencesIn([
        {
          content:
            section(
              '10',
              '1',
              'Sections 3\u{2013}5 apply, sections 78\u{2013}1 apply, sections 3\u{2013}9 apply.',
            ) +
            section('10', '3', 'Three.') +
            section('10', '5', 'Five.') +
            section('10', '78\u{2013}1', 'A number with a dash.'),
        },
      ]),
    ).toEqual([
      '10/s1 -> 10:3 wording',
      '10/s1 -> 10:5 wording',
      '10/s1 -> 10:78\u{2013}1 wording',
    ]);
  });

  it('keep real hyphenated single sections in tier 1 and tier 2, and drop unlinked ranges with nonexistent ends', async () => {
    expect(
      await referencesIn([
        {
          content:
            section(
              '10',
              '1',
              'See section 1a\u{2013}2, section 1445\u{2013}2, <ref href="/us/usc/t10/s73b\u{2013}2">section 73b\u{2013}2</ref>, and sections 781\u{2013}790.',
            ) +
            section('10', '1a\u{2013}2', 'Rising single section.') +
            placeholder('/us/usc/t10/s1445...1446'),
        },
      ]),
    ).toEqual([
      '10/s1 -> 10:1a\u{2013}2 wording',
      '10/s1 -> 10:1445\u{2013}2 wording',
      '10/s1 -> 10:73b\u{2013}2 link',
    ]);
  });

  describe('of a range', () => {
    /** Citing unit with its subdivision, and the range, in document order. */
    async function rangesIn(titles: Parameters<typeof packTitles>[0]): Promise<string[]> {
      const { index, path } = await buildFrom(directory, packTitles(titles));
      index.close();
      return rowsOf(
        path,
        `SELECT replace(u.key, '/us/usc/t', ''), coalesce(r.from_path, ''), r.note IS NOT NULL, r.title, r.first, r.last
         FROM ref_ranges r JOIN units u ON u.id = r.unit ORDER BY r.unit, r.note, r.at`,
      ).map(
        ([unit, from, inNote, title, first, last]) =>
          `${unit}${from && `(${from})`}${inNote ? ' note' : ''} -> ${title}:${first}..${last}`,
      );
    }
    /** Sections 3 to 9 and 45A to 45D of title 10, after one that cites them. */
    const citing = (words: string, rest = '') => [
      {
        content:
          section('10', '1', words, { rest }) +
          ['3', '4', '5', '9', '45A', '45B', '45D']
            .map((number) => section('10', number, 'Words.'))
            .join(''),
      },
    ];

    it('are kept with their ends, in words, with a dash, and in the spelling of the Code', async () => {
      const titles = citing(
        'Sections 3 to 5, sections 5\u{2013}9, and sections 45a\u{2013}45d apply, as sections 45a through 45b do.',
      );
      expect(await rangesIn(titles)).toEqual([
        '10/s1 -> 10:3..5',
        '10/s1 -> 10:5..9',
        '10/s1 -> 10:45A..45D',
        '10/s1 -> 10:45A..45B',
      ]);
      expect((await referencesIn(titles)).map((row) => row.slice(9))).toEqual([
        '10:3 wording',
        '10:5 wording',
        '10:5 wording',
        '10:9 wording',
        '10:45a wording',
        '10:45d wording',
        '10:45a wording',
        '10:45b wording',
      ]);
    });

    it('keep the far end that OLRC did not link, and the subdivision and note they stand in', async () => {
      const titles = [
        ...citing(
          '<ref href="/us/usc/t10/s3">10 U.S.C. 3</ref> to 9 apply.',
          note(
            'miscellaneous',
            'See <ref href="/us/usc/t10/s3\u{2013}5">10 U.S.C. 3\u{2013}5</ref>.',
          ),
        ),
        {
          number: '11',
          content: `<section identifier="/us/usc/t11/s1"><num value="1">\u{a7} 1.</num><heading> One</heading><subsection identifier="/us/usc/t11/s1/a"><num>(a)</num><content> As in sections 3 to 5 of title 10.</content></subsection></section>`,
        },
      ];
      expect(await rangesIn(titles)).toEqual([
        '10/s1 -> 10:3..9',
        '10/s1 note -> 10:3..5',
        '11/s1(a) -> 10:3..5',
      ]);
      expect((await referencesIn(titles)).slice(0, 4)).toEqual([
        '10/s1 -> 10:3 link',
        '10/s1 -> 10:9 wording',
        '10/s1 note -> 10:3 link',
        '10/s1 note -> 10:5 link',
      ]);
    });

    it('are dropped when the title has no such end, and kept when a placeholder has it', async () => {
      const [title] = citing(
        'Sections 3 to 8, sections 4 to 9, sections 2 to 5, and sections 25 to 41 apply.',
      );
      const content = `${title?.content}${placeholder('/us/usc/t10/s20...30')}${placeholder('/us/usc/t10/s40 /us/usc/t10/s41')}`;
      expect(await rangesIn([{ content }])).toEqual(['10/s1 -> 10:4..9', '10/s1 -> 10:25..41']);
    });

    it('of subdivisions are kept with the section', async () => {
      const titles = citing(
        'Section 3(b)(1) to (9) applies, and so does section 7(a) to (c), and section 45a(a)\u{2013}(c).',
      );
      expect(await rangesIn(titles)).toEqual([
        '10/s1 -> 10:3(b)(1)..(b)(9)',
        '10/s1 -> 10:45A(a)..(c)',
      ]);
    });

    it('are left out of revision notes, which cite superseded editions', async () => {
      expect(
        await rangesIn(
          citing('Words.', note('historicalAndRevision', 'Based on 10 U.S.C. 3 to 9.')),
        ),
      ).toEqual([]);
    });

    it('split a linked range whose ends do not exist into its ends without adding a range row', async () => {
      const titles = [
        {
          number: '10',
          content: section(
            '10',
            '1',
            'See <ref href="/us/usc/t46/s781\u{2013}790">46 U.S.C. 781\u{2013}790</ref>, <ref href="/us/usc/t40/s270a\u{2013}270d">40 U.S.C. 270a\u{2013}270d</ref>, and <ref href="/us/usc/t18/s611\u{2013}626">18 U.S.C. 611\u{2013}626</ref>.',
          ),
        },
        {
          number: '18',
          content: section('18', '611', 'Exists.') + section('18', '612', 'Between.'),
        },
      ];
      expect(await referencesIn(titles)).toEqual([
        '10/s1 -> 46:781 link',
        '10/s1 -> 46:790 link',
        '10/s1 -> 40:270a link',
        '10/s1 -> 40:270d link',
        '10/s1 -> 18:611 link',
        '10/s1 -> 18:626 link',
      ]);
      expect(await rangesIn(titles)).toEqual([]);
    });

    it('split a dashed range inside a placeholder or spanning into a live section, and drop an unlinked one with a missing end', async () => {
      const titles = [
        {
          number: '15',
          content:
            section(
              '15',
              '1',
              'See <ref href="/us/usc/t15/s251\u{2013}256">sections 251\u{2013}256</ref>, sections 252\u{2013}255, and sections 251\u{2013}259.',
            ) + placeholder('/us/usc/t15/s251...256'),
        },
        {
          number: '44',
          content:
            section(
              '44',
              '1',
              'See <ref href="/us/usc/t44/s3306\u{2013}3308">sections 3306\u{2013}3308</ref>.',
            ) +
            placeholder('/us/usc/t44/s3306...3307') +
            section('44', '3308', 'Live upper end.'),
        },
      ];
      expect(await referencesIn(titles)).toEqual([
        '15/s1 -> 15:251 link',
        '15/s1 -> 15:256 link',
        '15/s1 -> 15:252 wording',
        '15/s1 -> 15:255 wording',
        '44/s1 -> 44:3306 link',
        '44/s1 -> 44:3308 link',
      ]);
      expect(await rangesIn(titles)).toEqual([
        '15/s1 -> 15:251..256',
        '15/s1 -> 15:252..255',
        '44/s1 -> 44:3306..3308',
      ]);
    });
  });

  it('ignore the case of a number', async () => {
    expect(
      await referencesIn([
        {
          content:
            section('10', '1', 'As in section 2A(b).') +
            section('10', '2a', '<ref href="/us/usc/t10/s2A/b">section 2A(b)</ref>'),
        },
      ]),
    ).toEqual(['10/s1 -> 10:2a/b wording', '10/s2a -> 10:2a/b link']);
  });

  it('do not repeat a citation that OLRC linked', async () => {
    expect(
      await referencesIn([
        {
          content:
            section(
              '10',
              '1',
              '<ref href="/us/usc/t10/s2/a">Section 2(a) of this title</ref>, and sections <ref href="/us/usc/t10/s2">2</ref> and 3 of this title.',
            ) +
            section('10', '2', 'Two.') +
            section('10', '3', 'Three.'),
        },
      ]),
    ).toEqual(['10/s1 -> 10:2/a link', '10/s1 -> 10:2 link', '10/s1 -> 10:3 wording']);
  });

  it('come from the innermost subdivision, of two with one path from the right one', async () => {
    const part = (kind: string, path: string, words: string) =>
      `<${kind} identifier="/us/usc/t10/s1/${path}"><num>(${path.split('/').at(-1)})</num>${words}</${kind}>`;
    const text = (words: string) => `<content> ${words}</content>`;
    expect(
      await referencesIn([
        {
          content: `<section identifier="/us/usc/t10/s1"><num value="1">\u{a7} 1.</num><heading> One</heading><chapeau>Under section 1\u{2014}</chapeau>${part(
            'subsection',
            'a',
            `<chapeau> as in section 1(a)\u{2014}</chapeau>${part('paragraph', 'a/1', text('section 1(b);'))}${part('paragraph', 'a/2', text('none.'))}<continuation>and section 1(c).</continuation>`,
          )}${part('subsection', 'b', part('paragraph', 'b/1', text('section 1(d).')))}${part('subsection', 'b', part('paragraph', 'b/1', text('<ref href="/us/usc/t10/s1/e">section 1(e) of this title</ref>.')))}</section>`,
        },
      ]),
    ).toEqual([
      '10/s1 -> 10:1 wording',
      '10/s1(a) -> 10:1/a wording',
      '10/s1(a/1) -> 10:1/b wording',
      '10/s1(a) -> 10:1/c wording',
      '10/s1(b/1~1) -> 10:1/d wording',
      '10/s1(b/1~2) -> 10:1/e link',
    ]);
  });
});

describe('the text search', () => {
  it('leaves placeholders out, and keeps units that have only a heading', async () => {
    const { index, path } = await buildFrom(directory, packFixtures());
    index.close();
    const found = (match: string) =>
      rowsOf(
        path,
        'SELECT u.key FROM text_fts f JOIN units u ON u.id = f.rowid WHERE text_fts MATCH ? ORDER BY u.id',
        match,
      ).flat();
    expect(found('heading : repealed')).toEqual([]);
    expect(found('heading : omitted')).toEqual([]);
    expect(found('heading : marriage')).toEqual(['/us/usc/t1/s7']);
    expect(found('heading : superseded')).toHaveLength(1);
  });
});

describe('long texts', () => {
  it('arrive whole, whatever pieces they are read in', async () => {
    // Every third byte or so opens a character of two or three bytes, so pieces end inside one.
    const words = 'The \u{a7} 5 \u{201c}Act\u{201d} \u{2013} \u{1d400} '.repeat(16_000).trim();
    const { index } = await buildFrom(directory, [
      {
        name: 'usc10.xml',
        content: titleFile({ content: section('10', '1', words) }),
        method: STORED,
      },
    ]);
    const unit = index.unitByKey('/us/usc/t10/s1');
    expect(index.text(unit?.id ?? 0) === words).toBe(true);
    index.close();
  });
});

describe('progress', () => {
  it('is told before the first file and after each', async () => {
    const { outPath, zipPath } = buildPaths(directory);
    writeFileSync(
      zipPath,
      zip([
        ...packFixtures(['usc02-list-placeholder.xml', 'usc16-law-in-heading.xml']),
        { name: 'usctitle.css', content: 'body {}' },
      ]),
    );
    const progress: BuildProgress[] = [];
    await buildIndex({
      onProgress: (step) => progress.push(step),
      outPath,
      release: RELEASE,
      zipPath,
    });
    expect(progress).toEqual([
      { done: 0, total: 2 },
      { done: 1, total: 2 },
      { done: 2, total: 2 },
    ]);
  });
});

describe('a build that cannot finish', () => {
  const good = packTitles([{ number: '1', content: section('1', '1', 'One.') }]);
  const [bad = { name: '', content: '' }] = packTitles([
    { number: '2', content: section('2', '1', 'No person shall be a Senator. '.repeat(50)) },
  ]);
  const text = String(bad.content);

  /** Builds from an archive that must fail, and gives what was thrown and what was left. */
  async function failWith(archive: Uint8Array) {
    const { outPath, zipPath } = buildPaths(directory);
    writeFileSync(zipPath, archive);
    const thrown: unknown = await buildIndex({ outPath, release: RELEASE, zipPath }).then(
      () => undefined,
      (error: unknown) => error,
    );
    return { outPath, thrown };
  }

  const withEnd = (end: EndRecord) => zip([...good, bad], end);
  const withBad = (fields: Partial<PackedFile>) => zip([...good, { ...bad, ...fields }]);
  const whole = zip([...good, bad]);

  it.each([
    ['its checksum is wrong', withBad({ crc32: 1 }), ZipError],
    ['its size is wrong', withBad({ sizeBytes: 10 }), ZipError],
    ['its compression is unknown', withBad({ method: 12 }), ZipError],
    ['its compressed bytes stop short', withBad({ compressedBytes: 60 }), ZipError],
    ['its archive is cut short', whole.subarray(0, whole.length - 40), ZipError],
    ['its archive is in ZIP64', withEnd({ count: 0xffff }), ZipError],
    [
      'it is not in UTF-8',
      withBad({ content: Buffer.from(text.replace('Senator', '\u{a7}'), 'latin1') }),
      TypeError,
    ],
    [
      'its root element never closes',
      withBad({ content: text.replace('</uscDoc>', '') }),
      UslmError,
    ],
    ['it is cut inside a section', withBad({ content: text.slice(0, 900) }), UslmError],
    [
      'it is of another release point',
      withBad({ content: text.replaceAll('119-162not155', '119-161') }),
      IndexBuildError,
    ],
    ['it holds another title than its name says', withBad({ name: 'usc03.xml' }), IndexBuildError],
    ['its name is not that of a title', withBad({ name: 'readme.xml' }), IndexBuildError],
  ])('since a file after a good one is wrong: %s', async (_, archive, type) => {
    const { outPath, thrown } = await failWith(archive);
    expect(thrown).toBeInstanceOf(type);
    expect(toIndexProblem(thrown).code).toBe('checks_failed');
    // What is left of the file, if anything, does not pass for an index.
    expect(() => UsCodeIndex.open(outPath)).toThrow();
  });

  it('since the zip holds no title leaves no file', async () => {
    const { outPath, thrown } = await failWith(zip([{ name: 'usctitle.css', content: 'body {}' }]));
    expect(thrown).toBeInstanceOf(IndexBuildError);
    expect(existsSync(outPath)).toBe(false);
  });

  it('since two files hold one title', async () => {
    const { outPath, thrown } = await failWith(zip([...good, ...good]));
    expect(thrown).toBeInstanceOf(Error);
    expect(() => UsCodeIndex.open(outPath)).toThrow();
  });
});
