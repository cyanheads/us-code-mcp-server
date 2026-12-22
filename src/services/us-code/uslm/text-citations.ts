/**
 * @fileoverview Reads section citations out of the wording, where OLRC did not link them. OLRC
 * links most citations, but nearly none within title 26 and few lists.
 *
 * Every pattern here is anchored on a word or number and runs forward from it, so the work is
 * linear in the length of the text.
 * @module services/us-code/uslm/text-citations
 */

/** A citation read from the wording. */
export interface TextCitation {
  /** Offset of the number, or of the word `section` before the first one of a list. */
  readonly at: number;
  /** Section number, dashes as U+2013. */
  readonly number: string;
  /** Subdivision: `c/3`, or empty. */
  readonly path: string;
  readonly title: string;
}

/** What decides how a text's citations are read. */
export interface CitationContext {
  /** Whether a bare `section 6013` means a section of the same title. */
  readonly bareMeansSameTitle: boolean;
  /** Stretches that OLRC linked, in any order. */
  readonly links: readonly { readonly end: number; readonly start: number }[];
  /**
   * Whether `of this title` in a quotation means a title of the quoted act. It does in every note
   * but those that quote the Code itself.
   */
  readonly quotesOtherActs: boolean;
  /** Title the text is in. */
  readonly title: string;
}

/**
 * `6013`, `1395w–4`, or a range such as `3114–3116`. A decimal (`section 27.952`) is a regulation.
 */
const NUMBER = String.raw`\d{1,6}[A-Za-z]{0,5}(?:[\u{2013}-]\d{1,6}[A-Za-z]{0,2})?(?![0-9A-Za-z]|\.\d)`;
const PATH = String.raw`(?: ?\([0-9A-Za-z]{1,6}\))*`;
const LIST_START = /\b[Ss]ections? (?=\d)/g;
/**
 * The rest of a range of subdivisions, which counts as its first one: the `–(3)` of `(b)(1)–(3)`.
 */
const PATH_RANGE = String.raw`(?:[\u{2013}-]\([0-9A-Za-z]{1,6}\))?`;
const LIST_ITEM = new RegExp(`(${NUMBER})(${PATH})${PATH_RANGE}`, 'uy');
/** A further subdivision of the section before: the `(b)` of `section 401(a) and (b)`. */
const PATH_ITEM = new RegExp(String.raw`\([0-9A-Za-z]{1,6}\)${PATH}${PATH_RANGE}`, 'uy');
/** Footnote calls stand between a number and the words that go with it. */
const CALLS = String.raw`(?: ?(?:\[\^\w+\]|\^\d+))*`;
const SEPARATOR = new RegExp(`${CALLS},${CALLS} (?:(and|or) )?|${CALLS} (and|or|through|to) `, 'y');
/** The parts a section can be placed in before its title: the `subtitle I of` of title 41. */
const WITHIN = `(?:(?:subtitle|(?:sub)?chapter|(?:sub)?part) [0-9A-Z]{1,8} of ){0,3}`;
const TITLE = String.raw`(?:(this title\b)|[Tt]itle (\d{1,2})\b(?!,? (?:of the )?(?:Code of Federal|C\.? ?F\.? ?R|[Aa]pp(?:endix\b|\.))))`;
/** `of this title`, `of title 26`, or `of` and `in` before anything else, such as another act. */
const FOLLOWED_BY = new RegExp(
  String.raw`${CALLS}(?: ?\([^()]{0,80}\)${CALLS})?(?: (?:of|in) |, (?:respectively|inclusive),? of |, of (?=(?:such|the|this|[Tt]itle) ))(?:${WITHIN}${TITLE}|)`,
  'uy',
);
/**
 * A title or act named further on, past the end of a parenthesis or past chapters that share it:
 * `(except sections 3302 and 4711) of subtitle I of title 41`,
 * `section 1030 or chapter 119 of title 18`. Any other `of` there belongs to the words before the
 * parenthesis: `(as defined in section 61) of the taxpayer`.
 */
const FOLLOWED_LATER = new RegExp(
  String.raw`${CALLS}(?:\)|,? (?:(?:and|or) )?(?:sub)?(?:chapter|part)s? [^.;()\u{2014}]{1,80}?) of (?:${WITHIN}${TITLE}|such Act\b)`,
  'uy',
);
const CODE_CITATION = new RegExp(
  String.raw`\b(\d{1,2}) ?U\. ?S\. ?C\. ?(?:\u{a7}+ ?)?(${NUMBER})(${PATH})`,
  'gu',
);
const QUOTE_MARKS = /["\u{201c}\u{201d}[\]]/gu;

interface ListItem {
  readonly at: number;
  readonly end: number;
  readonly number: string;
  readonly path: string;
}

function toPath(printed: string): string {
  return Array.from(printed.matchAll(/[0-9A-Za-z]+/g), ([label]) => label).join('/');
}

/** The numbers after `section`, and how many of them a word such as `and` holds together. */
interface SectionList {
  readonly end: number;
  readonly items: readonly ListItem[];
  readonly joined: number;
}

function readList(text: string, start: number): SectionList {
  const items: ListItem[] = [];
  let at = start;
  let end = start;
  let joined = 0;
  let isJoined = true;
  for (;;) {
    LIST_ITEM.lastIndex = at;
    const match = LIST_ITEM.exec(text);
    if (match) {
      at = LIST_ITEM.lastIndex;
      items.push({
        at: match.index,
        end: at,
        number: match[1] ?? '',
        path: toPath(match[2] ?? ''),
      });
    } else {
      PATH_ITEM.lastIndex = at;
      if (items.length === 0 || !PATH_ITEM.test(text)) break;
      at = PATH_ITEM.lastIndex;
    }
    if (isJoined) joined = items.length;
    end = at;
    SEPARATOR.lastIndex = at;
    const separator = SEPARATOR.exec(text);
    if (!separator) break;
    isJoined = separator[1] !== undefined || separator[2] !== undefined;
    at = SEPARATOR.lastIndex;
  }
  return { end, items, joined };
}

/** Says of rising offsets whether they stand in a quotation and outside square brackets. */
function quotationTracker(text: string): (at: number) => boolean {
  const marks = text.matchAll(QUOTE_MARKS);
  let next = marks.next();
  let quoted = false;
  let brackets = 0;
  return (at) => {
    for (; !next.done && next.value.index < at; next = marks.next()) {
      const [mark] = next.value;
      // Each paragraph of a long quotation opens with a mark and only the last one closes.
      if (mark === '\u{201c}') quoted = true;
      else if (mark === '\u{201d}') quoted = false;
      else if (mark === '"') quoted = !quoted;
      else if (mark === '[') brackets++;
      else if (brackets > 0) brackets--;
    }
    return quoted && brackets === 0;
  };
}

/** Says of rising stretches whether one of the links overlaps them. */
function linkTracker(links: CitationContext['links']): (start: number, end: number) => boolean {
  const ordered = links.toSorted((a, b) => a.start - b.start);
  let index = 0;
  return (start, end) => {
    while (index < ordered.length && (ordered[index]?.end ?? 0) <= start) index++;
    return (ordered[index]?.start ?? Number.POSITIVE_INFINITY) < end;
  };
}

/** Citations the wording makes and OLRC did not link, whether or not the sections exist. */
export function readTextCitations(text: string, context: CitationContext): TextCitation[] {
  const { bareMeansSameTitle, links, quotesOtherActs, title } = context;
  const citations: TextCitation[] = [];
  const add = (citedTitle: string, { at, number, path }: ListItem): void => {
    citations.push({ title: citedTitle, number: number.replace('-', '\u{2013}'), path, at });
  };

  const isQuoted = quotationTracker(text);
  let isLinked = linkTracker(links);
  for (const start of text.matchAll(LIST_START)) {
    const { end, items, joined } = readList(text, start.index + start[0].length);
    if (items.length === 0) continue;
    FOLLOWED_BY.lastIndex = end;
    FOLLOWED_LATER.lastIndex = end;
    const followed = FOLLOWED_BY.exec(text) ?? FOLLOWED_LATER.exec(text);
    let citedTitle: string | undefined;
    if (!followed) citedTitle = bareMeansSameTitle ? title : undefined;
    else if (followed[2]) citedTitle = String(Number(followed[2]));
    else if (followed[1] && !(quotesOtherActs && isQuoted(start.index))) citedTitle = title;
    if (citedTitle === undefined) continue;
    // Without a title behind it, a tail that only commas join may not belong to the list: `under
    // section 14526, 75 percent of` cites one section.
    const cited = followed ? items : items.slice(0, joined);
    cited.forEach((item, index) => {
      if (!isLinked(item.at, item.end)) {
        add(citedTitle, index === 0 ? { ...item, at: start.index } : item);
      }
    });
  }

  isLinked = linkTracker(links);
  for (const match of text.matchAll(CODE_CITATION)) {
    const end = match.index + match[0].length;
    if (isLinked(match.index, end)) continue;
    const [, citedTitle, number = '', path = ''] = match;
    add(String(Number(citedTitle)), { at: match.index, end, number, path: toPath(path) });
  }
  return citations;
}
