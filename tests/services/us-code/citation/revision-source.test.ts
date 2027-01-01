/**
 * @fileoverview Identifying the source of a revision in the Code column of a table.
 * @module tests/services/us-code/citation/revision-source.test
 */

import { expect, it } from 'vitest';
import { revisionSource } from '@/services/us-code/citation/revision-source.js';

it.each([
  ['40:276a(b) (1st par.).', '40', '276a', 'section'],
  ['40:276a–2.', '40', '276a', undefined],
  ['40:276a–2.', '40', '276a-2', 'section'],
  ['5 U.S.C. 181(a). / 5 U.S.C. 183.', '5', '183', 'section'],
  ['46 App.: 688(b).', '46 App.', '688', 'section'],
  ['31:75, 41:21.', '41', '21', 'section'],
  ['34 U.S.C. 555d, 34 U.S.C. 555e.', '34', '555e', 'section'],
  ['5 U.S.C. App. (IGA § 3) note', 'IGA', '3', 'note'],
  ['5 U.S.C. App. (IGA § 3)', 'IGA', '3', 'section'],
  ['5 U.S.C. App. (IGA Sec. 8L)', 'IGA', '8L', 'section'],
  [
    '5 U.S.C. 17 (as applicable to officers retired under 5 U.S.C. 1, 5 U.S.C. 2, and 5 U.S.C. 3).',
    '5',
    '2',
    undefined,
  ],
])('reads the source in %s', (cell, title, number, expected) => {
  const row = `| 30104 | ${cell} | Statutes at Large |`;
  expect(revisionSource(row, title, number)).toBe(expected);
});

it('does not count references in other columns or the explanation', () => {
  expect(
    revisionSource('| 40:490 | 31:492–1. | 40:490 |\nThe section mentions 40:490.', '40', '490'),
  ).toBeUndefined();
});

it.each([
  [
    'section 591 of title 12, U.S.C., 1940 ed., Banks and Banking (R.S. § 5208).',
    '12',
    '591',
    'section',
  ],
  ['subsections (a) and (b) of section 746, title 8, U.S.C., 1940 ed.', '8', '746', 'section'],
  [
    'sections 264(t), 982, and 1126 of title 12, and section 616(b) of title 15',
    '12',
    '982',
    'section',
  ],
  [
    'sections 264(t), 982, and 1126 of title 12, and section 616(b) of title 15',
    '12',
    '616',
    undefined,
  ],
  ['title 18, U.S.C., 1940 ed., § 145 and §§ 676, 682 of title 16, U.S.C.', '16', '682', 'section'],
  ['title 18, U.S.C., 1940 ed., § 145 and §§ 676, 682 of title 16, U.S.C.', '18', '682', undefined],
  ['title 28, U.S.C., 1940 ed., §§ 41(3) and 371 (3), (4)', '28', '4', undefined],
  ['title 28, U.S.C., 1940 ed., §§ 41(3) and 371 (3), (4)', '28', '371', 'section'],
  ['title 18, U.S.C., 1940 ed., §§ 56–59', '18', '59', 'section'],
  ['title 18, U.S.C., 1940 ed., §§ 420a–420e–1', '18', '420e-1', 'section'],
  ['section 1200, Art. 42(a), of Title 34, Navy.', '34', '1200', 'section'],
  ['sections 726–1 and 726a of title 18', '18', '726', undefined],
  ['sections 726–1 and 726a of title 18', '18', '726-1', 'section'],
  ['Title 35, U.S.C., 1946 ed., § 6 note', '35', '6', 'note'],
  ['44 U.S. Code, 1964 ed., §§ 391 (part), 393(a)', '44', '393', 'section'],
  ['44 U.S. Code 1964 ed., § 212 (part)', '44', '212', 'section'],
  ['44 U.S. Code, 1964 ed., Supp. III, § 170 [§ 276a]', '44', '276a', 'section'],
  ['U.S. Code, 1964 ed., § 49', '44', '49', undefined],
  ['section 641e of title 50, App. U.S.C.', '50 App.', '641e', 'section'],
  ['section 641e of title 50, App. U.S.C.', '50', '641e', undefined],
  [
    'title 28, U.S.C., 1940 ed., § 375 and District of Columbia Code, 1940 ed., § 11–301',
    '28',
    '11–301',
    undefined,
  ],
  ['section 591 of title 12. Compare section 592 of title 12.', '12', '592', undefined],
  ['title 28, U.S.C., 1940 ed., § 41 (see section 7 of title 12).', '12', '7', undefined],
])(
  'reads only explicit revision sources in Based on %s (%s:%s)',
  (source, title, number, expected) => {
    expect(revisionSource(`Based on ${source}`, title, number)).toBe(expected);
  },
);
