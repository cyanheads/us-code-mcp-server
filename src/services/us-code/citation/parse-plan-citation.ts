/**
 * @fileoverview Reads reorganization plans, with or without one of their sections.
 * @module services/us-code/citation/parse-plan-citation
 */

import {
  APPENDIX,
  CODE,
  leftover,
  MARK,
  readPath,
  readSmallNumber,
  SMALL_NUMBER,
} from './citation-grammar.js';
import { formatPath } from './format-citation.js';
import type { CitationReading } from './parsed-citation.js';
import { Scanner } from './scanner.js';
import { SECTION_NUMBER_SOURCE } from './section-number.js';

/** `5 U.S.C. App.`, which can stand before a plan, or after it behind a comma or in parentheses. */
const TITLE_5_APPENDIX = `5 ?${CODE},? ?${APPENDIX}`;
const PLAN = new RegExp(
  String.raw`(?:${TITLE_5_APPENDIX},? ?)?reorg(?:anization|\.)? ?plan (?:no\.? ?)?(${SMALL_NUMBER}) of (\d{4})(?!\d)`,
  'iuy',
);
const IN_APPENDIX = new RegExp(String.raw` \(${TITLE_5_APPENDIX}\)|, ?${TITLE_5_APPENDIX}$`, 'iuy');
const SECTION = new RegExp(`,? ?${MARK} ?(${SECTION_NUMBER_SOURCE})`, 'iuy');
const OF = / of (?:the )?/iuy;

function readSection(
  scanner: Scanner,
): { readonly number: string; readonly path: string[] } | undefined {
  const number = scanner.take(SECTION)?.[1];
  return number === undefined ? undefined : { number, path: readPath(scanner) };
}

/**
 * Reads `Reorganization Plan No. 3 of 1970`, `Reorg. Plan No. 3 of 1970, \u{a7} 2(a)`, or
 * `section 2 of Reorganization Plan No. 3 of 1970`. Undefined when the text names no plan.
 */
export function readPlanCitation(text: string): CitationReading | undefined {
  const scanner = new Scanner(text);
  let section = readSection(scanner);
  if (section && !scanner.take(OF)) return;
  const plan = scanner.take(PLAN);
  if (!plan) return;
  scanner.take(IN_APPENDIX);
  if (!section) {
    section = readSection(scanner);
    scanner.take(IN_APPENDIX);
  }
  const [, number = '', year = ''] = plan;
  if (!scanner.done) {
    const read = section ? `, \u{a7} ${section.number}${formatPath(section.path)}` : '';
    return leftover(scanner, `Reorganization Plan No. ${number} of ${year}${read}`);
  }
  return { kind: 'plan', number: readSmallNumber(number), year, ...(section && { section }) };
}
