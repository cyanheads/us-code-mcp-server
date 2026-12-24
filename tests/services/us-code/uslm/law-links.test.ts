/**
 * @fileoverview Tests for the laws that OLRC links, and the sections of them a provision names.
 * @module tests/services/us-code/uslm/law-links.test
 */

import { describe, expect, it } from 'vitest';
import {
  lawTarget,
  linkedProvision,
  provisionSections,
} from '@/services/us-code/uslm/law-links.js';

describe('lawTarget', () => {
  it.each([
    ['/us/pl/117/228', { law: '117-228' }],
    ['/us/pl/117/228/s1', { law: '117-228' }],
    ['/us/pl/114/328/dE/tLX/s5401/10', { law: '114-328' }],
    ['/us/act/1934-06-06/ch404', { law: '1934-06-06/404', date: '1934-06-06' }],
    ['/us/act/1938-06-25/ch675/s1002/a', { law: '1938-06-25/675', date: '1938-06-25' }],
    ['/us/act/1864-06-03', { law: '1864-06-03', date: '1864-06-03' }],
  ])('names the law of %s', (href, target) => {
    expect(lawTarget(href)).toEqual(target);
  });

  it.each([
    '/us/usc/t42/s1983',
    '/us/stat/136/2305',
    '/us/plx/117/228',
    '/us/pl/117',
    'https://www.govinfo.gov/us/pl/117/228',
    '#fn1',
    '',
  ])('is undefined for %j', (href) => {
    expect(lawTarget(href)).toBeUndefined();
  });
});

/** Reads a text whose link is between the brackets. */
function provisionIn(marked: string): string | undefined {
  const start = marked.indexOf('\u{27e6}');
  const end = marked.indexOf('\u{27e7}') - 1;
  return linkedProvision(marked.replace(/[\u{27e6}\u{27e7}]/gu, ''), { start, end });
}

describe('linkedProvision', () => {
  it.each([
    ['Pub. L. 107\u{2013}207, \u{a7} 2(b)', '\u{a7} 2(b)'],
    ['section 401(e) of Pub. L. 115\u{2013}141', 'section 401(e)'],
    ['Act June 25, 1948, ch. 646, \u{a7} 23', '\u{a7} 23'],
    ['Pub. L. 103\u{2013}465, title VII, \u{a7} 774(a)(2)', 'title VII, \u{a7} 774(a)(2)'],
    ['section 1 of the act Aug. 8, 1911, ch. 5', 'section 1'],
  ])('is the words of a link beside the law: %s', (words, provision) => {
    expect(linkedProvision(words, { start: 0, end: words.length })).toBe(provision);
  });

  it.each([
    // Headings of repealed sections, and notes on them.
    ['Repealed. ⟦July 1, 1944, ch. 373⟧, title XIII, § 1313, 58 Stat. 714', 'title XIII, § 1313'],
    [
      'Repealed. ⟦Aug. 13, 1946, ch. 957⟧, title XI, § 1131(14), (21), 60 Stat. 1036',
      'title XI, § 1131(14), (21)',
    ],
    [
      'Repealed. ⟦Pub. L. 87–195⟧, pt. III, § 642(a)(2), Sept. 4, 1961, 75 Stat. 460',
      'pt. III, § 642(a)(2)',
    ],
    [
      'reenacted by ⟦Pub. L. 113–287⟧, §§ 3, 4(a)(1), 7, Dec. 19, 2014, 128 Stat. 3094',
      '§§ 3, 4(a)(1), 7',
    ],
    [
      '⟦Pub. L. 117–81⟧, §§ 311(b)(1)(B), (C), 1081(a)(3), made similar',
      '§§ 311(b)(1)(B), (C), 1081(a)(3)',
    ],
    [
      '⟦Pub. L. 90–259⟧, §§ 101, 103, 104, and 201–207, established',
      '§§ 101, 103, 104, and 201–207',
    ],
    // Printed without its period once.
    ['as added ⟦July 16, 1953, ch. 195⟧, ch. VII, § 706(e), 67 Stat 158', 'ch. VII, § 706(e)'],
    // The link ends inside the list.
    ['⟦Pub. L. 107–71, § 138(b)⟧, (c), amended section', '§ 138(b), (c)'],
    ['see section 221(b) of ⟦Pub. L. 113–295⟧, set out', 'section 221(b)'],
    [
      'Amendment by section 102(e)(7), (8) of ⟦Pub. L. 98–369⟧ applicable',
      'section 102(e)(7), (8)',
    ],
    [
      'see section 529 [title I, § 101(c)(1)] of ⟦Pub. L. 101–509⟧, set',
      'section 529 [title I, § 101(c)(1)]',
    ],
    [
      'section 3 of title III of the ⟦act June 26, 1934, ch. 756⟧, 48 Stat.',
      'section 3 of title III',
    ],
    ['referred to in text, is title X of ⟦Pub. L. 111–203⟧, July 21, 2010', 'title X'],
    // A section that a law numbers in a bracket.
    ['A prior section, ⟦act Sept. 21, 1950, ch. 967⟧, § 2[24], as added', '§ 2[24]'],
    ['were transferred to section 2[8] of ⟦Pub. L. 85–536⟧, and are', 'section 2[8]'],
    ['means section 2[20(a)] of ⟦Pub. L. 85–536⟧, which is set out', 'section 2[20(a)]'],
    ['⟦Pub. L. 91–609⟧, §§ 114[115](c), 118(b), authorized', '§§ 114[115](c), 118(b)'],
    [
      '⟦Pub. L. 117–263⟧, div. B, title II, subch. V, § 504, enacted',
      'div. B, title II, subch. V, § 504',
    ],
    [
      '⟦Pub. L. 105–277⟧, div. G, subdiv. A, title XIII, § 1314(b), 112 Stat. 2681',
      'div. G, subdiv. A, title XIII, § 1314(b)',
    ],
    [
      '⟦act Oct. 14, 1940, ch. 876⟧, title I, subchap. III, § 301, 54 Stat. 1140',
      'title I, subchap. III, § 301',
    ],
    [
      '⟦Pub. L. 105–277⟧, subdivision A, chap. II, § 201, enacted',
      'subdivision A, chap. II, § 201',
    ],
    [
      'section 1314(b) of title XIII of subdiv. A of div. G of ⟦Pub. L. 105–277⟧, 112 Stat.',
      'section 1314(b) of title XIII of subdiv. A of div. G',
    ],
    [
      'section 301 of subchap. III of title I of the ⟦act Oct. 14, 1940, ch. 876⟧, 54 Stat.',
      'section 301 of subchap. III of title I',
    ],
  ])('is read beside a link that holds less: %s', (marked, provision) => {
    expect(provisionIn(marked)).toBe(provision);
  });

  it.each([
    'prior to the general amendment of ⟦Pub. L. 89–10⟧ by Pub. L. 103–382, title I',
    '⟦Pub. L. 101–70⟧, Aug. 3, 1989, 103 Stat. 180',
    '⟦Pub. L. 109–59⟧, see section 101(b) of Pub. L. 109–74',
    'under section 5 of this title and ⟦Pub. L. 109–59⟧, 119 Stat. 1144',
    '⟦Pub. L. 90–5⟧, 81 Stat. 4',
  ])('leaves out what belongs to something else: %s', (marked) => {
    expect(provisionIn(marked)).toBeUndefined();
  });

  it.each(['Pub. L. 117\u{2013}228', 'act July 30, 1947, ch. 388', 'section 5 of such Act'])(
    'is undefined when the link names no provision or no law: %s',
    (words) => {
      expect(linkedProvision(words, { start: 0, end: words.length })).toBeUndefined();
    },
  );
});

describe('provisionSections', () => {
  it.each([
    ['title IX, \u{a7}\u{a7} 922(b), (c), 929A', ',922,929a,'],
    ['section 401(e)', ',401,'],
    ['title XIX, \u{a7}\u{a7} 1901(b)(3)(K), 1906(b)(13)(A)', ',1901,1906,'],
    ['title I, \u{a7} 101[(a)] [title VIII, \u{a7} 809(a)]', ',101,809,'],
    ['title I, \u{a7} 103(d)(2)(B), title X, \u{a7} 1002(e)(4)', ',103,1002,'],
    ['\u{a7} 319F\u{2013}2', ',319f\u{2013}2,'],
    ['sections 3 and 4', ',3,4,'],
    ['\u{a7}\u{a7} 7, 7', ',7,'],
  ])('lists each section named once, in lower case: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it.each([
    ['\u{a7}\u{a7} 101\u{2013}105', ',101,102,103,104,105,'],
    ['\u{a7}\u{a7} 101 to 105, 109', ',101,102,103,104,105,109,'],
    ['sections 401 through 404', ',401,402,403,404,'],
    ['\u{a7}\u{a7} 31\u{2013}32', ',31,32,'],
    // The end of a range repeats a number of the list.
    ['\u{a7}\u{a7} 1\u{2013}3, 2, 5', ',1,2,3,5,'],
    // 7 U.S.C. § 1508: subdivisions stand at either end, and a range of them is no range of sections.
    [
      'title XII, \u{a7}\u{a7} 12003(b)\u{2013}12006(a), 12033(c)(2)(B)',
      ',12003,12004,12005,12006,12033,',
    ],
    ['\u{a7}\u{a7} 7201(a)\u{2013}(d), 7205', ',7201,7205,'],
    ['\u{a7}\u{a7} 7201(a) to (c), 7205', ',7201,7205,'],
    // A numbering of its own inside one section.
    ['section 529 [\u{a7}\u{a7} 1\u{2013}4]', ',529,1,2,3,4,'],
    ['\u{a7} 101(h) [title I, \u{a7}\u{a7} 1\u{2013}3]', ',101,1,2,3,'],
  ])('gives every whole number of a range: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it.each([
    ['sections 402 to 405A', ',402,403,404,405,405a,'],
    ['\u{a7}\u{a7} 1465\u{2013}1468B', ',1465,1466,1467,1468,1468b,'],
    ['\u{a7}\u{a7} 271\u{2013}271L', ',271,271l,'],
    ['sections 206A\u{2013}206C', ',206a,206c,'],
  ])('gives no number with a letter but the ends of a range: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it.each([
    // One section, whose number has a dash.
    ['\u{a7} 2811\u{2013}1', ',2811\u{2013}1,'],
    ['\u{a7} 101\u{2013}108', ',101\u{2013}108,'],
    ['\u{a7}\u{a7} 319F\u{2013}1, 319F\u{2013}2', ',319f\u{2013}1,319f\u{2013}2,'],
    ['\u{a7}\u{a7} 2A\u{2013}5, 7', ',2a\u{2013}5,7,'],
    // It falls, and a range does not.
    ['sections 105 to 101', ',105,101,'],
  ])('does not make a range of anything else: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it('keeps the two ends of a range that no law can have', () => {
    expect(provisionSections('\u{a7}\u{a7} 1\u{2013}1000')?.split(',')).toHaveLength(1002);
    expect(provisionSections('\u{a7}\u{a7} 5\u{2013}99999999999')).toBe(',5,99999999999,');
  });

  it.each([
    // The Federal Deposit Insurance Act and the Small Business Act.
    ['\u{a7} 2[8]', ',2,8,'],
    ['\u{a7} 2[11A]', ',2,11a,'],
    ['section 2 [8]', ',2,8,'],
    ['\u{a7} 2 [19, 21, 23, 33]', ',2,19,21,23,33,'],
    ['title I, \u{a7}\u{a7} 103, 114[115](c), 118(b)', ',103,114,115,118,'],
    ['\u{a7} 101(a) [title I, \u{a7} 121[7(b)(1)]]', ',101,121,7,'],
    ['title I, \u{a7} 121[2(2)\u{2013}(4)]', ',121,2,'],
    ['title IV, \u{a7} 4011 [4111]', ',4011,4111,'],
  ])('takes the number in a bracket behind a number for a section: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it.each([
    ['\u{a7} 101[(a)]', ',101,'],
    ['\u{a7} 1 [[div. A]', ',1,'],
    ['\u{a7} 101(a) [title IV, \u{a7} 4732]', ',101,4732,'],
    ['\u{a7} 1233(c)[(1)], 1235', ',1233,1235,'],
    ['\u{a7} 5 [5 U.S.C. 552], 7', ',5,7,'],
    ['\u{a7} 5(a) [6], 7', ',5,7,'],
    ['\u{a7} 5[^1], 7', ',5,7,'],
  ])('takes no other bracket for one: %s', (provision, sections) => {
    expect(provisionSections(provision)).toBe(sections);
  });

  it.each(['title XIX', 'div. A, title II'])('is undefined without a section: %s', (provision) => {
    expect(provisionSections(provision)).toBeUndefined();
  });
});
