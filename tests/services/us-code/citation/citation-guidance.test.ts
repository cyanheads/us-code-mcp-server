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
  references: { '41:5': 138, '41:6': 1 },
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
    'The citation points to a note under this section. Notes are listed; pass notes with a topic or number to read one.';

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

  it('is reported beside what else there is to say', () => {
    expect(guidanceFor('42 U.S.C. § 1983(a) (2018)')).toBe(
      '42 U.S.C. § 1983 has no labelled parts and does not print (a). (2018) was set aside. The text is current through the release point.',
    );
  });

  it('is a matter of the last provision of a list when it is a note', () => {
    const { results } = resolveCitations(['42 U.S.C. §§ 1981, 1983 note'], lookup, 25);
    expect(results.map(({ guidance }) => guidance)).toEqual([undefined, NOTE]);
  });
});

describe('a string that is not read', () => {
  it.each([
    [
      '5 U.S.C. § 552(b)(6), (7)(C)',
      '"(7)(C)" after 5 U.S.C. § 552(b)(6) could not be read. Send each provision as its own citation.',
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
      'That is a law, not a provision of the Code. Call uscode_find_references with "Public Law 111\u{2013}203" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'Act of June 6, 1934, ch. 404',
      'That is a law, not a provision of the Code. Call uscode_find_references with "Act of June 6, 1934, ch. 404" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'title IX of Pub. L. 92-318',
      'That is a law, not a provision of the Code. Call uscode_find_references with "title IX of Pub. L. 92\u{2013}318" to list the sections it enacted, amended, or repealed.',
    ],
    [
      'Respect for Marriage Act',
      'Not read as a citation. To find a law by name, call uscode_search_sections with in: "names"; for a section of that law, then call uscode_find_references with its law value and the section, for example "Pub. L. 93-112, § 504". To search by words, use in: "text".',
    ],
  ])('is told apart by what it looks like: %s', (input, guidance) => {
    expect(guidanceFor(input)).toBe(guidance);
  });
});
