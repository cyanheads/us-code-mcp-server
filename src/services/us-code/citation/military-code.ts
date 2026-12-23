/**
 * @fileoverview Articles of the Uniform Code of Military Justice, which 10 U.S.C. ch. 47 prints in
 * the headings of its sections.
 * @module services/us-code/citation/military-code
 */

/** `Art. 120. Rape and sexual assault generally`, or `Article 1. Definitions` on \u{a7} 801 alone. */
const ARTICLE_HEADING = /^Art(?:\.|icle) (\d{1,3}[a-z]?)\. /;

/** The article a section's heading prints: `120`, `6a`. The heading of a repealed one prints none. */
export function articleOf(heading: string): string | undefined {
  return ARTICLE_HEADING.exec(heading)?.[1];
}

/** The heading without the article: `Rape and sexual assault generally`. */
export function withoutArticle(heading: string): string {
  return heading.replace(ARTICLE_HEADING, '');
}
