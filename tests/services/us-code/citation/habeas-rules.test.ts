/**
 * @fileoverview Tests for the rules that govern habeas corpus cases. The Code prints them in the
 * notes of 28 U.S.C. 2254 and 2255 and nowhere else, so a citation of one finds no unit.
 * @module tests/services/us-code/citation/habeas-rules.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { resolveCitations } from '@/services/us-code/citation/resolve-citation.js';
import { buildIndex, type FixtureUnit } from '../../../helpers/citation-lookup.js';

/** Notes as OLRC prints them: each rule closes the note on the one before it. */
const TITLE_28: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t28',
  num: '28',
  heading: 'JUDICIARY AND JUDICIAL PROCEDURE',
  units: [
    {
      kind: 'section',
      identifier: '/us/usc/t28/s2254',
      num: '2254',
      heading: 'State custody; remedies in Federal courts',
      body: { parts: ['a', 'b', 'c', 'd'] },
      notes: [
        { topic: 'amendments', text: '1996—Subsec. (b). Pub. L. 104–132, § 104(1), amended' },
        {
          topic: 'miscellaneous',
          text: 'Rule 3 sets out the procedures to be followed by the petitioner and the court in filing the petition.',
        },
        {
          topic: 'miscellaneous',
          text: 'Revised Rule 3(b) is new and is intended to parallel Federal Rule of Civil Procedure 5(e).\nRule 4. Preliminary Review; Serving the Petition and Order\nThe clerk must promptly forward the petition to a judge under the court’s assignment procedure.',
        },
        {
          topic: 'effectiveDateOfAmendment',
          text: 'Pub. L. 94–577, § 2(c), Oct. 21, 1976, 90 Stat. 2731, provided that:\nRule 9. Second or Successive Petitions\nBefore presenting a second or successive petition, the petitioner must obtain an order',
        },
      ],
    },
    {
      kind: 'section',
      identifier: '/us/usc/t28/s2255',
      num: '2255',
      heading: 'Federal custody; remedies on motion attacking sentence',
      notes: [
        {
          topic: 'miscellaneous',
          text: 'Rule 11 is intended to make clear that, although a § 2255 action is a continuation of the criminal case',
        },
        {
          topic: 'miscellaneous',
          text: '1976—Pub. L. 94–426 inserted “, and to the extent the district court has established standards”\nRule 11. Certificate of Appealability; Time to Appeal\n(a) Certificate of Appealability. The district court must issue or deny a certificate',
        },
      ],
    },
  ],
};
const { lookup } = buildIndex([TITLE_28]);

function answer(input: string) {
  const { results } = resolveCitations([input], lookup, 25);
  expect(results).toHaveLength(1);
  return results[0];
}

const placed = (section: string, name: string) =>
  `The Code prints the Rules Governing Section ${section} ${name} only in the notes of 28 U.S.C. § ${section}, under headings that do not name them.`;
const CASES = placed('2254', 'Cases');
const PROCEEDINGS = placed('2255', 'Proceedings');
const call = (section: string, ...notes: string[]) =>
  `call uscode_get_section with citations: ["28 U.S.C. § ${section}"], notes: [${notes.map((each) => `"${each}"`).join(', ')}].`;

describe('a habeas rule', () => {
  it.each([
    ['Rule 11 of the Rules Governing Section 2255 Proceedings', '2255', '11'],
    [
      'Rule 11(a) of the Rules Governing Section 2255 Proceedings for the United States District Courts',
      '2255',
      '11',
    ],
    ['Rule 4, Rules Governing Section 2254 Cases', '2254', '4'],
    [
      'Rule 4 of the Rules Governing § 2254 Cases in the United States District Courts',
      '2254',
      '4',
    ],
    ['Rules Governing § 2254 Cases, Rule 4', '2254', '4'],
    ['Rules Governing Habeas Corpus Cases Under Section 2254, Rule 4', '2254', '4'],
    ['28 U.S.C. § 2254 Rule 9', '2254', '9'],
    ['28 U.S.C. § 2254, Rule 9', '2254', '9'],
    ['28 U.S.C. § 2254 (Rule 9)', '2254', '9'],
    ['28 U.S.C. foll. § 2254, Rule 9', '2254', '9'],
    ['28 U.S.C. foll. § 2254 R. 9 (2018)', '2254', '9'],
    ['§ 2255 Rule 11', '2255', '11'],
    ['Habeas Rule 4', '2254', '4'],
    ['Habeas Corpus Rule 4(b)', '2254', '4'],
    ['28 U.S.C. foll. § 2254', '2254', undefined],
    ['28 U.S.C. following § 2255', '2255', undefined],
    ['28 U.S.C. § 2254 foll.', '2254', undefined],
    ['Rules Governing Section 2254 Cases', '2254', undefined],
    ['28 U.S.C. § 2254 (Rules Governing Section 2254 Cases)', '2254', undefined],
    ['Rule 4 of the Federal Rules Governing Section 2254 Cases', '2254', '4'],
    ['Habeas Rules Governing Section 2254 Cases, Rule 4', '2254', '4'],
    ['the U.S. Habeas Corpus Rules Governing Section 2254 Cases, Rule 4', '2254', '4'],
    ['Rule 4 of the United States Rules Governing Section 2254 Cases', '2254', '4'],
    ['Fed. R. Civ. P. Rules Governing Section 2254 Cases, Rule 4', '2254', '4'],
    ['Rule 4 (Rules Governing Section 2254 Cases)', '2254', '4'],
    ['Rule 4: Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4; Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4 - Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4 Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4 in the Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4 under the Rules Governing Section 2254 Cases', '2254', '4'],
    ['Rule 4(b) from the Rules Governing Section 2255 Proceedings', '2255', '4'],
    ['28 U.S.C. § 2254 Rules Governing Section 2254 Cases, Rule 4', '2254', '4'],
    ['Rule 4, 28 U.S.C. foll. § 2254 (Rules Governing Section 2254 Cases)', '2254', '4'],
    ['Rule 4, 28 U.S.C. § 2254 (Rules Governing Section 2254 Cases)', '2254', '4'],
    ['Rule 4, 28 U.S.C. foll. § 2254', '2254', '4'],
    ['Rules 4 and 9, 28 U.S.C. foll. § 2254', '2254', undefined],
    // Which of two is meant is not picked for the caller.
    ['Rules 4 and 9 of the Rules Governing Section 2254 Cases', '2254', undefined],
  ] as const)('is read from %s', (input, section, rule) => {
    const { input: _input, setAside: _setAside, ...reading } = parseCitation(input);
    expect(reading).toEqual({ kind: 'habeas_rule', section, ...(rule && { rule }) });
  });

  it.each([
    [
      'Rule 11 of the Rules Governing Section 2255 Proceedings',
      `${PROCEEDINGS} Rule 11 is in note 2: ${call('2255', '2')}`,
    ],
    ['28 U.S.C. § 2254 Rule 9', `${CASES} Rule 9 is in note 4: ${call('2254', '4')}`],
    // Notes 2 and 3 speak of Rule 3 and do not print it.
    [
      'Rule 3, Rules Governing Section 2254 Cases',
      `${CASES} No note prints a Rule 3. For the ones there are, ${call('2254', '3', '4')}`,
    ],
    ['28 U.S.C. foll. § 2254', `${CASES} To read them, ${call('2254', '3', '4')}`],
  ])('is not found, and gets the call that reads it: %s', (input, guidance) => {
    expect(answer(input)).toMatchObject({ outcome: 'not_found', units: [], guidance });
  });

  it.each([
    [
      'See Rule 11 of the Rules Governing Section 2255 Proceedings',
      `${PROCEEDINGS} Rule 11 is in note 2: ${call('2255', '2')} "See" was set aside. The text is current through the release point.`,
    ],
    [
      'See Rules Governing Section 2254 Cases, Rule 4',
      `${CASES} Rule 4 is in note 3: ${call('2254', '3')} "See" was set aside. The text is current through the release point.`,
    ],
    [
      'See 28 U.S.C. § 2254 Rule 9',
      `${CASES} Rule 9 is in note 4: ${call('2254', '4')} "See" was set aside. The text is current through the release point.`,
    ],
    [
      'See 28 U.S.C. foll. § 2254',
      `${CASES} To read them, ${call('2254', '3', '4')} "See" was set aside. The text is current through the release point.`,
    ],
  ])('reports a leading signal as set aside in %s', (input, guidance) => {
    expect(parseCitation(input)).toMatchObject({
      kind: 'habeas_rule',
      setAside: { etSeq: false, note: false, lead: 'See' },
    });
    expect(answer(input)).toMatchObject({ outcome: 'not_found', units: [], guidance });
  });

  it('gets a call that reads every note when none prints a rule', () => {
    const bare = buildIndex([
      {
        ...TITLE_28,
        units: [{ kind: 'section', identifier: '/us/usc/t28/s2254', num: '2254', heading: 'x' }],
      },
    ]);
    const { results } = resolveCitations(['Habeas Rule 4'], bare.lookup, 25);
    expect(results[0]?.guidance).toBe(
      `${CASES} To read them, call uscode_get_section with citations: ["28 U.S.C. § 2254"], detail: "full", notes: ["all"].`,
    );
  });
});

describe('what only looks like a habeas rule', () => {
  it.each([
    ['28 U.S.C. § 2254', 'found'],
    ['28 U.S.C. § 2254(d)', 'found'],
    ['28 U.S.C. § 2254 note', 'found'],
    ['28 U.S.C. §§ 2254, 2255', 'found'],
    ['28 U.S.C. § 2254 (AEDPA)', 'found'],
    ['10 U.S.C. § 2254 Rule 9', 'unparsed'],
    ['Fed. R. Civ. P. 4', 'not_found'],
    ['Rule 4', 'unparsed'],
    ['Rules Governing Section 2241 Cases', 'unparsed'],
    ['28 U.S.C. § 2254a Rule 9', 'unparsed'],
    ['former Rule 11 of the Rules Governing Section 2255 Proceedings', 'unparsed'],
    ['under Rules Governing Section 2254 Cases, Rule 4', 'unparsed'],
    ['not Rules Governing Section 2254 Cases', 'unparsed'],
    ['former Rules Governing Section 2254 Cases', 'unparsed'],
    ['former 28 U.S.C. § 2254 Rule 9', 'unparsed'],
    ['Rule 4, 28 U.S.C. § 2254', 'unparsed'],
    ['Rule 11 of the former Rules Governing Section 2255 Proceedings', 'unparsed'],
    ['Rule 11 of the proposed Rules Governing Section 2255 Proceedings', 'unparsed'],
    ['Rule 11 of the Local Rules Governing Section 2255 Proceedings', 'unparsed'],
    ['Rule 11 of the State Rules Governing Section 2255 Proceedings', 'unparsed'],
    ['Rule 11 (former Rules Governing Section 2255 Proceedings)', 'unparsed'],
    ['California Rules Governing Section 2254 Cases, Rule 4', 'unparsed'],
    ['former 28 U.S.C. § 2254 (Rules Governing Section 2254 Cases)', 'unparsed'],
  ])('is read as before: %s', (input, outcome) => {
    expect(parseCitation(input).kind).not.toBe('habeas_rule');
    expect(resolveCitations([input], lookup, 25).results[0]?.outcome).toBe(outcome);
  });
});
