/**
 * @fileoverview Tests for telling a label that a provision prints from one it cites. The sentences
 * are from the Code, shortened after the words that matter.
 * @module tests/services/us-code/citation/printed-labels.test
 */

import { describe, expect, it } from 'vitest';
import { countUnmarked } from '@/services/us-code/citation/printed-labels.js';

const count = (text: string, ...labels: string[]): number =>
  countUnmarked(text, [], undefined, labels);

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
