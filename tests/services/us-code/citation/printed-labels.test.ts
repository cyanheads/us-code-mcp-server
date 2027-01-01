/**
 * @fileoverview Tests for telling a label that a provision prints from one it cites. The sentences
 * are from the Code, shortened after the words that matter.
 * @module tests/services/us-code/citation/printed-labels.test
 */

import { describe, expect, it } from 'vitest';
import { countUnmarked, markedUnderPrinted } from '@/services/us-code/citation/printed-labels.js';
import { hasPath, select } from '@/services/us-code/citation/select-provision.js';
import { buildIndex, layOut } from '../../../helpers/citation-lookup.js';

const count = (text: string, ...labels: string[]): number =>
  countUnmarked(text, [], undefined, labels);

describe('a marked run under a printed paragraph', () => {
  it.each([
    ['(1) funds, (2) rebates, or (3) amounts otherwise owed, the creditor shall—', '3', 'A'],
    [
      '(3) violates this section or (4) fails to proceed, the court may punish counsel as follows:',
      '4',
      'A',
    ],
    ['(A) first; and (B) second; except that—', 'B', 'i'],
    ['The North Atlantic Treaty Organization (NATO) shall—', 'NATO', '1'],
    ['The report (2006), including—', '2006', '1'],
    ['The report (2006), including—', '2006', 'i'],
    ['Subject to (b), a creditor may accept or reject a plan:', 'b', 'A'],
    ['The module is 12-inch (300mm) and—', '300mm', 'A'],
    ['A plan (other than (A) one and (B) another) which shall include:', 'B', '1'],
    ['(A) a citizen, (B) a noncitizen, except—', 'B', '1'],
    ['Inasmuch as (A) one, (B) two, the Congress hereby finds that—', 'B', 'a'],
    ['When (A) one or (B) two applies—', 'B', 'i'],
    ['Whenever required for (1) costs or (2) services—', '2', 'A'],
    ['For the purpose (i) of checking, or (ii) of accounting—', 'ii', '1'],
    ['Except as (h), (i), and (q) provide otherwise, give notice of:', 'q', '1'],
    ['The court may order that a notice required by (a)(2), (3), or (6) be:', '6', 'A'],
    ['A period extended under (1) or (2) terminates on the later of:', '2', 'A'],
    ['A period described in (a) and (b) through—', 'b', 'A'],
    ['(i) to advise or (ii) to refrain, where in either case an object is—', 'ii', 'A'],
    ['(1) do this, or (2) do that, and such organization—', '2', 'A'],
    ['Except as provided in (2) and (3), the court may—', '3', 'A'],
    ['If, after a hearing on notice under (a), the court finds that—', 'a', '1'],
  ])('does not attach a run to another part of the lead-in: %s', (lead, label, child) => {
    const { text, outline } = layOut({ text: lead, parts: [child] });
    expect(markedUnderPrinted(text, outline, undefined, [label], [child])).toEqual([]);
  });
  it('uses the occurrence in the right run when paths repeat', () => {
    const { text, outline } = layOut({ text: '(1) agencies shall—', parts: ['A', 'B', 'A', 'B'] });
    expect(markedUnderPrinted(text, outline, undefined, ['1'], ['B'])).toEqual([1]);
  });
  it('keeps a numbered factor after a preposition', () => {
    const { text, outline } = layOut({
      text: 'Multiply (1) the years by (2) the highest of the following amounts:',
      parts: ['A'],
    });
    expect(markedUnderPrinted(text, outline, undefined, ['2'], ['A'])).toEqual([0]);
  });
  const { lookup, units } = buildIndex([
    {
      identifier: '/us/usc/t42/s1471',
      kind: 'section',
      heading: 'Assistance',
      body: {
        parts: [
          {
            label: 'a',
            heading: 'Assistance.',
            text: '(3) one, (4) aid under clauses (1), (2), or (3) which—',
            parts: ['A', { label: 'B', parts: ['i', 'I'] }],
          },
          { label: 'b', text: '(3) one. The court may—', parts: ['A'] },
          { label: 'c', text: '(3) one; (4) two—', parts: ['A'] },
        ],
      },
    },
  ]);
  const candidates = units.map((unit) => ({ unit, matchedBy: 'number' as const }));

  it.each([
    ['a', '3', 'A'],
    ['a', '4', 'B', 'ii'],
    ['a', '4', 'Z'],
    ['b', '3', 'A'],
    ['c', '3', 'A'],
  ])('does not invent a path under (%s)(%s)(%s)', (...path) => {
    expect(hasPath(lookup, candidates, path)).toBe(false);
  });
  it.each(['i', 'I'])('preserves the marked descendant (%s) and accepts the whole path', (last) => {
    const path = ['a', '4', 'B', last];
    expect(hasPath(lookup, candidates, path)).toBe(true);
    const result = select(lookup, candidates, path, '');
    expect(result.guidance).toEqual([
      `OLRC does not mark (4) separately. The text of (a) is returned; (4) is printed inside it. OLRC marks (B)(${last}) as /us/usc/t42/s1471/a/B/${last}.`,
    ]);
  });
});

describe('a label after a cross-reference', () => {
  it.each([
    // 42 U.S.C. 300e(a)
    ['which (1) provides services prescribed by subsection (b), and (2) is organized', '2'],
    // 2 U.S.C. 2083(a)
    ['consist of (1) amounts under subsection (d), (2) obligations under subsection (e), and', '2'],
    // 7 U.S.C. 136a-1(d)(6)
    ['if (A) progress within the time in paragraph (4)(B) or (B) the registrant has not', 'B'],
    // 12 U.S.C. 1701q(b)
    ['as (1) advances in accordance with subsection (c)(1), and (2) contracts for rental', '2'],
    // 42 U.S.C. 300aa-12(g)(1)
    ['excluding (A) any period under subsection (d)(3)(C) or (d)(3)(D), and (B) any days', 'B'],
    // 12 U.S.C. 1701x(c)(5)(A)(i)
    ['shall provide notice under clause (ii) to (I) any eligible homeowner', 'I'],
    // 18 U.S.C. 2101(b)
    ['the acts described in paragraph (1) of subsection (a) [^2] and (1) has traveled in', '1'],
    // 26 U.S.C. 906(b)
    ['[(4) , (5) Repealed. Pub. L. 115–97', '5'],
  ])('is printed when it opens words of its own: %s', (text, label) => {
    expect(count(text, label)).toBe(1);
  });

  it.each([
    ['as defined in paragraphs (1) and (2) of section 278g–3(a)', '2'],
    ['a report under paragraph (1), (2), or (3) shall', '2'],
    ['a report under paragraph (1), (2), or (3) shall', '3'],
    // 5 U.S.C. 5343(a)(3)
    ['subsections (c)(1)–(3) and (d) of this section, a lead agency', 'd'],
    // 12 U.S.C. 1843(j)(3)
    ['under subsection (c)(8) or (a)(2)(B) is required', 'a'],
    // 2 U.S.C. 644(c)
    ['under subsections (b)(1)(A), (b)(1)(B), and (b)(1)(E) of this section', 'b'],
    // 15 U.S.C. 638(tt)(1)(A)
    ['in subsection (o)(10), (y)(6)(C), (gg)(6), (jj)(6), and (mm)(6); and', 'gg'],
    // 42 U.S.C. 6295(ii)(2)
    ['are established under subsections (w) through (hh) on August 8, 2005', 'hh'],
    // 19 U.S.C. 2702(c)(4)
    ['as such terms are defined in paragraphs (9) and (4), respectively', '4'],
    ['described in subsection (a) (1) of this section', '1'],
  ])('is not printed when it goes on with the list: %s', (text, label) => {
    expect(count(text, label)).toBe(0);
  });
});

describe('a path without markup', () => {
  // 8 U.S.C. 1101(a)(15)(H)
  const H =
    'an alien (i) [(a) Repealed. Pub. L. 106–95] (b) subject to section 1182(j)(2) of this title, or (b1) who is entitled, or (c) who is coming; or (ii)(a) having a residence, or (b) having no intention; or (iii) having a residence';

  it.each([
    [['i', 'b'], 2],
    [['i', 'a'], 2],
    [['i', 'b1'], 2],
    [['ii', 'a'], 2],
    [['ii', 'b'], 2],
    [['i', 'z'], 1],
    [['iii', 'a'], 1],
    [['ii', 'c'], 1],
    [['i', 'ii'], 1],
    [['iv', 'a'], 0],
  ])('is followed label by label: %j', (path, printed) => {
    expect(count(H, ...path)).toBe(printed);
  });

  it('keeps a letter apart from the roman number that opens a run inside it', () => {
    expect(count('(h) a plan that (i) is approved, and (ii) is in effect', 'h', 'i')).toBe(2);
    expect(count('(a) a plan; (b) a report', 'a', 'b')).toBe(1);
  });
});
