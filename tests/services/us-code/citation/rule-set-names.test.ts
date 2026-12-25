/**
 * @fileoverview Tests for the names of the sets of federal rules: which set each means in front of a
 * rule and behind it, and which words make it a name of something else.
 * @module tests/services/us-code/citation/rule-set-names.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import type { ParsedCitation } from '@/services/us-code/citation/parsed-citation.js';

/** `Admiralty G/5`, `Admiralty G/5 E/4/f` for a list, or why the text is refused. */
function nameOf(parsed: ParsedCitation): string {
  switch (parsed.kind) {
    case 'rule':
      return `${parsed.set} ${[parsed.rule, ...parsed.path].join('/')}`;
    case 'rules':
      return `${parsed.set} ${parsed.items
        .map((item) =>
          item.kind === 'section' ? [item.number, ...item.path].join('/') : item.kind,
        )
        .join(' ')}`;
    case 'several':
      return parsed.parts.map(nameOf).join(' + ');
    case 'sections':
      return parsed.items
        .map((item) => `${parsed.title} ${item.kind === 'section' ? item.number : item.kind}`)
        .join(' ');
    case 'unparsed':
      return parsed.reason;
    default:
      return parsed.kind;
  }
}
const read = (input: string) => nameOf(parseCitation(input));

describe('a set that stands behind the rule', () => {
  it.each([
    ['Rule 6 of the Supplemental Rules', 'SocialSecurity 6'],
    ['Rule C of the Admiralty Rules', 'Admiralty C'],
    ['Rule 5 (Social Security)', 'SocialSecurity 5'],
    ['Rule C (Admiralty)', 'Admiralty C'],
    ['Rule 6 of the Supplemental Rules (Social Security)', 'SocialSecurity 6'],
    ['Rule G of the Supplemental Rules, Federal Rules of Civil Procedure', 'Admiralty G'],
    [
      'Rule C(6) of the Supplemental Rules for Certain Admiralty and Maritime Claims of the Federal Rules of Civil Procedure',
      'Admiralty C/6',
    ],
    ['Rule G of the Supplemental Rules Governing Asset Forfeiture Actions', 'Admiralty G'],
    ['Rule G of the Supplemental Rules for Civil Forfeiture Proceedings', 'Admiralty G'],
    ['Rule 6 of the Supplemental Rules for Social Security Cases', 'SocialSecurity 6'],
    ['Rule G of the Supplemental Rules, as amended', 'Admiralty G'],
    ['Rule G of the Federal Rules of Civil Procedure', 'Admiralty G'],
  ])('is read from %j', (input, expected) => {
    expect(read(input)).toBe(expected);
  });
});

describe('a set that stands in front of the rule', () => {
  it.each([
    ['Social Security 6', 'SocialSecurity 6'],
    ['Social Security Actions 6', 'SocialSecurity 6'],
    ['Admiralty C', 'Admiralty C'],
    ['Admiralty or Maritime Claims and Asset Forfeiture Actions C', 'Admiralty C'],
    ['Fed. R. Civ. P. Supp. G', 'Admiralty G'],
    ['Fed. R. Civ. P., Supp. R. 6', 'SocialSecurity 6'],
    ['Civil Supp. R. G', 'Admiralty G'],
    ['Supp. Adm. R. C', 'Admiralty C'],
    ['Supp.R. 6', 'SocialSecurity 6'],
    ['Fed.R.Civ.P. Supp.R. G(5)', 'Admiralty G/5'],
    ['Supp. R. (Social Security) 6', 'SocialSecurity 6'],
    ['Supplemental Rules for Certain Claims, Rule C', 'Admiralty C'],
    [
      'Supplemental Rules for Admiralty, Maritime Claims, and Asset Forfeiture, Rule C',
      'Admiralty C',
    ],
  ])('is read from %j', (input, expected) => {
    expect(read(input)).toBe(expected);
  });

  it.each([
    ['Fed. Supp. 5', 'unknown_form'],
    ['12 Fed. Supp. 5', 'unknown_form'],
    ['12 F. Supp. 2d 5', 'unknown_form'],
    ['F. Supp. R. C', 'unknown_form'],
    ['Local Admiralty Rule C', 'unknown_form'],
    ['Supplemental Local Rule C', 'unknown_form'],
    ['Supplemental Rules and Fed. R. Civ. P. 12', 'unknown_form'],
    ['Supplemental Rules, Fed. R. Civ. P. 12', 'unknown_form'],
    ['Civ. R. 12', 'unknown_form'],
    ['Evid. R. 702', 'unknown_form'],
    ['Crim. R. 11', 'unknown_form'],
    ['App. R. 4', 'unknown_form'],
    ['Cal. R. Civ. P. 12', 'unknown_form'],
    ['Tex. R. Evid. 702', 'unknown_form'],
    ['Fed. R. Civ. P. 5 (Social Security)', 'leftover'],
    ['Soc. Sec. R. 96-8p', 'unknown_form'],
    ['Soc. Sec. R. 96-8p, 42 U.S.C. § 405', '42 405'],
    ['Bankr. R. 3007-1, 11 U.S.C. § 502', '11 502'],
    ['Social Security 5, 42 U.S.C. § 405', '42 405'],
  ])('is not read from %j', (input, expected) => {
    expect(read(input)).toBe(expected);
  });
});

const FORFEITURE = 'Admiralty or Maritime Claims & Asset Forfeiture Actions';

describe('an ordinary name of the supplemental rules', () => {
  it.each([
    `Supplemental Rules for ${FORFEITURE}, Rule`,
    'Suppl. R.',
    "Supp'l R.",
    'Supp’l R.',
    'Fed. Supp. R.',
    'Federal Supplemental Rule',
    'the Supplemental Rules for Admiralty or Maritime Claims, Rule',
    'the Federal Supplemental Rules, Rule',
    'Supplemental Rules of Civil Procedure, Rule',
    'Supplemental Civil Rule',
    'Supp. Civ. R.',
    'Supplemental Rules to the Federal Rules of Civil Procedure, Rule',
    'Supplemental Federal Rules of Civil Procedure, Rule',
    'Supp. Rules for Certain Adm. & Mar. Cl., Rule',
    'Supp. R. Certain Adm. & Mar. Cl.',
    'F.R.Civ.P. Supp. R.',
    'Fed. R. Civ. P. Suppl. R.',
    'Fed. R. Civ. P., the Supp. R.',
    'Federal Rules of Civil Procedure: Supplemental Rule',
    'Fed.R.Civ.P.Supp.R.',
  ])('is read in front of a rule: %j', (name) => {
    expect(read(`${name} G`)).toBe('Admiralty G');
    expect(read(`${name} G(5)(a)`)).toBe('Admiralty G/5/a');
    expect(read(`${name} G(5) and E(4)(f)`)).toBe('Admiralty G/5 E/4/f');
    expect(read(`${name} G, 28 U.S.C. § 1331`)).toBe('Admiralty G + 28 1331');
    expect(read(`28 U.S.C. § 1331 and ${name} G`)).toBe('28 1331 + Admiralty G');
    expect(parseCitation(`See ${name} G`)).toMatchObject({ rule: 'G', setAside: { lead: 'See' } });
  });

  it.each([
    'Suppl. R. Soc. Sec.',
    'Fed. Supp. R. Soc. Sec.',
    "Supp'l Social Security Rule",
    'the Supplemental Rules for Social Security Actions, Rule',
    'Supplemental Rules for Social Security Actions Under 42 U.S.C. § 405(g), Rule',
    'Supplemental Rules for Social Security Actions Under Section 405(g), Rule',
    'F.R.Civ.P. Supp. R.',
  ])('is read in front of a numbered rule: %j', (name) => {
    expect(read(`${name} 6`)).toBe('SocialSecurity 6');
    expect(read(`${name} 6(b), 7`)).toBe('SocialSecurity 6/b 7');
    expect(read(`${name} 6; 42 U.S.C. § 405(g)`)).toBe('SocialSecurity 6 + 42 405');
  });

  it.each([
    `Rule G(5) of the Supplemental Rules for ${FORFEITURE}`,
    'Rule G(5), Suppl. R.',
    'Rule G(5) of the Federal Supplemental Rules',
    'Rule G(5) of the Supplemental Rules of Civil Procedure',
    'Rule G(5) (Supplemental Rules for Admiralty or Maritime Claims)',
    'Rule G(5) under the Supplemental Rules',
    'Supplemental Rule G(5) of the Federal Rules of Civil Procedure',
    'Supp. R. G(5) (Admiralty)',
    'Supp. R. G(5) (Admiralty and Maritime Claims)',
  ])('is read behind a rule: %j', (input) => {
    expect(read(input)).toBe('Admiralty G/5');
  });
});

describe('a name that says one supplemental set', () => {
  // The admiralty rules are A to G and the Social Security rules 1 to 8, so no rule has these.
  it.each([
    ['Admiralty Rule 5', 'Admiralty 5'],
    ['Admiralty Rule 54', 'Admiralty 54'],
    ['Supplemental Admiralty Rules, Rule 5', 'Admiralty 5'],
    ['Rule 5 of the Supplemental Rules for Admiralty or Maritime Claims', 'Admiralty 5'],
    ['Fed. R. Civ. P. Supp. Rule 5 (Admiralty)', 'Admiralty 5'],
    ['Rule 5 (Admiralty)', 'Admiralty 5'],
    ['Supp. R. Soc. Sec. C', 'SocialSecurity C'],
    ['Social Security Rule C', 'SocialSecurity C'],
    ['Rule C of the Supplemental Rules for Social Security Actions', 'SocialSecurity C'],
    ['Fed. R. Civ. P. Supp. Rule E (Social Security)', 'SocialSecurity E'],
    // One that says both, or neither, leaves it to the label.
    ['Supplemental Rules for Admiralty and Social Security Actions, Rule 5', 'SocialSecurity 5'],
    ['Supplemental Rules for Admiralty and Social Security Actions, Rule C', 'Admiralty C'],
  ])('never reads a rule of the other: %j', (input, expected) => {
    expect(read(input)).toBe(expected);
  });

  it('is refused beside a name that says the other', () => {
    expect(read('Supp. R. Soc. Sec. 5 (Admiralty)')).toBe('unknown_form');
    expect(read('Supplemental Admiralty Rule C (Social Security)')).toBe('unknown_form');
  });
});

describe('several rules, the last with a name behind it', () => {
  it.each([
    ['Social Security Rule 5 and Rule 4 of the FRCP', 'SocialSecurity 5 + Civil 4'],
    ['Supp. R. Soc. Sec. 5; Rule 41(b), Fed. R. Civ. P.', 'SocialSecurity 5 + Civil 41/b'],
    ['Supp. R. 5 and Rule 4 (FRCP)', 'SocialSecurity 5 + Civil 4'],
    // Without a word of its own the second is one of the same set.
    ['Supplemental Rules 5 and 6 of the Federal Rules of Civil Procedure', 'SocialSecurity 5 6'],
    ['Supplemental Rules B and C of the Federal Rules of Civil Procedure', 'Admiralty B C'],
    ['See, e.g., Rule 26(b)(1), Fed. R. Civ. P. and FRAP 4', 'Civil 26/b/1 + App 4'],
    ['See, e.g., Rule 26, Fed. R. Civ. P., and 28 U.S.C. § 1331', 'Civil 26 + 28 1331'],
    ['28 U.S.C. § 1331; see, e.g., Rule 26, Fed. R. Civ. P.', '28 1331 + Civil 26'],
  ])('are each read in their own set: %s', (input, expected) => {
    expect(read(input)).toBe(expected);
  });
});

describe('words that make a name one of something else', () => {
  it.each([
    'former',
    'prior',
    'old',
    'proposed',
    'draft',
    'superseded',
    'state',
    'local',
    'not',
    'California',
    'S.D.N.Y.',
  ])('refuse it in front, behind the rule or not: %s', (word) => {
    expect(read(`${word} Supp. R. G`)).toBe('unknown_form');
    expect(read(`${word} Suppl. R. G`)).toBe('unknown_form');
    expect(read(`the ${word} Supplemental Rules, Rule G`)).toBe('unknown_form');
    expect(read(`Rule G of the ${word} Supplemental Rules`)).toBe('unknown_form');
    expect(read(`Rule G (${word} Supp. R.)`)).toBe('unknown_form');
  });

  it.each([
    'Supplemental Rules of Evidence',
    'Supplemental Rules of Criminal Procedure',
    'Supplemental Rules of Appellate Procedure',
    'Supplemental Rules of Practice',
    'Supplemental Rules of Procedure',
    'Supplemental Rules for Civil Cases',
    'Supplemental Rules of the Eastern District of Louisiana',
    'Supplemental Rules of the Supreme Court',
    'Supp. Rules of the State of California',
    'Supplemental Security Rules',
    'Supplemental Rules as proposed',
    'Federal Rules of Practice',
  ])('refuse it behind the first ones, on both sides of a rule: %s', (name) => {
    for (const label of ['5', 'C']) {
      expect(read(`${name}, Rule ${label}`), label).toBe('unknown_form');
      expect(read(`Rule ${label} of the ${name}`), label).toBe('unknown_form');
      expect(read(`Rule ${label} (${name})`), label).toBe('unknown_form');
    }
  });

  it.each([
    'Fed. R. Crim. P. Supp. R. G',
    'Fed. R. Evid. Supp. R. C',
    'Fed. R. App. P. Supp. R. C',
    'Rule G of the Supplemental Rules (repealed)',
    'Rule C of the Supplemental Rules of the Federal Rules of Evidence',
    'Rule 702 (Supp.)',
    'the Fed. Supp. 5',
    'Fed. Supp. 2d 5',
    'Fed. Admiralty C',
    'Adm. R. C',
  ])('refuse %s', (input) => {
    expect(read(input)).toBe('unknown_form');
  });

  it('refuse a section with a name of the supplemental rules behind the bar', () => {
    expect(read('Fed. R. Civ. P. 5 | Suppl. Rules')).toBe('leftover');
    expect(read('Fed. R. Civ. P. 5 | Supp. Rules')).toBe('leftover');
    expect(read('Fed. R. Civ. P. 5 | US Law | LII')).toBe('Civil 5');
  });
});

describe('a common name of a numbered set', () => {
  it.each([
    ['Fed. R. Civ. Pro.', 'Civil'],
    ['Fed. R. Crim. Pro.', 'Crim'],
    ['Fed. R. App. Pro.', 'App'],
    ['Fed. R. Bankr. Pro.', 'Bankr'],
    ['F.R.Civ.P.', 'Civil'],
    ['F.R.Crim.P.', 'Crim'],
    ['F.R.App.P.', 'App'],
    ['F.R.Bankr.P.', 'Bankr'],
    ['F.R.Evid.', 'Evid'],
    ['Fed. R. Bank. P.', 'Bankr'],
    ['Bankr. R.', 'Bankr'],
    ['Bankr. Rule', 'Bankr'],
    ['the Fed. R. Evid.', 'Evid'],
    ['the Federal Rules of Evidence', 'Evid'],
    ['Federal Civil Rule', 'Civil'],
    ['Fed. Bankr. R.', 'Bankr'],
  ])('is read in front of a rule and behind it: %s', (name, set) => {
    expect(read(`${name} 11(b)`)).toBe(`${set} 11/b`);
    expect(read(`${name}, Rule 11(b)`)).toBe(`${set} 11/b`);
    expect(read(`Rule 11(b), ${name}`)).toBe(`${set} 11/b`);
    expect(read(`Rule 11(b) (${name})`)).toBe(`${set} 11/b`);
    expect(read(`${name} 11, 28 U.S.C. § 1331`)).toBe(`${set} 11 + 28 1331`);
    expect(read(`28 U.S.C. § 1331 and ${name} 11`)).toBe(`28 1331 + ${set} 11`);
  });

  it.each([
    ['Rule 702 (FRE)', 'Evid 702'],
    ['Rule 12(b)(6) (FRCP)', 'Civil 12/b/6'],
    ['Rule 12 of the Federal Rules of Civil Procedure (FRCP)', 'Civil 12'],
    ['Fed. R. Civ. P. 12 (FRCP)', 'Civil 12'],
    ['42 U.S.C. § 1983 and Rule 12(b)(6), Fed. R. Civ. P.', '42 1983 + Civil 12/b/6'],
  ])('is read from its initials in a parenthesis, and in a list: %s', (input, expected) => {
    expect(read(input)).toBe(expected);
  });

  it.each([
    ['Rule 4 (FRCP) and Rule 5 (FRAP)', 'Civil 4 + App 5'],
    ['Rule 11 (FRCP); Rule 11 (FRCrP)', 'Civil 11 + Crim 11'],
    ['Rule 702 (FRE), Rule 12(b)(6) (FRCP)', 'Evid 702 + Civil 12/b/6'],
    ['Rule 702 (FRE) & Rule 11 (Fed. R. Crim. P.)', 'Evid 702 + Crim 11'],
    ['FRAP 4 or Rule 702 (FRE)', 'App 4 + Evid 702'],
    ['Rules 401, 403 (FRE)', 'Evid 401 403'],
  ])('is read for the rules in front of its own parenthesis: %s', (input, expected) => {
    expect(read(input)).toBe(expected);
  });

  it.each([
    // The Federal Reserve Bank, the Federal Rules Decisions, and the Federal Rules Service.
    ['Fed. R. Bank 12', 'unknown_form'],
    ['12 F.R.D. 5', 'unknown_form'],
    ['F.R.D. 5', 'unknown_form'],
    ['Fed. R. Serv. 3d 12', 'unknown_form'],
    ['Fed. R. Evid. Serv. 702', 'unknown_form'],
    // Local rules for bankruptcy cases have the number of a federal rule and one of their own.
    ['Bankr. R. 3007-1', 'unknown_form'],
    ['Del. Bankr. R. 3007', 'unknown_form'],
    ['12 Bankr. 5', 'unknown_form'],
    ['Rule 702 of the Rules of Evidence', 'unknown_form'],
    ['Rule 12 of the Local Civil Rules', 'unknown_form'],
    ['Fed. R. Evid. 702 (FRCP)', 'leftover'],
  ])('is not read from %s', (input, expected) => {
    expect(read(input)).toBe(expected);
  });
});
