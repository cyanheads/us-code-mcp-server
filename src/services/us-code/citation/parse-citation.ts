/**
 * @fileoverview Reads a citation into what it names, without looking at any data.
 * @module services/us-code/citation/parse-citation
 */

import {
  APPENDIX,
  CODE,
  leftover,
  readPath,
  readSmallNumber,
  SMALL_NUMBER,
} from './citation-grammar.js';
import { formatCode, formatPath, formatSection } from './format-citation.js';
import { normalizeCitation } from './normalize-citation.js';
import { readCodeUrl } from './parse-code-url.js';
import { parseLawCitation, readLawPrefix } from './parse-law-citation.js';
import { readRuleCitation } from './parse-rule-citation.js';
import type { CitationReading, ParsedCitation, SectionItem, SetAside } from './parsed-citation.js';
import { Scanner } from './scanner.js';
import { SECTION_NUMBER_SOURCE, sortKey } from './section-number.js';

const NOTHING_SET_ASIDE: SetAside = { etSeq: false, note: false };

const MARK = String.raw`(?:\u{a7} ?\u{a7}?|sec(?:tion)?s?\.?(?![a-z]))`;
/** `, United States Code` or ` of the United States Code` after a title number. */
const OF_THE_CODE = `,? ?(?:of (?:the )?)?${CODE}`;
const NAMED_TITLE_SOURCE = String.raw`title (\d{1,3})(?![0-9a-z])(?:${OF_THE_CODE})?`;
const TAX_CODE_SOURCE = String.raw`(?:i\.? ?r\.? ?c\.?|internal revenue code)(?![a-z])(?: of 19\d\d)?`;

/* Ways to open a citation */
const CODED_TITLE = new RegExp(String.raw`(?:title )?(\d{1,3}) ?${CODE}`, 'iuy');
const NAMED_TITLE = new RegExp(NAMED_TITLE_SOURCE, 'iuy');
const MARKED_TITLE = /(\d{1,3}) ?(?=\u{a7})/uy;
const TAX_CODE = new RegExp(TAX_CODE_SOURCE, 'iuy');
const SHORT_APPENDIX = /^(?:5|11|18|28|50)a$/i;

/* Ways to close one */
const CLOSING_CODE = new RegExp(`${OF_THE_CODE}$`, 'iuy');
const CLOSING_TITLE = new RegExp(
  String.raw`,? ?(?:(?:of|in) (?:the )?)?(?:${NAMED_TITLE_SOURCE}|(\d{1,3}) ?${CODE})$`,
  'iuy',
);
const CLOSING_TAX_CODE = new RegExp(`,? ?(?:of|in) (?:the )?${TAX_CODE_SOURCE}$`, 'iuy');
const CLOSING_APPENDIX = new RegExp(String.raw` ?\((\d{1,3}) ?${CODE},? ?${APPENDIX}\)`, 'iuy');

/* What a title holds */
const COMMA = /,? ?/uy;
const SECTION_MARK = new RegExp(`${MARK} ?`, 'iuy');
/** Stops before `42 U.S.C.`, which opens another citation. */
const NUMBER = new RegExp(`(${SECTION_NUMBER_SOURCE})(?! ?${CODE})`, 'iuy');
const THROUGH = new RegExp(`,? ?(?:to|through|thru) (?:${MARK} ?)?`, 'iuy');
const AND = new RegExp(`(?:, ?(?:(?:and|or|&) )?| (?:and|or|&) )(?:${MARK} ?)?`, 'iuy');
const APPENDIX_WORD = new RegExp(APPENDIX, 'iuy');
const APPENDIX_ITEM = new RegExp(
  String.raw`(?:no\.? ?)?(${SMALL_NUMBER})(?![0-9a-z\u{2013}(])`,
  'iuy',
);
const CHAPTER =
  /ch(?:apters?|\.)? ?(\d{1,5}[A-Za-z]{0,3}(?:\u{2013}\d{1,3})?)(?![0-9A-Za-z\u{2013}])/iuy;

const PLAN = new RegExp(
  String.raw`^(?:5 ?${CODE},? ?${APPENDIX},? ?)?reorg(?:anization|\.)? ?plan (?:no\.? ?)?(${SMALL_NUMBER}) of (\d{4})(?: \(5 ?${CODE},? ?${APPENDIX}\))?$`,
  'iu',
);
const REGULATION =
  /(?<![a-z])(?:c\. ?f\. ?r(?![a-z])|cfr(?![a-z])|fed\. ?reg(?![a-z])|code of federal regulations|federal register)/iu;
const CLOSING_WORDS = /,? (et seq|\(?notes?\)?)$/i;
/** A year from 1925 to 2099, or a word that only an edition has. */
const EDITION = /(?<!\d)(?:19(?:2[5-9]|[3-9]\d)|20\d\d)(?!\d)|\bed\.|\bsupp\.|\bwest/i;

/** Splits off `et seq.`, a closing `note`, and an edition, in whatever order they stand. */
function splitSetAside(text: string): { readonly body: string; readonly setAside: SetAside } {
  let body = text;
  let edition: string | undefined;
  let etSeq = false;
  let note = false;
  for (;;) {
    const words = CLOSING_WORDS.exec(body.slice(-12));
    if (words) {
      if (words[1]?.toLowerCase() === 'et seq') etSeq = true;
      else note = true;
      body = body.slice(0, -words[0].length);
      continue;
    }
    if (edition !== undefined || !body.endsWith(')')) break;
    const open = body.lastIndexOf(' (');
    if (open < 0 || !EDITION.test(body.slice(open + 2, -1))) break;
    edition = body.slice(open + 1);
    body = body.slice(0, open).replace(/[ .,;]{1,8}$/, '');
  }
  return { body, setAside: { etSeq, note, ...(edition !== undefined && { edition }) } };
}

interface SectionList {
  readonly items: readonly SectionItem[];
  /** Citation of the last section read. Undefined when there was none. */
  readonly last?: string;
  readonly plural: boolean;
}

/** Reads `§§ 1981, 1983, and 1985(3)`, and stops at the first thing that is not part of the list. */
function readSections(scanner: Scanner, title: string): SectionList {
  const mark = scanner.take(SECTION_MARK)?.[0] ?? '';
  const plural = /\u{a7} ?\u{a7}|s\.? ?$/iu.test(mark);
  const items: SectionItem[] = [];
  let last: string | undefined;
  let end = scanner.position;
  let isRange = false;
  for (;;) {
    const number = scanner.take(NUMBER)?.[1];
    if (number === undefined) break;
    const path = readPath(scanner);
    if (isRange) {
      const from = items.at(-1);
      // Subdivisions have no place at either end of a range, and the end cannot sort first.
      if (from?.kind !== 'section' || from.path.length > 0 || path.length > 0) break;
      if (sortKey(number) < sortKey(from.number)) break;
      items[items.length - 1] = { kind: 'range', from: from.number, to: number };
      last = formatSection(title, { numbers: [from.number, number], range: true });
    } else {
      items.push({ kind: 'section', number, path });
      last = formatSection(title, number) + formatPath(path);
    }
    end = scanner.position;
    isRange = scanner.take(THROUGH) !== undefined;
    if (!isRange && !scanner.take(AND)) break;
  }
  scanner.position = end;
  return { items, plural, ...(last !== undefined && { last }) };
}

function sections(title: string, { items, plural }: SectionList): CitationReading {
  return { kind: 'sections', items, plural, title };
}

/** Reads what follows `18 U.S.C. App.`: an item, a section, both, or nothing. */
function readAppendix(scanner: Scanner, title: string): CitationReading {
  scanner.take(COMMA);
  // The title 50 appendix numbered its sections straight through, and was cited without a mark.
  const item = title === '50a' ? undefined : scanner.take(APPENDIX_ITEM)?.[1];
  scanner.take(COMMA);
  scanner.take(SECTION_MARK);
  const section = scanner.take(NUMBER)?.[1];
  const path = section === undefined ? [] : readPath(scanner);
  if (!scanner.done) {
    const read = [formatCode(title), item, section && `\u{a7} ${section}${formatPath(path)}`];
    return leftover(scanner, read.filter(Boolean).join(' '));
  }
  return {
    kind: 'appendix',
    path,
    title,
    ...(item !== undefined && { item: readSmallNumber(item) }),
    ...(section !== undefined && { section }),
  };
}

/** Reads what follows a title number: nothing, an appendix, a chapter, or sections. */
function readInTitle(scanner: Scanner, title: string): CitationReading {
  if (scanner.done) return { kind: 'title', title };
  scanner.take(COMMA);
  if (scanner.take(APPENDIX_WORD)) return readAppendix(scanner, `${title}a`);
  const chapter = scanner.take(CHAPTER)?.[1];
  if (chapter !== undefined) {
    scanner.take(CLOSING_CODE);
    if (scanner.done) return { kind: 'chapter', chapter, title };
    return leftover(scanner, `${title} U.S.C. ch. ${chapter}`);
  }
  const list = readSections(scanner, title);
  scanner.take(CLOSING_CODE);
  if (scanner.done && list.last !== undefined) return sections(title, list);
  return leftover(scanner, list.last ?? `Title ${title}`);
}

/** Reads the forms that open with the title: `42 U.S.C. § 1983`, `Title 5 section 552`. */
function readFromTitle(text: string): CitationReading | undefined {
  if (SHORT_APPENDIX.test(text)) return { kind: 'appendix', path: [], title: text.toLowerCase() };
  const scanner = new Scanner(text);
  const title =
    scanner.take(CODED_TITLE) ?? scanner.take(NAMED_TITLE) ?? scanner.take(MARKED_TITLE);
  if (title) return readInTitle(scanner, String(Number(title[1])));
  return scanner.take(TAX_CODE) && readInTitle(scanner, '26');
}

/** Reads the forms that close with it: `section 552(a) of title 5`, `chapter 21 of title 42`. */
function readBeforeTitle(text: string): CitationReading | undefined {
  const scanner = new Scanner(text);
  const readTitle = (): string | undefined => {
    const title = scanner.take(CLOSING_TITLE);
    return title && String(Number(title[1] ?? title[2]));
  };

  const chapter = scanner.take(CHAPTER)?.[1];
  if (chapter !== undefined) {
    const title = readTitle();
    return title === undefined ? undefined : { kind: 'chapter', chapter, title };
  }

  const list = readSections(scanner, '');
  const [first] = list.items;
  if (!first) return;
  if (scanner.done) {
    const number = first.kind === 'range' ? first.from : first.number + formatPath(first.path);
    return { kind: 'unparsed', reason: 'no_title', number };
  }
  if (scanner.take(CLOSING_TAX_CODE)) return sections('26', list);
  const title = readTitle();
  return title === undefined ? undefined : sections(title, list);
}

/** Reads `Pub. L. 96-456, § 4 (18 U.S.C. App.)`, an act that an appendix prints in full. */
function readAppendixAct(text: string): CitationReading | undefined {
  const act = readLawPrefix(text);
  if (!act) return;
  const scanner = new Scanner(act.rest);
  const title = scanner.take(CLOSING_APPENDIX)?.[1];
  const closingPath = readPath(scanner);
  if (title === undefined || !scanner.done) return;
  const { law, section, setAside } = act.citation;
  const ownPath = setAside.flatMap((part) => part.match(/(?<=\()[^)]+/g) ?? []);
  return {
    kind: 'appendix_act',
    law,
    path: [...ownPath, ...closingPath],
    title: `${Number(title)}a`,
    ...(section !== undefined && { section }),
  };
}

function readPlan(text: string): CitationReading | undefined {
  const plan = PLAN.exec(text);
  if (!plan) return;
  const [, number = '', year = ''] = plan;
  return { kind: 'plan', number: readSmallNumber(number), year };
}

function read(text: string): CitationReading {
  if (REGULATION.test(text)) return { kind: 'unparsed', reason: 'regulation' };
  const act = readAppendixAct(text);
  if (act) return act;
  if (parseLawCitation(text)) return { kind: 'unparsed', reason: 'law' };
  return (
    readPlan(text) ??
    readRuleCitation(text) ??
    readFromTitle(text) ??
    readBeforeTitle(text) ?? { kind: 'unparsed', reason: 'unknown_form' }
  );
}

/**
 * Reads a citation, a key, or a link to a provision. Never throws, and takes time in proportion to
 * the length of the input.
 */
export function parseCitation(input: string): ParsedCitation {
  const trimmed = input.trim();
  if (/^https?:/i.test(trimmed)) {
    const { edition, reading } = readCodeUrl(trimmed);
    const setAside = edition === undefined ? NOTHING_SET_ASIDE : { ...NOTHING_SET_ASIDE, edition };
    return { ...reading, input, setAside };
  }
  const { body, setAside } = splitSetAside(normalizeCitation(input));
  if (/^\/us\/usc(?:\/|$)/i.test(body)) {
    return { kind: 'key', key: body.replace(/\/$/, ''), input, setAside };
  }
  return { ...read(body), input, setAside };
}
