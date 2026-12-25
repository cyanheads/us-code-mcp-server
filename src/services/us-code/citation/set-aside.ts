/**
 * @fileoverview Takes the words off the end of a citation that do not say which provision it names:
 * `et seq.`, `note`, an edition, the name of an act.
 * @module services/us-code/citation/set-aside
 */

import { CODE, CODE_CITATION, MARK, REGULATION, YEAR } from './citation-grammar.js';
import { citeCommitteeNote, splitCommitteeNote } from './committee-note.js';
import { isNumbered } from './label-run.js';
import { openingOfLast, trimClosing } from './normalize-citation.js';
import type { CommitteeNote, SetAside } from './parsed-citation.js';
import { RULE_SET_OPENING } from './rule-set-name.js';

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
const EDITION = new RegExp(String.raw`(?<!\d)${YEAR}(?!\d)|\bed\.|\bsupp\. ?[0-9ivx]|\bwest`, 'i');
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
/** The Revised Statutes, whose short name has no word in it. `A.R.S.` is another code. */
const REVISED_STATUTES = /(?<![0-9A-Za-z.])(?:r\. ?s\.|rs(?= ))(?![0-9A-Za-z])/i;
/**
 * `(CAA)`, `(the Act)`: a short form behind the name of an act, or before its year. In `No Electronic
 * Theft (NET) Act` it is a part of the name.
 */
const SHORT_FORM = / \((?:the )?(Act|[A-Z]{3,10})\)(?![^,]*(?<![A-Za-z])Act(?![A-Za-z]))/;
const INITIALS = /(?<![\p{L}\p{N}])\p{L}/gu;
/** A section number with its mark and its labels, a list of them included, or any other number. */
const ADDRESS =
  /(?:(?:\u{a7} ?\u{a7}?|sec(?:tions?|s?\.)?) ?)?\d{1,5}[A-Za-z]{0,3}(?:\u{2013}\d{1,5}[A-Za-z]{0,3})?(?:(?: |\u{2013}|,? (?:(?:and|or|to|through) )?)?\([0-9A-Za-z]{1,7}\))*/giu;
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

/** Whether letters are initials of words, in their order: `ADA`, `Americans with Disabilities Act`. */
function areInitials(letters: string, words: string): boolean {
  let found = 0;
  for (const [initial] of words.matchAll(INITIALS)) {
    if (initial.toUpperCase() === letters.charAt(found)) found++;
  }
  return found === letters.length;
}

/**
 * Leaves out the short form that a brief gives an act behind its name: `Clean Air Act (CAA)`. Other
 * words in parentheses stay, since they can say whose act it is: `Copyright Act (UK)`.
 */
export function withoutShortForm(words: string): string {
  const match = SHORT_FORM.exec(words);
  if (!match) return words;
  const { 0: given, 1: form = '', index } = match;
  const name = words.slice(0, index);
  const isItsOwn =
    form === 'Act' ? /(?<![A-Za-z])Act(?![A-Za-z])/.test(name) : areInitials(form, name);
  return isItsOwn ? name + words.slice(index + given.length) : words;
}

/**
 * Whether the words in a parenthesis name something and cannot be read as a part of the citation.
 * `(ERISA \u{a7} 502(a)(1)(B))` and `(R.S. \u{a7} 1979)` do. `(c)(3)`, `(c and d)`, and `(section 502)` do not.
 */
function isName(words: string): boolean {
  if (OTHER_SOURCE.test(words) || REGULATION.test(words)) return false;
  if (CHANGES_WHAT_IS_CITED.test(words)) return false;
  if (LABEL.test(words)) return ACRONYM.test(words) && !isNumbered(words);
  const rest = withoutShortForm(words).replace(ADDRESS, ' ');
  if (/[()]/.test(rest) || LONE_LETTER.test(rest)) return false;
  if (REVISED_STATUTES.test(rest)) return true;
  return (rest.match(/[A-Za-z]{3,}/g) ?? []).some(
    (word) => !isNumbered(word) && !CONNECTIVES.has(word.toLowerCase()),
  );
}

/**
 * `under Fed. R. Evid. 702`, `Supp. R. G`: the Code prints the court rules, so this is a second
 * provision.
 */
const COURT_RULE = new RegExp(
  String.raw`(?<![a-z])(?:fed(?:eral|\.)? ?r(?:ules?|\.)|${RULE_SET_OPENING})`,
  'iu',
);

/** Whether words beside a citation only name its law, so that they can be left out. */
export function namesLaw(words: string): boolean {
  return (
    words.length <= MAX_LENGTH && !namesAnother(words) && !COURT_RULE.test(words) && isName(words)
  );
}

/** `See`, `see also`, `See, e.g.,`: a signal of a brief, which says nothing about the provision. */
const LEADING_SIGNAL =
  /^((?:but[\s\u{200b}]{1,4})?see(?:[\s\u{200b}]{1,4}(?:also|generally))?(?:,[\s\u{200b}]{0,4}e\.g\.)?|cf\.|accord),?[\s\u{200b}]+/iu;

/** A leading signal of a brief, and the citation behind it. */
export interface SignalSplit {
  readonly body: string;
  readonly signal: string;
}

/**
 * Splits a leading signal from what follows it: `See`, `see also`, `see generally`, `See, e.g.,`,
 * `but see`, `cf.`, `accord`. Undefined when no signal opens the text or nothing follows it.
 */
export function splitSignal(text: string): SignalSplit | undefined {
  const match = LEADING_SIGNAL.exec(text);
  if (!match) return;
  const body = text.slice(match[0].length);
  if (body === '') return;
  const signal = (match[1] ?? '').replace(/[\s\u{200b}]+/gu, ' ');
  return { signal, body };
}

/** A citation of the Code, and the words in front of it. */
export interface LeadSplit {
  readonly body: string;
  /** Whether the words only name the law, so that they can be left out. */
  readonly isName: boolean;
  readonly lead: string;
}

/**
 * Splits a normalized citation from what stands before its title number: `Clean Air Act, 42 U.S.C.
 * \u{a7} 7401`, `section 504 of the Rehabilitation Act of 1973 (29 U.S.C. 794)`. Undefined when the
 * text holds no citation of the Code, or opens with one.
 */
export function splitLead(text: string): LeadSplit | undefined {
  const at = CODE_CITATION.exec(text)?.index;
  if (!at) return;
  const joint = / ?\($|,? ?$/.exec(text.slice(Math.max(0, at - 3), at))?.[0] ?? '';
  const lead = text.slice(0, at - joint.length).trimEnd();
  if (!lead) return;
  const isEnclosed = joint.endsWith('(');
  const isClosed = isEnclosed && openingOfLast(text) === at - 1;
  const isJoined = isClosed || joint.startsWith(',');
  return {
    lead,
    body: isClosed ? trimClosing(text.slice(at, -1)) : text.slice(at),
    isName: isJoined && namesLaw(lead),
  };
}

/** What a citation was read without: as written, and a committee's note in the form read for it. */
export function listSetAside({
  committeeNote,
  edition,
  etSeq,
  ff,
  lead,
  note,
  signal,
  words = [],
}: SetAside): string[] {
  const parts = [
    signal,
    lead,
    ...words,
    edition,
    note && 'note',
    etSeq && (ff ? 'ff.' : 'et seq.'),
    committeeNote && citeCommitteeNote(committeeNote),
  ];
  return parts.filter((part) => typeof part === 'string');
}

/** What is set aside from a citation and from the words behind it. */
export function joinSetAside(citation: SetAside, behind: SetAside): SetAside {
  const isTwice = citation.edition !== undefined && behind.edition !== undefined;
  const words = [
    ...(citation.words ?? []),
    ...(isTwice ? [citation.edition] : []),
    ...(behind.words ?? []),
  ];
  return {
    ...citation,
    ...behind,
    etSeq: citation.etSeq || behind.etSeq,
    note: citation.note || behind.note,
    ...(words.length > 0 && { words }),
  };
}

/** A citation, and what stood after it. */
export interface Split {
  readonly body: string;
  readonly setAside: SetAside;
}

/**
 * Splits off what closes a normalized citation, in whatever order it stands: `et seq.`, `note`, and
 * an edition. Names and remarks are safe to leave out only after a section, and the words for a
 * committee's note have a meaning only after a rule, so the caller asks for the one or the other and
 * looks at what the rest names. With `edition` nothing else is taken, for words that can end in `note`.
 */
export function splitSetAside(text: string, takes?: 'committeeNote' | 'edition' | 'names'): Split {
  const takesNames = takes === 'names';
  let committeeNote: CommitteeNote | undefined;
  let body = text;
  let edition: string | undefined;
  let etSeq = false;
  let ff = false;
  let note = false;
  const words: string[] = [];
  let room = MAX_LENGTH;
  for (;;) {
    // Before `note` and a year, which are a part of these words.
    const committee =
      takes === 'committeeNote' && !committeeNote ? splitCommitteeNote(body) : undefined;
    if (committee) {
      committeeNote = committee.note;
      body = trimClosing(committee.body);
      continue;
    }
    const closing = takes === 'edition' ? null : CLOSING_WORDS.exec(body.slice(-CLOSING_LENGTH));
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
      ...(committeeNote && { committeeNote }),
      ...(ff && { ff }),
      ...(edition !== undefined && { edition }),
      ...(words.length > 0 && { words: words.reverse() }),
    },
  };
}
