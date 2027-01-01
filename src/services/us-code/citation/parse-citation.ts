/**
 * @fileoverview Reads a citation into what it names, without looking at any data.
 * @module services/us-code/citation/parse-citation
 */

import {
  APPENDIX,
  BANKRUPTCY_CODE,
  CODE,
  JOINT,
  leftover,
  MARK,
  REGULATION,
  readPath,
  readSmallNumber,
  SMALL_NUMBER,
  TAX_CODE,
} from './citation-grammar.js';
import { divideCitation, type PartReader } from './divide-citation.js';
import { formatChapter, formatCode, formatPath, formatSection } from './format-citation.js';
import { type HeadedCitation, readHeaded } from './headed-citation.js';
import {
  isCutShort,
  leaveOffSite,
  normalizeCitation,
  spellingOf,
  trimClosing,
} from './normalize-citation.js';
import { readArticleCitation } from './parse-article-citation.js';
import { readChapter } from './parse-chapter.js';
import { readCodeUrl } from './parse-code-url.js';
import { readHabeasRule } from './parse-habeas-rule.js';
import { parseLawCitation, readLawPrefix } from './parse-law-citation.js';
import { readPlanCitation } from './parse-plan-citation.js';
import { readBareRule, readRuleCitation } from './parse-rule-citation.js';
import type { CitationReading, ParsedCitation } from './parsed-citation.js';
import { type CitedList, readList } from './read-list.js';
import { isSupplemental, takeRuleSetName } from './rule-set-name.js';
import { Scanner } from './scanner.js';
import { SECTION_NUMBER_SOURCE } from './section-number.js';
import { NOTHING_SET_ASIDE, splitLead, splitSetAside, splitSignal } from './set-aside.js';

/** `, United States Code` or ` of the United States Code` after a title number. */
const OF_THE_CODE = `,? ?(?:of (?:the )?)?${CODE}`;
const NAMED_TITLE_SOURCE = String.raw`title (\d{1,3})(?![0-9a-z])(?:${OF_THE_CODE})?`;
/** Codes that are cited by a name of their own, and the titles they are. */
const NAMED_CODES = [
  { title: '26', source: TAX_CODE },
  { title: '11', source: BANKRUPTCY_CODE },
].map(({ source, title }) => ({
  title,
  opening: new RegExp(source, 'iuy'),
  closing: new RegExp(`,? ?(?:of|in) (?:the )?${source}$`, 'iuy'),
}));

/* Ways to open a citation */
const CODED_TITLE = new RegExp(String.raw`(?:title )?(\d{1,3}) ?${CODE}`, 'iuy');
const NAMED_TITLE = new RegExp(NAMED_TITLE_SOURCE, 'iuy');
const MARKED_TITLE = /(\d{1,3}) ?(?=\u{a7})/uy;
const SHORT_APPENDIX = /^(?:5|11|18|28|50)a$/i;

/* Ways to close one */
const CLOSING_CODE = new RegExp(`${OF_THE_CODE}$`, 'iuy');
const CLOSING_TITLE = new RegExp(
  String.raw`,? ?(?:(?:of|in) (?:the )?)?(?:${NAMED_TITLE_SOURCE}|(\d{1,3}) ?${CODE})$`,
  'iuy',
);
const CLOSING_APPENDIX = new RegExp(String.raw` ?\((\d{1,3}) ?${CODE},? ?${APPENDIX}\)`, 'iuy');

/* What a title holds */
const COMMA = /,? ?/uy;
const SECTION_MARK = new RegExp(`${MARK} ?`, 'iuy');
/** Stops before `42 U.S.C.`, which opens another citation. */
const NUMBER = new RegExp(`(${SECTION_NUMBER_SOURCE})(?! ?${CODE})`, 'iuy');
const AND = new RegExp(`${JOINT}(?:${MARK} ?)?`, 'iuy');
const APPENDIX_WORD = new RegExp(APPENDIX, 'iuy');
const APPENDIX_ITEM = new RegExp(
  String.raw`(?:no\.? ?)?(${SMALL_NUMBER})(?![0-9a-z\u{2013}(])`,
  'iuy',
);

interface SectionList extends CitedList {
  readonly plural: boolean;
}

/** Reads `\u{a7}\u{a7} 1981, 1983, and 1985(3)`, and stops at the first thing not part of the list. */
function readSections(scanner: Scanner, title: string): SectionList {
  const mark = scanner.take(SECTION_MARK)?.[0] ?? '';
  const list = readList(scanner, {
    cite: (from, to) =>
      formatSection(title, to === undefined ? from : { numbers: [from, to], range: true }),
    joint: AND,
    number: NUMBER,
    takesEtSeq: true,
    takesRanges: true,
  });
  return { ...list, plural: /\u{a7} ?\u{a7}|s\.? ?$/iu.test(mark) };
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
  const chapter = readChapter(scanner);
  if (chapter) {
    scanner.take(CLOSING_CODE);
    if (scanner.done) return { kind: 'chapter', ...chapter, title };
    return leftover(scanner, formatChapter(title, chapter.chapter, chapter.below));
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
  const named = NAMED_CODES.find(({ opening }) => scanner.take(opening));
  return named && readInTitle(scanner, named.title);
}

/** Reads the forms that close with it: `section 552(a) of title 5`, `chapter 21 of title 42`. */
function readBeforeTitle(text: string): CitationReading | undefined {
  const scanner = new Scanner(text);
  const readTitle = (): string | undefined => {
    const title = scanner.take(CLOSING_TITLE);
    return title && String(Number(title[1] ?? title[2]));
  };

  const chapter = readChapter(scanner);
  if (chapter) {
    const title = readTitle();
    return title === undefined ? undefined : { kind: 'chapter', ...chapter, title };
  }

  const list = readSections(scanner, '');
  const [first] = list.items;
  if (!first || first.kind === 'subdivision') return;
  if (scanner.done) {
    const number = first.kind === 'range' ? first.from : first.number + formatPath(first.path);
    return { kind: 'unparsed', reason: 'no_title', number };
  }
  const named = NAMED_CODES.find(({ closing }) => scanner.take(closing));
  if (named) return sections(named.title, list);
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

function read(text: string): CitationReading {
  if (/^\/us\/usc(?:\/|$)/i.test(text)) return { kind: 'key', key: text.replace(/\/$/, '') };
  if (REGULATION.test(text)) return { kind: 'unparsed', reason: 'regulation' };
  const act = readAppendixAct(text);
  if (act) return act;
  const law = parseLawCitation(text);
  if (law) {
    const isWhole = law.section === undefined;
    return { kind: 'unparsed', reason: 'law', ...(isWhole && { wholeLaw: law.citation }) };
  }
  return (
    readPlanCitation(text) ??
    readHabeasRule(text) ??
    readRuleCitation(text) ??
    readArticleCitation(text) ??
    readFromTitle(text) ??
    readBeforeTitle(text) ??
    readBareRule(text) ?? { kind: 'unparsed', reason: 'unknown_form' }
  );
}

/**
 * Whether names and remarks after a citation can be left out. After a section they add nothing.
 * After a whole title or a rule they can be what tells the unit that is meant: `Title 29 (ERISA
 * \u{a7} 502)`, `Fed. R. Civ. P. 5 (Social Security)`.
 */
function namesSection(reading: CitationReading): boolean {
  if (reading.kind === 'appendix') return reading.section !== undefined;
  return reading.kind === 'sections' || reading.kind === 'articles' || reading.kind === 'key';
}

const isRule = ({ kind }: CitationReading) => kind === 'rule' || kind === 'rules';

/**
 * Reads a citation of a section behind the name of its law. Undefined when there is none, or more
 * than its own words follow it.
 */
function readBehindLead(
  text: string,
): (CitationReading & Pick<ParsedCitation, 'setAside'>) | undefined {
  const split = splitLead(text);
  if (!split) return;
  const { body, isName, lead } = split;
  const { input: _, setAside, ...reading } = readWholeBody(body);
  if (reading.kind !== 'sections') return;
  return isName
    ? { ...reading, setAside: { ...setAside, lead } }
    : { kind: 'unparsed', reason: 'lead', citation: body, lead, setAside };
}

/**
 * Reads rules with the words behind them that point to a committee's note. Undefined when the rest
 * is no rule: `42 U.S.C. \u{a7} 1983 advisory committee's note` cites nothing.
 */
function readNotedRule(input: string): ParsedCitation | undefined {
  const { body, setAside } = splitSetAside(input, 'committeeNote');
  if (!setAside.committeeNote) return;
  const reading = read(body);
  const isUnnamed = reading.kind === 'unparsed' && reading.reason === 'no_rule_set';
  return isUnnamed || isRule(reading) ? { ...reading, input, setAside } : undefined;
}

/** Reads one normalized citation or list, without stripping a leading signal. */
function readWholeBody(input: string): ParsedCitation {
  const noted = readNotedRule(input);
  if (noted) return noted;
  const named = splitSetAside(input, 'names');
  const { words } = named.setAside;
  if (words) {
    const reading = read(named.body);
    // `as amended` says nothing of the rule that is meant, and a name in parentheses can.
    const isRemarked = isRule(reading) && !words.some((each) => each.startsWith('('));
    if (isRemarked || namesSection(reading)) {
      return { ...reading, input, setAside: named.setAside };
    }
  }
  const { body, setAside } = splitSetAside(input);
  const reading = read(body);
  const isUnknown = reading.kind === 'unparsed' && reading.reason === 'unknown_form';
  const behind = isUnknown ? readBehindLead(input) : undefined;
  return behind ? { ...behind, input } : { ...reading, input, setAside };
}

/** Reads a normalized text as one citation, or as one list. */
function readWhole(text: string): ParsedCitation {
  const input = normalizeCitation(text);
  const signaled = splitSignal(input);
  if (signaled) {
    const { input: _, setAside, ...reading } = readWholeBody(signaled.body);
    if (reading.kind !== 'unparsed') {
      const merged =
        setAside.lead === undefined
          ? { ...setAside, lead: signaled.signal }
          : { ...setAside, signal: signaled.signal };
      return { ...reading, input, setAside: merged };
    }
    if (reading.reason !== 'unknown_form') return { ...reading, input, setAside };
    const behind = readBehindLead(input);
    return behind ? { ...behind, input } : { ...reading, input, setAside };
  }
  return readWholeBody(input);
}

/** Unwraps angle brackets and trailing punctuation before trying a text as a statute link. */
function readLink(text: string) {
  return readCodeUrl(
    trimClosing(text)
      .replace(/^\s*<([^<>]*)>$/, '$1')
      .trim(),
  );
}

/**
 * Cornell prints the set after the first bar. Put it immediately before the rule so the normal
 * signal, list and heading readers see it. Consume only site labels, keeping the next citation.
 */
function pageTitles(input: string): string {
  if (!input.includes('|')) return input;
  const fields = input.split('|');
  let previous = fields[0] ?? '';
  const pieces: string[] = [];
  for (let i = 1; i < fields.length; i++) {
    const field = (fields[i] ?? '').trimStart();
    const rule = /\brules?\s+\d/i.exec(previous);
    if (rule) {
      const scanner = new Scanner(field);
      const named = takeRuleSetName(scanner);
      if (named && !isSupplemental(named.set) && /^\s*(?:$|[;,])/.test(scanner.rest)) {
        pieces.push(
          previous.slice(0, rule.index),
          field.slice(0, scanner.position),
          ', ',
          previous.slice(rule.index).trimEnd(),
        );
        previous = scanner.rest;
        continue;
      }
    }
    const site =
      /^(?:U\.S\. Code|US Law|LII(?: \/ Legal Information Institute)?|Legal Information Institute)(?=\s*(?:$|[;,]))/i.exec(
        field,
      );
    pieces.push(previous);
    previous = site ? field.slice(site[0].length) : `|${field}`;
  }
  return pieces.join('') + previous;
}

/**
 * Ways to read a text as a citation with the heading of its unit behind it, the likeliest first.
 * Which of them it is, if any, only the data can tell.
 */
export function parseHeaded(input: string): readonly HeadedCitation[] {
  return readHeaded(pageTitles(input), readWhole);
}

const PART_READER: PartReader = {
  isHeaded: (text) => parseHeaded(text)[0]?.isAnnounced === true,
  readWhole,
};

/**
 * Reads a citation, a key, or a link to a provision. The first of these that reads the text decides:
 * a link, one citation or list, several citations. A text that is one citation is never divided.
 * One with a heading behind it is refused here, and `parseHeaded` reads it for the resolver, which
 * can compare the words. Never throws, and takes time in proportion to the length of the input.
 */
export function parseCitation(input: string): ParsedCitation {
  const link = readLink(input);
  if (link) return { ...link.reading, input, setAside: link.setAside };
  const signaled = splitSignal(input.trimStart());
  if (signaled) {
    const signaledLink = readLink(signaled.body);
    if (signaledLink) {
      const setAside =
        signaledLink.reading.kind === 'unparsed'
          ? signaledLink.setAside
          : { ...signaledLink.setAside, lead: signaled.signal };
      return { ...signaledLink.reading, input, setAside };
    }
  }
  const pages = pageTitles(input);
  const { input: text, ...whole } = readWhole(pages);
  if (whole.kind === 'unparsed') {
    const isCut = isCutShort(leaveOffSite(pages));
    const parts = divideCitation(isCut ? `${text}\u{2026}` : text, PART_READER);
    if (parts) {
      const spelling = spellingOf(pages);
      const written = parts.map((part) => ({ ...part, input: spelling.next(part.input) }));
      return { kind: 'several', parts: written, input, setAside: NOTHING_SET_ASIDE };
    }
  }
  return { ...whole, input };
}
