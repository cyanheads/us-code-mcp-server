/**
 * @fileoverview Tests for the citations of the Revised Statutes that a text makes in words. Every
 * form is one that OLRC prints.
 * @module tests/services/us-code/uslm/revised-statutes.test
 */

import { describe, expect, it } from 'vitest';
import { readRevisedStatutes } from '@/services/us-code/uslm/revised-statutes.js';
import { countWork } from '../../../helpers/work-meter.js';

/** Citations as `<provision> -> <sections>`. */
const cited = (text: string): string[] =>
  readRevisedStatutes(text).map(({ provision, sections }) => `${provision} -> ${sections ?? ''}`);

describe('a section after the name', () => {
  it.each([
    ['all the provisions and penalties of R.S. § 3324, relating to', '§ 3324 -> ,3324,'],
    ['| 1 | R.S., § 1 | 1 |', '§ 1 -> ,1,'],
    ['34:399d. | R.S. 1256 (1st sentence). |', 'R.S. 1256 -> ,1256,'],
    ['This section is based on R. S. 4887 (first par.)', 'R. S. 4887 -> ,4887,'],
    ['Section, R.S. § 5191 (part); acts Dec. 23, 1913', '§ 5191 (part) -> ,5191,'],
    ['R.S. § 3679(b), (d)(2)(last sentence)', '§ 3679(b), (d)(2) -> ,3679,'],
    ['R.S. § 1977A, as added', '§ 1977A -> ,1977a,'],
    [
      'R.S. §§ 2876, 2877, 2888 and 2889. All',
      '§§ 2876, 2877, 2888 and 2889 -> ,2876,2877,2888,2889,',
    ],
    ['in R.S. §§ 2905–2907, and 2952, prior', '§§ 2905–2907, and 2952 -> ,2905,2906,2907,2952,'],
    ['consisted of R.S. §§ 158 to 161. For', '§§ 158 to 161 -> ,158,159,160,161,'],
    ['amended (R.S. 2318–2320; 30 U.S.C. 21', 'R.S. 2318–2320 -> ,2318,2319,2320,'],
    ['R.S. §§ 203 (first clause), 1794 | 42', '§§ 203 (first clause), 1794 -> ,203,1794,'],
    ['(formerly Rev. Stat. § 941). The', '§ 941 -> ,941,'],
    ['(Rev. Stat. 3648, as amended; 31 U.S.C. 529)', 'Rev. Stat. 3648 -> ,3648,'],
    [
      'in Rev. Stat. Title LXI, §§ 4972 to 4974, were',
      'Title LXI, §§ 4972 to 4974 -> ,4972,4973,4974,',
    ],
    ['pursuant to Revised Statute 2477 ([former]', 'Revised Statute 2477 -> ,2477,'],
    ['“Revised Statutes 3679, as amended (31 U.S.C. 665)”', 'Revised Statutes 3679 -> ,3679,'],
    ['July 1, 1966, Revised Statutes §§ 863 to 865, as', '§§ 863 to 865 -> ,863,864,865,'],
    ['by Revised Statutes sections 377 and 379 (based', 'sections 377 and 379 -> ,377,379,'],
    ['for “Revised Statutes, section 1757 (5 U.S.C. 16)”', 'section 1757 -> ,1757,'],
    ['| “Revised Statutes | Section 2238. |', 'Section 2238 -> ,2238,'],
  ])('is read from %s', (text, citation) => {
    expect(cited(text)).toEqual([citation]);
  });

  it('is not taken from what a parenthesis in the list cites', () => {
    expect(
      cited(
        'R.S. §§ 2776 (as amended by act June 26, 1884, ch. 121, § 29, 23 Stat. 59), 2777–2779, and 2783, all',
      ),
    ).toEqual([
      '§§ 2776 (as amended by act June 26, 1884, ch. 121, § 29, 23 Stat. 59), 2777–2779, and 2783 -> ,2776,2777,2778,2779,2783,',
    ]);
    expect(cited('repeal of R.S. § 3683 (31 U.S.C. 675), 2 of')).toEqual(['§ 3683 -> ,3683,']);
  });

  it('leaves the volume or the title that comes next', () => {
    expect(cited('R.S. § 43, 17 Stat. 5, and R.S. § 5209, 12 U.S.C. 592')).toEqual([
      '§ 43 -> ,43,',
      '§ 5209 -> ,5209,',
    ]);
  });
});

describe('a section before the name', () => {
  it.each([
    ['under section 1977 of the Revised Statutes, or', 'section 1977 -> ,1977,'],
    ['Sections 1977 and 1977A of the Revised Statutes,', 'Sections 1977 and 1977A -> ,1977,1977a,'],
    [
      'sections 4067 through 4070 of the Revised Statutes of the United States',
      'sections 4067 through 4070 -> ,4067,4068,4069,4070,',
    ],
    ['of title 40 and section 1136 [^1] of the Revised Statutes', 'section 1136 [^1] -> ,1136,'],
    ['section 5239(a) or (b) of the Revised Statutes', 'section 5239(a) or (b) -> ,5239,'],
    ['section 5 of title LXII of the Revised Statutes', 'section 5 of title LXII -> ,5,'],
    ['section 1993 of the United States Revised Statutes', 'section 1993 -> ,1993,'],
    ['section 12 of the Revised Statutes of 1878', 'section 12 -> ,12,'],
    ['for “section 3709, Revised Statutes” on', 'section 3709 -> ,3709,'],
    ['for “205 of the Revised Statutes” in', '205 of the Revised Statutes -> ,205,'],
    [
      'section 3648 (31 U.S.C., sec. 529) of the Revised Statutes',
      'section 3648 (31 U.S.C., sec. 529) -> ,3648,',
    ],
    [
      'sections 1136 [10 U.S.C. 4774, 9774] and 3734 [40 U.S.C. 259] of the Revised Statutes',
      'sections 1136 [10 U.S.C. 4774, 9774] and 3734 [40 U.S.C. 259] -> ,1136,3734,',
    ],
    [
      'sections 3015 to 3017, inclusive, and 3049 to 3050, inclusive, of the Revised Statutes',
      'sections 3015 to 3017, inclusive, and 3049 to 3050, inclusive -> ,3015,3016,3017,3049,3050,',
    ],
    ['section 1812 of the Revised Statues [sic]', 'section 1812 -> ,1812,'],
  ])('is read from %s', (text, citation) => {
    expect(cited(text)).toEqual([citation]);
  });

  it.each([
    ['section forty-seven', ',47,'],
    ['section eight hundred and eighty-eight [^1]', ',888,'],
    ['section forty-six hundred and six', ',4606,'],
    ['section sixteen', ',16,'],
    [
      'sections fifty-three hundred and ninety-two and fifty-three hundred ninety-three',
      ',5392,5393,',
    ],
    ['sections forty-one hundred and ninety-eight,[^1] and forty-two hundred [^1]', ',4198,4200,'],
  ])('is read in words: %s', (words, sections) => {
    expect(cited(`under ${words} of the Revised Statutes`)).toEqual([`${words} -> ${sections}`]);
  });

  it('starts where its first word stands', () => {
    const text = 'Act of 1871, section 1979 of the Revised Statutes, and R.S. § 1980.';
    expect(readRevisedStatutes(text).map(({ at }) => text.slice(at, at + 9))).toEqual([
      'section 1',
      'R.S. § 19',
    ]);
  });
});

describe('a title', () => {
  it.each([
    ['under title 62 of the Revised Statutes may', 'title 62'],
    ['probably means title LXII of the Revised Statutes', 'title LXII'],
    ['chapter 4 of title 62 of the Revised Statutes', 'chapter 4 of title 62'],
    ['the provisions of titles 13, 24, and 70 of the Revised Statutes', 'titles 13, 24, and 70'],
    ['Title sixty-five of the Revised Statutes', 'Title sixty-five'],
  ])('is a citation without a section: %s', (text, provision) => {
    expect(readRevisedStatutes(text)).toEqual([{ at: text.search(/chapter|title/i), provision }]);
  });
});

describe('what is no citation of the Revised Statutes', () => {
  it.each([
    // Codes of the states.
    'the Hawaii Prepaid Health Care Act (Haw. Rev. Stat. §§ 393–1 through 393–51)',
    'Colo. Rev. Stat. § 18–1–101 and Mo. Rev. Stat. § 563',
    'Colo.R.S. § 52, Ill.Rev.Stat. 1973, ch. 110A, and 17 A.R.S. § 5',
    'and in Oregon R.S. 1963, § 41.360(34)',
    'under O.R.S. 407 or La. R.S. 14:30',
    'section 5 of title 10 of the Maine Revised Statutes',
    'Nevada Revised Statutes § 41',
    'section 5 of the Revised Statutes of Missouri',
    'section 5 of the Revised Statutes of the District of Columbia',
    '(R.S.D.C., § 752, 18 Stat. pt. II, 90)',
    'R.S. 1963, § 41 and R.S. 1973, ch. 110',
    'R.S. § 48.105, R.S. 14:30, and R.S. § 18–1–101',
    // Another part of the sentence.
    'under the Revised Statutes, section 5 of this Act applies',
    'repealed the Revised Statutes 30 days after enactment',
    'under section 500 of title 10, Revised Statutes and Statutes at Large',
    'section 5 of this title, the Revised Statutes, and',
    // No section and no title.
    'sections or parts thereof of the Revised Statutes covering provisions',
    '| U.S. Code | Revised Statutes and / Statutes at Large |',
    'see I.R.S. Notice 2007–30',
  ])('%s', (text) => {
    expect(cited(text)).toEqual([]);
  });

  it('is not the number before the short name', () => {
    expect(cited('Section 61, R.S. 2032, related to continuation')).toEqual([
      'R.S. 2032 -> ,2032,',
    ]);
  });

  it('is not a state that ends the sentence before', () => {
    expect(cited('lands in Louisiana. R.S. § 2225 derived from')).toEqual(['§ 2225 -> ,2225,']);
  });
});

describe('a long text', () => {
  const run = (piece: string, size: number) =>
    piece.repeat(Math.ceil(size / piece.length)).slice(0, size);

  it.each([
    ['names', '', 'R.S. '],
    ['names behind a comma', '', 'Revised Statutes, '],
    ['citations', '', 'R.S. § 5, '],
    ['one list', 'R.S. §§ 5', ', 5'],
    ['one list before the name', 'sections 5', ', 5'],
    ['one number', 'R.S. § ', '1'],
    ['opened parentheses', 'R.S. § 5', '('],
    ['closed parentheses', 'R.S. § 5', '(a)'],
    ['parentheses with spaces', 'section 5', ' (a)'],
    ['opened brackets', 'section 5', ' ['],
    ['marks', 'R.S. ', '§'],
    ['sections before names', '', 'section 5 of the Revised Statutes'],
    ['numbers in words', 'section ', 'forty-one hundred and '],
    ['levels', 'Rev. Stat. ', 'title LXI, '],
    ['spaces', 'R.S.', ' '],
    ['line breaks', 'R.S. § 5', '\n'],
    ['letters', '', 'R'],
    ['states', '', 'New York R.S. § 5 '],
  ])('takes work in proportion to its length: %s', (_what, opening, piece) => {
    const work = (size: number) => {
      const text = `${opening}${run(piece, size)} of the Revised Statutes`;
      return countWork(() => readRevisedStatutes(text));
    };
    expect(work(20_000) / work(5_000)).toBeLessThan(4.4);
  });

  it.each([
    ['one list', 'R.S. §§ 5', ', 5'],
    ['citations', '', 'R.S. § 5, '],
    ['closed parentheses', 'R.S. § 5', '(a)'],
    ['sections before names', '', 'section 5 of the Revised Statutes. '],
  ])('is read to 320,000 characters: %s', (_what, opening, piece) => {
    expect(readRevisedStatutes(opening + run(piece, 320_000))[0]?.sections).toBe(',5,');
  });
});
