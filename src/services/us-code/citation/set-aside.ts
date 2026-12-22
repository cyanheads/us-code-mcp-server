/**
 * @fileoverview Takes the words off the end of a citation that do not say which provision it names:
 * `et seq.`, `note`, an edition, the name of an act.
 * @module services/us-code/citation/set-aside
 */

import { CODE, MARK, REGULATION } from './citation-grammar.js';
import { isNumbered } from './label-run.js';
import { openingOfLast, trimClosing } from './normalize-citation.js';
import type { SetAside } from './parsed-citation.js';

export const NOTHING_SET_ASIDE: SetAside = { etSeq: false, note: false };

const CLOSING_WORDS =
  /,? (?:(?<sequel>et\.? seqq?|ff)|(?<remark>as amended|as added|et al)|\(?n(?:otes?|t)\.?\)?)$/i;
/** Longer than any of the closing words. */
const CLOSING_LENGTH = 14;
/**
 * Most characters set aside from one citation. Every provision of a list is answered with them, and
 * no edition or name of an act is this long.
 */
const MAX_LENGTH = 300;

/** A year from 1925 to 2099, or a word that only an edition has. */
const EDITION = /(?<!\d)(?:19(?:2[5-9]|[3-9]\d)|20\d\d)(?!\d)|\bed\.|\bsupp\. ?[0-9ivx]|\bwest/i;
/** `Civil Rights Act of 1964`, whose year is no edition. */
const NAME_WITH_YEAR = /(?<![A-Za-z])(?!Edition)[A-Z][a-z]{2,} of \d{4}(?!\d)/;

const OTHER_SOURCE = new RegExp(String.raw`${CODE}|(?<![a-z])title \d`, 'iu');
/** A section, whose number can look like a year: `(section 1983)`. */
const CITES_SECTION = new RegExp(String.raw`${CODE}|${MARK} ?\d`, 'iu');
/** `(and 1983)`, `(through 1988)`: more of the citation, and not a year. */
const GOES_ON =
  /^(?:[&,;\u{2013}]|(?:also|and|at|cf|compare|now|or|plus|see|then|through|thru|to|with)(?![a-z]))/iu;
/** `(now 252)`, `(recodified at 1002)`: where the provision went, or where it was before. */
const LEADS_ELSEWHERE = new RegExp(
  String.raw`(?<![a-z])(?:(?:became|moved|now|re(?:classified|codified|designated|located|numbered|placed)|succeeded|transferred|was)(?![a-z])|codified (?:at|in|as(?! (?:amended|added)))|(?:at|by) (?:${MARK} ?)?\d)`,
  'iu',
);
/** The Code of 1954 kept its numbers when it was renamed in 1986. The one before had others. */
const TAX_CODE_OF_1939 =
  /(?<![a-z])(?:code|i\.? ?r\.? ?c\.?),?(?: of)? 1939|1939 (?:code|i\.? ?r)/i;
/** Words that pick a part of the provision, or a time when it was another. */
const CHANGES_WHAT_IS_CITED =
  /(?<![a-z])(?:sub(?:sec(?:tion)?|para(?:graph)?|par|cl(?:ause)?|item)s?|para(?:graph)?s?|pars?|cl(?:ause)?s?|items?|sentences?|notes?|nt|app(?:endix|endices)?|rules?|former(?:ly)?|repealed|omitted|superseded|proposed|prior|old)(?![a-z])/i;
const LABEL = /^[0-9A-Za-z]{1,7}(?:\u{2013}[0-9A-Za-z]{1,3})?$/u;
/** `ERISA`: longer than one letter repeated, and no roman number. */
const ACRONYM = /^[A-Z][A-Za-z]{2,6}$/;
/** A section number with its mark and its labels, or any other number. */
const ADDRESS =
  /(?:(?:\u{a7} ?\u{a7}?|sec(?:tions?|s?\.)?) ?)?\d{1,5}[A-Za-z]{0,3}(?:\u{2013}\d{1,5}[A-Za-z]{0,3})?(?: ?\([0-9A-Za-z]{1,7}\))*/giu;
/** A letter alone is a label, unless it is an article or an initial. */
const LONE_LETTER = /(?<![0-9A-Za-z])[b-z](?![0-9A-Za-z.])/;
const CONNECTIVES = new Set(['also', 'and', 'cf', 'for', 'see', 'the', 'through', 'thru']);

/**
 * Whether the words in a parenthesis can mean another provision than the one before them. Those
 * are never set aside, because the answer would be the wrong one of the two.
 */
function namesAnother(words: string): boolean {
  return GOES_ON.test(words) || LEADS_ELSEWHERE.test(words) || TAX_CODE_OF_1939.test(words);
}

/**
 * Whether the words in a parenthesis name something and cannot be read as a part of the citation.
 * `(ERISA \u{a7} 502(a)(1)(B))` does. `(c)(3)`, `(c and d)`, and `(section 502)` do not.
 */
function isName(words: string): boolean {
  if (OTHER_SOURCE.test(words) || REGULATION.test(words)) return false;
  if (CHANGES_WHAT_IS_CITED.test(words)) return false;
  if (LABEL.test(words)) return ACRONYM.test(words) && !isNumbered(words);
  const rest = words.replace(ADDRESS, ' ');
  if (/[()]/.test(rest) || LONE_LETTER.test(rest)) return false;
  return (rest.match(/[A-Za-z]{3,}/g) ?? []).some(
    (word) => !isNumbered(word) && !CONNECTIVES.has(word.toLowerCase()),
  );
}

/** What a citation was read without, as written. */
export function listSetAside({ edition, etSeq, ff, note, words = [] }: SetAside): string[] {
  const parts = [...words, edition, note && 'note', etSeq && (ff ? 'ff.' : 'et seq.')];
  return parts.filter((part) => typeof part === 'string');
}

/** A citation, and what stood after it. */
export interface Split {
  readonly body: string;
  readonly setAside: SetAside;
}

/**
 * Splits off what closes a normalized citation, in whatever order it stands: `et seq.`, `note`, and
 * an edition, and with `takesNames` also names and remarks. Those are safe to leave out only after
 * a section, so the caller asks for them and looks at what the rest names.
 */
export function splitSetAside(text: string, takesNames: boolean): Split {
  let body = text;
  let edition: string | undefined;
  let etSeq = false;
  let ff = false;
  let note = false;
  const words: string[] = [];
  let room = MAX_LENGTH;
  for (;;) {
    const closing = CLOSING_WORDS.exec(body.slice(-CLOSING_LENGTH));
    const { remark, sequel } = closing?.groups ?? {};
    if (closing && (takesNames || !remark)) {
      if (remark) {
        room -= remark.length;
        if (room < 0) break;
        words.push(remark);
      } else if (sequel) {
        etSeq = true;
        ff = sequel.toLowerCase() === 'ff';
      } else note = true;
      body = trimClosing(body.slice(0, -closing[0].length));
      continue;
    }
    const open = openingOfLast(body);
    if (!open || body.charAt(open - 1) !== ' ') break;
    const parenthesis = body.slice(open);
    room -= parenthesis.length;
    if (room < 0) break;
    const inner = parenthesis.slice(1, -1);
    if (namesAnother(inner)) break;
    if (EDITION.test(inner) && !CITES_SECTION.test(inner)) {
      if (NAME_WITH_YEAR.test(inner)) words.push(parenthesis);
      else if (edition === undefined) edition = parenthesis;
      else break;
    } else if (takesNames && isName(inner)) words.push(parenthesis);
    else break;
    body = trimClosing(body.slice(0, open));
  }
  return {
    body,
    setAside: {
      etSeq,
      note,
      ...(ff && { ff }),
      ...(edition !== undefined && { edition }),
      ...(words.length > 0 && { words: words.reverse() }),
    },
  };
}
