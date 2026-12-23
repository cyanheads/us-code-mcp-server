/**
 * @fileoverview Reads articles of the Uniform Code of Military Justice: `UCMJ art. 120(b)(1)`,
 * `Articles 133 and 134, UCMJ`. The Code's name is needed, because other laws have articles too.
 * @module services/us-code/citation/parse-article-citation
 */

import { CODE, CODE_CITATION, JOINT, leftover } from './citation-grammar.js';
import { formatArticle } from './format-citation.js';
import type { CitationReading } from './parsed-citation.js';
import { type ListGrammar, readList } from './read-list.js';
import { Scanner } from './scanner.js';

/** The name in full or as initials, or both: `Uniform Code of Military Justice (UCMJ)`. */
export const MILITARY_CODE = String.raw`(?:uniform code of military justice|u\.? ?c\.? ?m\.? ?j\.?)(?![a-z])(?:(?:, | \()u\.?c\.?m\.?j\.?\)?)?`;
export const ARTICLE_WORD = String.raw`(?:articles? |arts?\.? ?)`;

const NAME_BEFORE = new RegExp(`(?:the )?${MILITARY_CODE},? ?${ARTICLE_WORD}`, 'iuy');
const WORD = new RegExp(ARTICLE_WORD, 'iuy');
const NAME_AFTER = new RegExp(
  String.raw`(?:,? ?(?:of )?(?:the )?${MILITARY_CODE}| \(${MILITARY_CODE}\))`,
  'iuy',
);
const NAME_AS_LABEL = / \(u\.?c\.?m\.?j\.?\)/i;
const ARTICLES: ListGrammar = {
  cite: formatArticle,
  joint: new RegExp(`${JOINT}${ARTICLE_WORD}?`, 'iuy'),
  number: new RegExp(String.raw`(\d{1,3}[a-z]?)(?![0-9a-z]| ?${CODE})`, 'iuy'),
  takesRanges: false,
};

/**
 * Reads one article or a list of them. Undefined when the text names none, and when a citation of
 * the Code follows: in `Article 120, UCMJ, 10 U.S.C. \u{a7} 920` the article only introduces it.
 */
export function readArticleCitation(text: string): CitationReading | undefined {
  // In `Article 120 (UCMJ)` the name has the shape of a label.
  const scanner = new Scanner(text.replace(NAME_AS_LABEL, ', UCMJ'));
  const isNamed = scanner.take(NAME_BEFORE) !== undefined;
  if (!isNamed && !scanner.take(WORD)) return;
  const { items, last } = readList(scanner, ARTICLES);
  if (last === undefined || (!isNamed && !scanner.take(NAME_AFTER))) return;
  if (scanner.done) return { kind: 'articles', items };
  return CODE_CITATION.test(scanner.rest) ? undefined : leftover(scanner, last);
}
