/**
 * @fileoverview Tests for the words that go with an answer. Callers act on them, so each is
 * compared whole.
 * @module tests/services/us-code/citation/citation-guidance.test
 */

import { describe, expect, it } from 'vitest';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { CODE } from '../../../fixtures/citation/code.js';
import { buildIndex } from '../../../helpers/citation-lookup.js';

const { lookup } = buildIndex(CODE, {
  names: {
    'Clean Air Act': '1955-07-14/360',
    'Administrative Procedure Act': '',
    'Federal Register Act of 2024': '118-1',
  },
  references: { '41:5': 138, '41:6': 1 },
  renumbered: {
    '42:99997': ['42 U.S.C. § 1983'],
    '42:99998': ['42 U.S.C. § 1981', '42 U.S.C. § 1983'],
  },
  revisionNotes: { '41:5': 2, '41:6': 1, '46 App.:688': 2 },
});

function guidanceFor(input: string): string | undefined {
  const { results } = resolveCitations([input], lookup, 25);
  expect(results).toHaveLength(1);
  return results[0]?.guidance;
}

describe('no guidance', () => {
  it.each([
    '42 U.S.C. § 1983',
    '26 U.S.C. § 501(c)(3)',
    '42 U.S.C. § 1a',
    '28 U.S.C. § 1932(1)',
    'FRCP 12(b)(6)',
    '/us/usc/t28/s1932~2',
    '/us/usc/t28a/courtRules/App/1A',
  ])('comes with %s, which is simply found', (input) => {
    const [result] = resolveCitations([input], lookup, 25).results;
    expect(result?.outcome).toBe('found');
    expect(result).not.toHaveProperty('guidance');
  });
});

describe('a number that a section had before', () => {
  it.each([
    ['99997', '42 U.S.C. § 1983'],
    ['99998', '42 U.S.C. § 1981 or 42 U.S.C. § 1983'],
  ])('leads to the section that has its text now: %s', (number, now) => {
    expect(guidanceFor(`42 U.S.C. § ${number}`)).toBe(
      `No § ${number} in title 42. Nearest: §§ 19521, 19531. OLRC's notes say that an earlier § ${number} was renumbered: it is now ${now}. Labels and wording can have changed since; read the amendments note there.`,
    );
  });
});

describe('a label beside the parts it is cited in', () => {
  /** 5 U.S.C. 553(b) prints (A) and (B) after (1) to (4), and courts cite them as (b)(3)(B). */
  const { lookup: rules } = buildIndex([
    {
      kind: 'title',
      heading: 'GOVERNMENT ORGANIZATION AND EMPLOYEES',
      identifier: '/us/usc/t5',
      units: [
        {
          kind: 'section',
          heading: 'Rule making',
          identifier: '/us/usc/t5/s553',
          num: '553',
          body: {
            parts: [
              'a',
              {
                label: 'b',
                text: 'The notice shall include—',
                parts: ['1', { label: '2', parts: ['i'] }, '3', 'A', { label: 'B', parts: ['i'] }],
              },
              'c',
            ],
          },
        },
      ],
    },
  ]);
  const answer = (path: string) => {
    const [result] = resolveCitations([`5 U.S.C. § 553${path}`], rules, 25).results;
    return [result?.outcome, result?.units[0]?.subdivision?.key, result?.guidance];
  };

  it.each([
    ['(b)(3)(B)', '(B)', '(b)(B)'],
    ['(b)(3)(a)', '(a)', '(b)(A)'],
    ['(b)(3)(B)(i)', '(B)', '(b)(B)(i)'],
  ])('returns the level that holds both: %s', (path, label, markedAs) => {
    expect(answer(path)).toEqual([
      'enclosing_provision',
      '/us/usc/t5/s553/b',
      `OLRC marks ${label} beside (3) and not inside it, as ${markedAs}. The text of (b) is returned and holds both.`,
    ]);
  });

  it.each([
    // Of the same kind as the part, so not one of its own: (a)(c) is no (c).
    '(a)(c)',
    // (2) has parts of its own.
    '(b)(2)(B)',
    '(b)(3)(C)',
    '(b)(3)(B)(ii)',
  ])('does not explain a label that is nowhere: %s', (path) => {
    expect(answer(path)[0]).toBe('subdivision_not_found');
  });
});

describe('a note of an advisory committee', () => {
  const miscellaneous = (heading: string) => ({ heading, text: 'Words.', topic: 'miscellaneous' });
  const rule = (num: string, ...headings: string[]) => ({
    kind: 'courtRule',
    heading: `Rule ${num}`,
    identifier: `/us/usc/t28a/courtRules/Civil/rule${num}`,
    num,
    notes: headings.map(miscellaneous),
  });
  const { lookup: rules } = buildIndex([
    {
      kind: 'appendix',
      heading: 'JUDICIARY',
      identifier: '/us/usc/t28a',
      units: [
        {
          kind: 'courtRules',
          heading: 'FEDERAL RULES OF CIVIL PROCEDURE',
          identifier: '/us/usc/t28a/courtRules/Civil',
          units: [
            rule(
              '19',
              'Notes of Advisory Committee on Rules—1937',
              'Notes of Advisory Committee on Rules—1966 Amendment',
              'General Considerations',
              'Defects in the Original Rule',
              'The Amended Rule',
              'Committee Notes on Rules—2007 Amendment',
              'Style Comment',
            ),
            rule('87', 'Prior Rule'),
            rule('88', 'Notes of Advisory Committee on Proposed Rules'),
          ],
        },
      ],
    },
  ]);
  const said = (citation: string, maxUnits = 25) =>
    resolveCitations([citation], rules, maxUnits).results.map(({ guidance }) => guidance);
  const LIST =
    'note 1 (1937); notes 2, 3, 4, and 5 (1966); notes 6 and 7 (2007). Pass the number of one in notes to read it.';

  it.each([
    [
      'Fed. R. Civ. P. 19 advisory committee’s note (1937)',
      'The citation points to note 1, Notes of Advisory Committee on Rules—1937. Pass notes: ["1"] to read it.',
    ],
    [
      "Fed. R. Civ. P. 19 advisory committee's note to 1966 amendment",
      'The citation points to note 2, Notes of Advisory Committee on Rules—1966 Amendment. Notes 3, 4, and 5 follow it under other headings. Pass detail: "outline", notes: ["2", "3", "4", "5"] to read them.',
    ],
    [
      "Fed. R. Civ. P. 19(a) advisory committee's note to 2007 amendment",
      'The citation points to note 6, Committee Notes on Rules—2007 Amendment. Note 7 follows it under another heading. Pass detail: "outline", notes: ["6", "7"] to read them.',
    ],
    [
      "Fed. R. Civ. P. 19 advisory committee's note",
      `The advisory committee's notes under Fed. R. Civ. P. 19: ${LIST}`,
    ],
    [
      "Fed. R. Civ. P. 19 advisory committee's note to 1987 amendment",
      `Fed. R. Civ. P. 19 has no advisory committee's note of 1987. The ones it has: ${LIST}`,
    ],
    [
      "Fed. R. Civ. P. 19 advisory committee's note to 1972 proposed rules",
      `Fed. R. Civ. P. 19 has no advisory committee's note on proposed rules. The ones it has: ${LIST}`,
    ],
    [
      "Fed. R. Civ. P. 88 advisory committee's note",
      'The citation points to note 1, Notes of Advisory Committee on Proposed Rules. Pass notes: ["1"] to read it.',
    ],
    [
      "Fed. R. Civ. P. 88 advisory committee's note (1972)",
      "Fed. R. Civ. P. 88 has no advisory committee's note of 1972. The ones it has: note 1 (Notes of Advisory Committee on Proposed Rules). Pass the number of one in notes to read it.",
    ],
    [
      "Fed. R. Civ. P. 87 advisory committee's note",
      "OLRC prints no advisory committee's note under Fed. R. Civ. P. 87.",
    ],
  ])('is named with every note that carries it: %s', (citation, guidance) => {
    expect(said(citation).at(-1)).toContain(guidance);
  });

  it('is about the last rule of a list, on one page or on several', () => {
    const [first, last] = said("Fed. R. Civ. P. 88, 19 advisory committee's note (1937)");
    expect(first).toBeUndefined();
    expect(last).toMatch(/^The citation points to note 1, /);
    const one = resolveCitations(
      ["Fed. R. Civ. P. 88, 19 (2018) advisory committee's note to 1937 rules"],
      rules,
      1,
    );
    expect(one.deferred).toEqual(["Fed. R. Civ. P. 19 (2018) advisory committee's note (1937)"]);
    expect(said(one.deferred[0] ?? '')).toEqual([
      `${last} (2018) was set aside. The text is current through the release point.`,
    ]);
  });

  it('reports a leading signal beside the committee note guidance', () => {
    expect(said("See Fed. R. Civ. P. 19 advisory committee's note (1937)")).toEqual([
      'The citation points to note 1, Notes of Advisory Committee on Rules—1937. Pass notes: ["1"] to read it. "See" was set aside. The text is current through the release point.',
    ]);
  });
});

describe('a citation that names more than one provision', () => {
  it.each([
    [
      '28 U.S.C. § 1932',
      '28 U.S.C. § 1932 names 2 provisions. Use the key of the one you want: /us/usc/t28/s1932~1 (Judicial Panel on Multidistrict Litigation); /us/usc/t28/s1932~2 (Revocation of earned release credit).',
    ],
    [
      '10 U.S.C. § 2891',
      '10 U.S.C. § 2891 names 2 provisions. Use the key of the one you want: /us/usc/t10/s2891 (Requirements relating to contracts for provision of housing units); /us/usc/t10/s2891 /us/usc/t10/s2892 (Repealed. Pub. L. 104–106, div. A, title X, § 1061(b)(1), Feb. 10, 1996, 110 Stat. 442).',
    ],
    [
      '26 U.S.C. ch. 38',
      '26 U.S.C. ch. 38 names 2 provisions. Use the key of the one you want: /us/usc/t26/stD/ch38~1 (REPEALED); /us/usc/t26/stD/ch38~2 (ENVIRONMENTAL TAXES).',
    ],
    [
      '/us/usc/t28a/courtRules/Civil/rule5',
      '/us/usc/t28a/courtRules/Civil/rule5 names 2 provisions. Use the key of the one you want: /us/usc/t28a/courtRules/Civil/rule5~1 (Serving and Filing Pleadings and Other Papers); /us/usc/t28a/courtRules/Civil/rule5~2 (Presenting the Action for Decision).',
    ],
    [
      '10 U.S.C. § 130g(a)',
      '10 U.S.C. § 130g(a) names 2 provisions. Use the key of the one you want: /us/usc/t10/s130g~1/a (Requirement.—); /us/usc/t10/s130g~2/a (In General.—).',
    ],
    [
      '8 U.S.C. § 1182(t)',
      '2 provisions are labelled (t) in 8 U.S.C. § 1182. Use the key to select one.',
    ],
    [
      '/us/usc/t8/s1182/t/1',
      '2 provisions are labelled (t)(1) in 8 U.S.C. § 1182. Use the key to select one.',
    ],
  ])('lists them for %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('a label that is not marked, or not there', () => {
  it.each([
    [
      '8 U.S.C. § 1101(a)(15)(H)(i)(b)',
      'OLRC does not mark (i)(b) separately. The text of (a)(15)(H) is returned; (i)(b) is printed inside it.',
    ],
    [
      '5 U.S.C. § 552(b)(7)(C)',
      'OLRC does not mark (C) separately. The text of (b)(7) is returned; (C) is printed inside it.',
    ],
    [
      '8 U.S.C. § 1101(a)(15)(H)(i)(z)',
      'OLRC does not mark (i) separately. The text of (a)(15)(H) is returned; (i) is printed inside it. No (z) was found in (i).',
    ],
    [
      'Supp. R. G(8)',
      "OLRC's markup has (8) in another place, as (c)(8). The text of Fed. R. Civ. P. Supp. Rule G (Admiralty) is returned; (8) is printed inside it.",
    ],
    [
      'Supp. R. G(8)(c)(iv)',
      "OLRC's markup has (8) in another place, as (c)(8). The text of Fed. R. Civ. P. Supp. Rule G (Admiralty) is returned; (8)(c) is printed inside it. No (iv) was found in (8)(c).",
    ],
    [
      'Supp. R. E(9)(b)',
      "OLRC's markup has (b) in another place, as (b). The text of Fed. R. Civ. P. Supp. Rule E (Admiralty) is returned; (9)(b) is printed inside it.",
    ],
    ['26 U.S.C. § 501(c)(99)', '26 U.S.C. § 501 has no (c)(99). (c) contains (1)…(29).'],
    ['42 U.S.C. § 1985(4)', '42 U.S.C. § 1985 has no (4). 42 U.S.C. § 1985 contains (1)…(3).'],
    ['1 U.S.C. § 1(a)', '1 U.S.C. § 1 has no labelled parts and does not print (a).'],
    ['42 U.S.C. § 1983(a)', '42 U.S.C. § 1983 has no labelled parts and does not print (a).'],
    ['18 U.S.C. § 1001(c)(2)(Z)', '(c)(2) has no labelled parts and does not print (Z).'],
    // Only the first missing label is looked for, so only that one is denied.
    ['18 U.S.C. § 1001(c)(2)(Z)(i)', '(c)(2) has no labelled parts and does not print (Z).'],
  ])('says what %s leads to', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('a label inside a placeholder', () => {
  it.each([
    [
      '50 U.S.C. § 403-1(i)(1)',
      "50 U.S.C. § 403–1 is a transferred placeholder with no text. It points to 50 U.S.C. § 3024. Labels can change on transfer; read that section's amendments note.",
    ],
    [
      '2 U.S.C. § 4(a)',
      "2 U.S.C. §§ 3, 4 is an omitted placeholder with no text. It points to 2 U.S.C. § 2a. Labels can change on transfer; read that section's amendments note.",
    ],
    ['26 U.S.C. § 4224(a)', '26 U.S.C. § 4224 is a repealed placeholder with no text.'],
  ])('says where the provision went, if anywhere: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('a number that no section has', () => {
  it.each([
    [
      '42 U.S.C. § 2000e-99',
      'No § 2000e–99 in title 42. Nearest: §§ 2000e–16c, 2000e–17, 2000f, 2000g.',
    ],
    ['42 U.S.C. § 99999', 'No § 99999 in title 42. Nearest: §§ 19521, 19531.'],
    [
      '41 U.S.C. § 6',
      'No § 6 in title 41. Nearest: §§ 101, 102. 1 reference inside the Code still cites it; call uscode_find_references with this citation. Title 41 has been re-enacted with new numbers. 1 revision note lists the old § 6: call uscode_search_sections with in: "notes", query: "\\"41:6\\"", note_topics: ["historicalAndRevision"].',
    ],
    [
      '16 U.S.C. § 1531-44',
      'No § 1531–44 in title 16. Nearest: §§ 1510, 1531, 1532, 1533. If you meant a range, write 16 U.S.C. §§ 1531 to 1544.',
    ],
    [
      '41 U.S.C. § 5',
      'No § 5 in title 41. Nearest: §§ 101, 102. 138 references inside the Code still cite it; call uscode_find_references with this citation. Title 41 has been re-enacted with new numbers. 2 revision notes list the old § 5: call uscode_search_sections with in: "notes", query: "\\"41:5\\"", note_topics: ["historicalAndRevision"].',
    ],
    ['53 U.S.C. § 1', 'Title 53 is reserved and has no sections.'],
    [
      '/us/usc/rule99999',
      'Nothing in the Code has this address. Call uscode_browse_titles with no unit to list the titles.',
    ],
    [
      '77 U.S.C. § 1',
      'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
    ['Title 53', 'Title 53 is reserved and has no sections.'],
    [
      'Title 77',
      'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
  ])('gets the nearest ones and what else is known: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });

  it('does not suggest a range that would run backwards', () => {
    expect(guidanceFor('42 U.S.C. § 1983-1981')).toBe(
      'No § 1983–1981 in title 42. Nearest: §§ 1982, 1983, 1984, 1985.',
    );
  });

  it('names both ends of a range that holds nothing', () => {
    expect(guidanceFor('42 U.S.C. §§ 90000 to 90001')).toBe(
      'No §§ 90000 to 90001 in title 42. Nearest: §§ 19521, 19531.',
    );
  });
});

describe('an appendix that the Code does not have', () => {
  const GONE = 'The title 46 appendix was eliminated when title 46 was enacted into positive law.';

  it.each([
    ['46 U.S.C. App.', GONE],
    ['46 U.S.C. App. § 99999', GONE],
    [
      '46 U.S.C. App. § 688(a)',
      `${GONE} 2 revision notes list the old § 688: call uscode_search_sections with in: "notes", query: "\\"46 App.:688\\"", note_topics: ["historicalAndRevision"].`,
    ],
    ['42 U.S.C. App. § 3', 'The current Code has no appendix to title 42.'],
    ['Pub. L. 74–835, § 1 (46 U.S.C. App.)', GONE],
    [
      '77 U.S.C. App.',
      'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',
    ],
  ])('is not taken for a title number out of range: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('an appendix item', () => {
  it.each([
    [
      '50 U.S.C. App. § 5',
      'The title 50 appendix was eliminated and its sections moved into title 50. Call uscode_search_sections with in: "notes", query: "\\"section 5 of the former Appendix\\"".',
    ],
    [
      '50 U.S.C. App. 2401(b)',
      'The title 50 appendix was eliminated and its sections moved into title 50. Call uscode_search_sections with in: "notes", query: "\\"section 2401 of the former Appendix\\"".',
    ],
    [
      '5 U.S.C. App. 3 § 6',
      'The acts of the title 5 appendix were re-enacted in title 5. Call uscode_search_sections with in: "names" and the act\'s name.',
    ],
    [
      '28 U.S.C. App. § 5',
      'That appendix item cannot be addressed by number. Call uscode_browse_titles with unit /us/usc/t28a.',
    ],
    [
      '18 U.S.C. App. 9',
      'That appendix item cannot be addressed by number. Call uscode_browse_titles with unit /us/usc/t18a.',
    ],
  ])('that cannot be found gets another way in: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('a unit that holds other units', () => {
  it.each([
    ['Title 42', '/us/usc/t42'],
    ['42 U.S.C. ch. 21', '/us/usc/t42/ch21'],
    ['5 U.S.C. App.', '/us/usc/t5a'],
    ['Title 50 Appendix', '/us/usc/t50a'],
    ['18 U.S.C. App. III', '/us/usc/t18a/pl/96/456'],
  ])('is sent on to the tool that lists them: %s', (input, key) => {
    expect(guidanceFor(input)).toContain(`uscode_browse_titles with unit ${key} `);
  });
});

describe('what was set aside', () => {
  const NOTE =
    'The citation points to a note under this section. Pass notes with a topic or number to read one; detail: "auto" lists them.';

  it.each([
    ['50 U.S.C. § 3024 note', NOTE],
    [
      '42 U.S.C. § 4321 et seq.',
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch55 for what follows.',
    ],
    [
      '42 U.S.C. § 1983 (2018 & Supp. IV 2022)',
      '(2018 & Supp. IV 2022) was set aside. The text is current through the release point.',
    ],
    [
      '18 U.S.C.A. § 1001 (West 2020)',
      '(West 2020) was set aside. The text is current through the release point.',
    ],
    [
      '42 U.S.C. § 1983 note (2018)',
      `${NOTE} (2018) was set aside. The text is current through the release point.`,
    ],
  ])('is reported: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });

  it.each([
    ['42 U.S.C. § 1984 note', '42 U.S.C. § 1984'],
    ['42 U.S.C. § 1984(a) note', '42 U.S.C. § 1984'],
    ['42 U.S.C. ch. 55 note', '42 U.S.C. ch. 55'],
  ])('is reported as a note that is not there where a unit has none: %s', (input, unit) => {
    expect(guidanceFor(input)).toContain(
      `The citation points to a note, and ${unit} has none. To search the notes of the whole Code, call uscode_search_sections with in: "notes".`,
    );
    expect(guidanceFor(input)).not.toContain('Pass notes');
  });

  it('is reported beside what else there is to say', () => {
    expect(guidanceFor('42 U.S.C. § 1983(a) (2018)')).toBe(
      '42 U.S.C. § 1983 has no labelled parts and does not print (a). (2018) was set aside. The text is current through the release point.',
    );
  });

  it('is a matter of the last provision of a list when it is a note or trailing et seq.', () => {
    const { results } = resolveCitations(['42 U.S.C. §§ 1981, 1983 note'], lookup, 25);
    expect(results.map(({ guidance }) => guidance)).toEqual([undefined, NOTE]);
    const trailingEtSeq = resolveCitations(['42 U.S.C. §§ 1981, 1983 et seq.'], lookup, 25);
    expect(trailingEtSeq.results.map(({ guidance }) => guidance)).toEqual([
      undefined,
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.',
    ]);
    const repeatedCode = resolveCitations(
      ['42 U.S.C. § 1981 et seq.; 42 U.S.C. § 1983 et seq.'],
      lookup,
      25,
    );
    expect(repeatedCode.results.map(({ guidance }) => guidance)).toEqual([
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.',
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.',
    ]);
    expect(guidanceFor('See 42 U.S.C. § 1983')).toBe(
      '"See" was set aside. The text is current through the release point.',
    );
  });

  it('gives et seq. guidance to each item carrying et seq. and none to others', () => {
    const ET_SEQ =
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows.';
    const EDITION = '(2018) was set aside. The text is current through the release point.';
    expect(
      resolveCitations(['42 U.S.C. 1981 et seq., 1983 et seq.'], lookup, 25).results.map(
        ({ guidance }) => guidance,
      ),
    ).toEqual([ET_SEQ, ET_SEQ]);
    expect(
      resolveCitations(['42 U.S.C. 1981 et seq., 1983'], lookup, 25).results.map(
        ({ guidance }) => guidance,
      ),
    ).toEqual([ET_SEQ, undefined]);
    expect(
      resolveCitations(
        ['sections 1981 et seq. and 1983 et seq. of title 42'],
        lookup,
        25,
      ).results.map(({ guidance }) => guidance),
    ).toEqual([ET_SEQ, ET_SEQ]);
    expect(
      resolveCitations(['42 U.S.C. 1981 et seq., 1983 et seq. (2018)'], lookup, 25).results.map(
        ({ guidance }) => guidance,
      ),
    ).toEqual([`${ET_SEQ} ${EDITION}`, `${ET_SEQ} ${EDITION}`]);
  });
});

describe('a string that is not read', () => {
  it.each([
    [
      '5 U.S.C. § 552(a), (ii)',
      '"(ii)" after 5 U.S.C. § 552(a) could not be read. Send each provision as its own citation.',
    ],
    [
      '5 U.S.C. § 552(b)(6) to (1)',
      '"to (1)" after 5 U.S.C. § 552(b)(6) could not be read. Send each provision as its own citation.',
    ],
    [
      'Rules 12 and 13',
      'Name the set of rules: Fed. R. Civ. P. 12 and 13, or the same with Fed. R. Crim. P., Fed. R. Evid., Fed. R. App. P., or Fed. R. Bankr. P.',
    ],
    [
      '40 C.F.R. § 122.26',
      'That is a regulation or Federal Register citation. This server covers the United States Code only.',
    ],
    ['§ 1983', 'Add the title number, for example 42 U.S.C. § 1983.'],
    ['§ 1395w-4', 'Add the title number, for example 42 U.S.C. § 1395w\u{2013}4.'],
    [
      '117-228',
      'For a public law, write Pub. L. 117\u{2013}228 and call uscode_find_references. For a section, add the title number.',
    ],
    [
      'Pub. L. 93-112, § 504',
      'That cites a section of an act. Call uscode_find_references with "Pub. L. 93-112, § 504" to find where it is codified.',
    ],
    [
      'Pub. L. 111-203',
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 111\u{2013}203" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'Pub. L. 111-203 note',
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 111\u{2013}203" to list the sections it enacted, amended, or repealed.',
    ],
    [
      '(Public Law 111-203)',
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 111\u{2013}203" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'Act of June 6, 1934, ch. 404',
      'That is a law, not a provision of the Code. Call uscode_find_references with "June 6, 1934, ch. 404" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'title IX of Pub. L. 92-318',
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 92\u{2013}318" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'Rule 12(b)(6)',
      'Name the set of rules: Fed. R. Civ. P. 12(b)(6), or the same with Fed. R. Crim. P., Fed. R. Evid., Fed. R. App. P., or Fed. R. Bankr. P.',
    ],
    [
      'former 42 U.S.C. § 1973',
      '"former" before 42 U.S.C. § 1973 could not be read, and it can change what is cited. Send the citation alone, or a key or citation for the other provision.',
    ],
    [
      'Respect for Marriage Act',
      'Not read as a citation. For a section of an act, call uscode_find_references with the full name of the act and the section, for example "Clean Air Act § 111". To find a law by name, call uscode_search_sections with in: "names"; to search by words, use in: "text".',
    ],
  ])('is told apart by what it looks like: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});

describe('a section of an act by the name of the act', () => {
  const SEARCH = /^Not read as a citation\. For a section of an act, /;

  it.each([
    'Clean Air Act § 111',
    'section 111(b) of the Clean Air Act',
    // Words that are read as another form, where the name decides.
    'Federal Register Act of 2024 § 2',
    'title 1 of the Clean Air Act, § 111',
    'Unknown Act, Pub. L. 93-112, § 504',
  ])('is handed over in the same words: %s', (input) => {
    expect(guidanceFor(` ${input} `)).toBe(
      `That cites a section of an act. Call uscode_find_references with "${input}" to find where it is codified.`,
    );
  });

  it('is a whole law when a law without a section stands beside the name', () => {
    expect(guidanceFor('Unknown Act, Pub. L. 93-112')).toBe(
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 93–112" to list the sections it enacted, amended, or repealed.',
    );
  });

  it.each([
    'Unknown Act § 5',
    'Administrative Procedure Act § 10',
    'Clean Air Act',
    'Clean Air Act, section 111 of title 42',
  ])('is not handed over where the call would be refused: %s', (input) => {
    expect(guidanceFor(input)).toMatch(SEARCH);
  });

  it('leaves the other explanations as they are', () => {
    expect(guidanceFor('40 C.F.R. § 60.1')).toMatch(/^That is a regulation/);
    expect(guidanceFor('See 40 C.F.R. § 122.26')).toBe(
      'That is a regulation or Federal Register citation. This server covers the United States Code only.',
    );
    expect(guidanceFor('section 504')).toMatch(/^Add the title number/);
    expect(guidanceFor('Clean Air Act, 42 U.S.C. § 1983')).toMatch(
      /^"Clean Air Act" was set aside/,
    );
    expect(guidanceFor('See Clean Air Act § 111')).toBe(
      'That cites a section of an act. Call uscode_find_references with "Clean Air Act § 111" to find where it is codified.',
    );
    expect(guidanceFor('See Pub. L. 111-203')).toBe(
      'That is a law, not a provision of the Code. Call uscode_find_references with "Pub. L. 111–203" to list the sections it enacted, amended, or repealed.',
    );
    expect(guidanceFor('See Pub. L. 93-112, § 504')).toBe(
      'That cites a section of an act. Call uscode_find_references with "Pub. L. 93-112, § 504" to find where it is codified.',
    );
  });
});

describe('words of a citation that are quoted', () => {
  it.each([
    [
      "42 U.S.C. § 1983 advisory committee's note",
      '"advisory committee\'s" after 42 U.S.C. § 1983 could not be read.',
    ],
    [
      '42 U.S.C. § 1983 as the workers’ “guide” to X-rays',
      '"as the workers’ guide to X-rays" after 42 U.S.C. § 1983 could not be read.',
    ],
    ["the plaintiff's 42 U.S.C. § 1983", '"the plaintiff\'s" before 42 U.S.C. § 1983 could not'],
    [
      '42 U.S.C. § 1983: The Debtor’s duties',
      '"The Debtor’s duties" after 42 U.S.C. § 1983 is not',
    ],
    ["42 U.S.C. § 1983 (Veterans' Self-Help Act)", "(Veterans' Self-Help Act) was set aside."],
    ['Veterans’ Self-Help Act, 42 U.S.C. § 1983', '"Veterans’ Self-Help Act" was set aside.'],
  ])('keep their apostrophes and dashes in %s', (input, expected) => {
    expect(guidanceFor(input)).toContain(expected);
  });

  it('are those of the part that is refused, in several citations', () => {
    const input = "42 U.S.C. § 1983: The Debtor's duties; 42 U.S.C. § 1981 (Workers' Act)";
    const { results } = resolveCitations([input], lookup, 25);
    expect(results.map((result) => result.input)).toEqual([
      "42 U.S.C. § 1983: The Debtor's duties",
      "42 U.S.C. § 1981 (Workers' Act)",
    ]);
    expect(results[0]?.guidance).toContain('"The Debtor\'s duties" after 42 U.S.C. § 1983 is not');
    expect(results[1]?.guidance).toContain("(Workers' Act) was set aside.");
  });
});
