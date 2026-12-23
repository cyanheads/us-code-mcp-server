/**
 * @fileoverview The citation printed for a unit. Every form written here is read back by
 * `parseCitation` and resolves to a set of units that holds the one it was written for.
 * @module services/us-code/citation/format-citation
 */

import { REVISED_STATUTES } from '../schema.js';
import { type RuleSet, ruleNumberOf, ruleSetOf } from './court-rules.js';
import { type SectionNumbers, sectionNumbers } from './section-number.js';
import type { UnitAddress } from './unit-address.js';

const RULE_CITATION = {
  Admiralty: (rule) => `Fed. R. Civ. P. Supp. Rule ${rule} (Admiralty)`,
  App: (rule) => `Fed. R. App. P. ${rule}`,
  Bankr: (rule) => `Fed. R. Bankr. P. ${rule}`,
  Civil: (rule) => `Fed. R. Civ. P. ${rule}`,
  Crim: (rule) => `Fed. R. Crim. P. ${rule}`,
  Evid: (rule) => `Fed. R. Evid. ${rule}`,
  SocialSecurity: (rule) => `Fed. R. Civ. P. Supp. Rule ${rule} (Social Security)`,
} satisfies Record<RuleSet, (rule: string) => string>;

const MONTHS = [
  'Jan.',
  'Feb.',
  'Mar.',
  'Apr.',
  'May',
  'June',
  'July',
  'Aug.',
  'Sept.',
  'Oct.',
  'Nov.',
  'Dec.',
] as const;

/** `3`, `3, 4`, or `1 to 1j`, as OLRC prints them. */
export function formatSectionNumbers({ numbers, range }: SectionNumbers): string {
  return numbers.join(range ? ' to ' : ', ');
}

/** `18 U.S.C. App.` for `18a`, `42 U.S.C.` for `42`. */
export function formatCode(title: string): string {
  return title.endsWith('a') ? `${title.slice(0, -1)} U.S.C. App.` : `${title} U.S.C.`;
}

/** Citation of one section number, or of the list or range a placeholder covers. */
export function formatSection(title: string, section: SectionNumbers | string): string {
  if (typeof section === 'string') return `${formatCode(title)} \u{a7} ${section}`;
  const mark = section.numbers.length > 1 ? '\u{a7}\u{a7}' : '\u{a7}';
  return `${formatCode(title)} ${mark} ${formatSectionNumbers(section)}`;
}

/**
 * Citation of a range by its two ends: `5 U.S.C. §§ 551 to 559`, or `5 U.S.C. § 552(b)(1) to (b)(9)`
 * inside one section. A few ranges are printed with ends of two levels, `(a) to (c)(1)`, and those
 * are read back but not resolved.
 */
export function formatRange(title: string, first: string, last: string): string {
  const mark = last.startsWith('(') ? '\u{a7}' : '\u{a7}\u{a7}';
  return `${formatCode(title)} ${mark} ${first} to ${last}`;
}

/** A unit below a chapter. */
export interface ChapterPart {
  readonly kind: 'division' | 'part' | 'subchapter' | 'subpart';
  readonly number: string;
}

const PART_CITATION = {
  division: 'div.',
  part: 'pt.',
  subchapter: 'subch.',
  subpart: 'subpt.',
} satisfies Record<ChapterPart['kind'], string>;

/** `42 U.S.C. ch. 7, subch. XVIII, pt. A` */
export function formatChapter(
  title: string,
  chapter: string,
  below: readonly ChapterPart[] = [],
): string {
  const parts = below.map(({ kind, number }) => `${PART_CITATION[kind]} ${number}`);
  return [`${title} U.S.C. ch. ${chapter}`, ...parts].join(', ');
}

/** Citation of a rule, or of a list of rules of one set: `12(b)(6), 56(a)`. */
export function formatRule(set: RuleSet, rule: string): string {
  return RULE_CITATION[set](rule);
}

/** Citation of an article of the Uniform Code of Military Justice, or of a list of them. */
export function formatArticle(article: string): string {
  return `UCMJ art. ${article}`;
}

/** `(c)(3)` for the path `c/3`, and the empty string for no path. */
export function formatPath(path: readonly string[] | string): string {
  const labels = typeof path === 'string' ? path.split('/').filter(Boolean) : path;
  return labels.map((label) => `(${label})`).join('');
}

/**
 * Printed form of a law's key: `Pub. L. 117\u{2013}228` for `117-228`, `June 6, 1934, ch. 404` for
 * `1934-06-06/404`, and `R.S.` for the Revised Statutes.
 */
export function formatLaw(law: string): string {
  if (law === REVISED_STATUTES) return 'R.S.';
  const act = /^(\d{4})-(\d{2})-(\d{2})\/(.+)$/.exec(law);
  if (!act) return `Pub. L. ${law.replace('-', '\u{2013}')}`;
  const [, year, month, day, chapter] = act;
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}, ch. ${chapter}`;
}

/** `Pub. L. 93\u{2013}112, \u{a7} 504`, or `R.S. \u{a7} 1979`, which is printed without a comma. */
export function formatLawSection(law: string, section: string): string {
  const joint = law === REVISED_STATUTES ? ' ' : ', ';
  return `${formatLaw(law)}${joint}\u{a7} ${section}`;
}

/** Printed form of a law's key in the index. A few old acts are linked by their date alone. */
export function formatStoredLaw(law: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(law)
    ? formatLaw(`${law}/`).replace(/, ch\. $/, '')
    : formatLaw(law);
}

/**
 * Citation of a unit. Undefined for hierarchy units other than titles, appendices, and numbered
 * chapters, and for appendix placeholders that OLRC gives no identifier.
 */
export function formatCitation(unit: UnitAddress): string | undefined {
  const { ancestors, identifier, kind, title } = unit;
  switch (kind) {
    case 'section': {
      if (!identifier) return;
      const act = /\/pl\/(\d+)\/(\d+)\/s([^/]+)$/.exec(identifier);
      if (act) {
        return `Pub. L. ${act[1]}\u{2013}${act[2]}, \u{a7} ${act[3]} (${formatCode(title)})`;
      }
      const numbers = sectionNumbers(identifier);
      return numbers && formatSection(title, numbers);
    }
    case 'courtRule': {
      const set = ruleSetOf(unit);
      const rule = ruleNumberOf(identifier);
      return set && rule && formatRule(set, rule);
    }
    case 'reorganizationPlan': {
      const plan = /\/(\d{4})\/([^/]+)$/.exec(identifier ?? '');
      return plan ? `Reorganization Plan No. ${plan[2]} of ${plan[1]} (5 U.S.C. App.)` : undefined;
    }
    case 'chapter': {
      const chapter = /\/ch([^/]+)$/.exec(identifier ?? '')?.[1];
      return chapter && formatChapter(title, chapter);
    }
    case 'title':
    case 'appendix':
      // Court rules and appendix acts have titles of their own, inside the appendix.
      if (ancestors.length > 0) return;
      return title.endsWith('a') ? formatCode(title) : `Title ${title}`;
    default:
      return;
  }
}
