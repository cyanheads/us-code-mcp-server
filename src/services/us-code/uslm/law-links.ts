/**
 * @fileoverview Reads which law a link names, and which provisions of it the printed words name.
 * @module services/us-code/uslm/law-links
 */

/** Printed section number of a law: `922`, `929A`, `319F–2`, `5.16`. */
const NUMBER = String.raw`\d+[A-Za-z]*(?:\.\d+[A-Za-z]*)?(?:\u{2013}\d+[A-Za-z]*)?`;
/** A label or a short remark in parentheses. */
export const PART = String.raw`\([^()]{1,12}\)`;
const SECTION_SIGN = /(?:\u{a7}+|\b[Ss]ections?) ?/gu;
const SECTION_ITEM = new RegExp(
  String.raw`(?:(${NUMBER})|\([^()]{0,40}\)|\[([^[\]]{0,40})\])`,
  'uy',
);
const SEPARATOR = / ?(?:(?:, |\u{2013}| )?(?:and |or |to |through |formerly )|, ?|\u{2013}| )?/uy;
const RANGE_SEPARATOR = /(?:\u{2013}|to |through )$/u;
const PLAIN_RANGE = /^(\d+)\u{2013}(\d+)$/u;
const DASHED_NUMBERS = /^(\d+)([a-z]*)\u{2013}(\d+)([a-z]*)$/u;
/** The words of a bracket that holds only section numbers: `8`, `7(b)(1)`, `19, 21, 23, 33`. */
const BRACKETED_NUMBERS = new RegExp(
  String.raw`^${NUMBER}(?:\u{2013}?${PART})*(?:, ${NUMBER}(?:${PART})*)*$`,
  'u',
);
/** Numbers between the ends of a range. OLRC prints none with more than 701. */
const WIDEST_RANGE = 1000;

/** How a month's name starts, as a law prints it. */
export const MONTH_PREFIX = '(?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sept?|Oct|Nov|Dec)';
const MONTH = String.raw`${MONTH_PREFIX}[a-z]*\.?`;
const PRINTED_LAW = new RegExp(
  String.raw`(?:Pub(?:lic|\.) ?L(?:aw|\.) (?:No\. )?|P\.L\. )\d+\u{2013}\d+|(?:[Aa]cts? (?:of )?)?${MONTH} \d{1,2}, ?\d{4}(?:, ch\. \w+)?`,
  'u',
);

/**
 * A section or a part of one, and in `2[8]` the number that a law gives it in a bracket. A number
 * before `Stat.` or `U.S.C.` is a volume or a title.
 */
const ITEM = String.raw`(?:${NUMBER}(?![\dA-Za-z]| Stat\b| U\.S\.C\.)(?:\[${NUMBER}(?:${PART})*\])?|${PART})(?:${PART})*`;
const ITEMS = String.raw`${ITEM}(?:(?:, (?:and |or )?| and | or | to | through |\u{2013})${ITEM})*`;
/** `title IV`, `div. B`, `subdiv. A`, `pt. III`, `subchap. III` */
export const LEVEL = String.raw`(?:[Ss]ub)?(?:[Dd]iv(?:ision|\.)|[Tt]itle|[Pp]art|[Pp]t\.|[Cc]h(?:apter|ap\.|\.)) [\dA-Z]+\b`;
/** What a law's name is followed by: `, title XIII, § 1313` */
const PROVISION_AFTER = new RegExp(
  String.raw`(?:, ${LEVEL})*(?:, (?:formerly )?\u{a7}+ ?${ITEMS})?`,
  'uy',
);
/** What stands before a law's name: `section 221(b) of `, `section 3 of title III of the ` */
const PROVISION_BEFORE = new RegExp(
  String.raw`(?:(?:\b[Ss]ections?|\u{a7}+) ?${ITEMS}(?: \[[^[\]]{1,60}\])?|\b${LEVEL})(?: of ${LEVEL})* of (?:the )?$`,
  'u',
);
/** Characters before a law in which its provision is looked for. */
const LOOK_BACK = 160;

/** A link to a public law or an act. */
export interface LawTarget {
  /** Day of an act, which is part of its name. */
  readonly date?: string;
  /**
   * `117-228`, or `1934-06-06/404` for an act. An act that OLRC links without a chapter is a date.
   */
  readonly law: string;
}

/** Reads `/us/pl/117/228/s1` or `/us/act/1934-06-06/ch404/s10`. Undefined for any other link. */
export function lawTarget(href: string): LawTarget | undefined {
  const law = /^\/us\/pl\/(\d+)\/(\d+)(?:\/|$)/.exec(href);
  if (law) return { law: `${Number(law[1])}-${Number(law[2])}` };
  const act = /^\/us\/act\/(\d{4}-\d{2}-\d{2})(?:\/ch([^/]+))?(?:\/|$)/.exec(href);
  const [, date, chapter] = act ?? [];
  if (!date) return;
  return { date, law: chapter ? `${date}/${chapter}` : date };
}

/** Where a printed law's own name stands in a link's words. */
export function findPrintedLaw(words: string): { end: number; start: number } | undefined {
  const match = PRINTED_LAW.exec(words);
  return match ? { start: match.index, end: match.index + match[0].length } : undefined;
}

/**
 * The provision that a text names with a linked law, as printed: `§ 2(b)` in `Pub. L. 107–207,
 * § 2(b)`, and `section 401(e)` in `section 401(e) of Pub. L. 115–141`. OLRC's link holds all of
 * that, only the law, or the law and the first of several sections.
 */
export function linkedProvision(
  text: string,
  link: { readonly end: number; readonly start: number },
): string | undefined {
  const law = findPrintedLaw(text.slice(link.start, link.end));
  if (!law) return;
  const [lawStart, lawEnd] = [link.start + law.start, link.start + law.end];
  const lead = text.slice(Math.max(0, lawStart - LOOK_BACK), lawStart);
  const before =
    law.start > 0 ? text.slice(link.start, lawStart) : (PROVISION_BEFORE.exec(lead)?.[0] ?? '');
  PROVISION_AFTER.lastIndex = lawEnd;
  PROVISION_AFTER.exec(text);
  const after = text.slice(lawEnd, Math.max(link.end, PROVISION_AFTER.lastIndex));
  const parts = [before.replace(/ of (?:the )?$/, '').trim(), trimProvision(after)];
  return parts.filter(Boolean).join(' ') || undefined;
}

/** Drops the punctuation and joining words around a provision. */
export function trimProvision(words: string): string {
  let text = words.replace(/^[\s,;.]+/, '').replace(/[\s,;.]+$/, '');
  text = text.replace(/(?:(?:^|,? )(?:and|as|by|formerly))+$/, '').replace(/[\s,;.]+$/, '');
  const opened = text.split('(').length - text.split(')').length;
  return opened < 0 && text.endsWith(')') ? text.slice(0, opened).replace(/[\s,;.]+$/, '') : text;
}

/**
 * The two ends of `922–929`, when they rise. Where it stands alone, `3114–3116` may also be the
 * number of one section.
 */
export function risingRange(number: string): readonly [string, string] | undefined {
  const [, from, to] = PLAIN_RANGE.exec(number) ?? [];
  return from && to && Number(from) < Number(to) ? [from, to] : undefined;
}

/**
 * The two ends of a range in a list of sections. `1465–1470b` is one as well. `319f–2` and
 * `2a–5` can each be the number of one section.
 */
function listedRange(number: string): readonly [string, string] | undefined {
  const [, low = '', letters = '', high = '', closing = ''] = DASHED_NUMBERS.exec(number) ?? [];
  if (letters && !closing) return;
  const rises = Number(low) < Number(high) || (low === high && letters < closing);
  return rises ? [low + letters, high + closing] : undefined;
}

/**
 * Adds the ends of a range and the whole numbers between them. Whether a law has a `103A` in there
 * only the law can tell.
 */
function addRange(numbers: Set<string>, from: string, to: string): void {
  const [low, high] = [Number.parseInt(from, 10), Number.parseInt(to, 10)];
  numbers.add(from);
  if (high - low <= WIDEST_RANGE) {
    for (let number = low + 1; number <= high; number++) numbers.add(String(number));
  }
  numbers.add(to);
}

/**
 * Section numbers in a provision, lower-case, each between commas: `,922,929a,` for `title IX,
 * §§ 922(b), (c), 929A`. Of a range, its ends and every whole number between them. In
 * `§ 2[8]` the bracket holds the number that the law gives the section, and both count.
 */
export function provisionSections(provision: string): string | undefined {
  const numbers = new Set<string>();
  for (const sign of provision.matchAll(SECTION_SIGN)) {
    const plural = /\u{a7}\u{a7}|s ?$/u.test(sign[0]);
    let at = sign.index + sign[0].length;
    let last = '';
    let followsNumber = false;
    let isRange = false;
    for (;;) {
      SECTION_ITEM.lastIndex = at;
      const item = SECTION_ITEM.exec(provision);
      if (!item) break;
      const number = item[1]?.toLowerCase();
      const bracket = item[2] ?? '';
      if (number) {
        const range = plural ? listedRange(number) : undefined;
        if (range) addRange(numbers, ...range);
        else if (isRange && last) addRange(numbers, last, number);
        else numbers.add(number);
        last = range?.[1] ?? number;
      } else if (followsNumber && BRACKETED_NUMBERS.test(bracket)) {
        for (const inner of bracket.replace(/\u{2013}?\([^()]*\)/gu, '').split(', ')) {
          numbers.add(inner.toLowerCase());
        }
      }
      followsNumber = number !== undefined;
      SEPARATOR.lastIndex = SECTION_ITEM.lastIndex;
      isRange = RANGE_SEPARATOR.test(SEPARATOR.exec(provision)?.[0] ?? '');
      at = Math.max(SEPARATOR.lastIndex, SECTION_ITEM.lastIndex);
    }
  }
  return numbers.size > 0 ? `,${[...numbers].join(',')},` : undefined;
}
