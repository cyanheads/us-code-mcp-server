/**
 * @fileoverview Finds a section in the text of a reorganization plan. OLRC marks up none of them,
 * and prints each under a line of its own: `Sec. 2. Transfers`,
 * `Secs. 101\u{2013}105. [Repealed.]`.
 * @module services/us-code/citation/plan-section
 */

import { countUnmarked } from './printed-labels.js';
import { listNames } from './section-number.js';

const OPENS_SECTION =
  /^ *sec(?:tion)?s?\.? (\d+[A-Za-z]?(?:(?:, |\u{2013}| and | to )\d+[A-Za-z]?)*)\./gimu;

/** How many labels of a path a section prints, each inside the one before. Undefined without it. */
export function countInPlanSection(
  text: string,
  sectionNumber: string,
  path: readonly string[],
): number | undefined {
  const openings = [...text.matchAll(OPENS_SECTION)];
  const at = openings.findIndex(([, numbers = '']) => listNames(numbers, sectionNumber));
  const opening = openings[at];
  if (!opening) return;
  const words = text.slice(opening.index + opening[0].length, openings[at + 1]?.index);
  return countUnmarked(words, [], undefined, path);
}
