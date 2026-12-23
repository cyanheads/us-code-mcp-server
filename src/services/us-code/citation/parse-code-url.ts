/**
 * @fileoverview Reads links to the pages of the United States Code and the federal rules that
 * documents carry.
 * @module services/us-code/citation/parse-code-url
 */

import { CODE_CITATION } from './citation-grammar.js';
import type { RuleSet } from './court-rules.js';
import { formatRule } from './format-citation.js';
import { isNumbered } from './label-run.js';
import { foldDashes, trimClosing } from './normalize-citation.js';
import { readRuleCitation } from './parse-rule-citation.js';
import type { CitationReading, SetAside } from './parsed-citation.js';
import { isSectionNumber } from './section-number.js';
import { NOTHING_SET_ASIDE } from './set-aside.js';

const ANY_LINK = /^https?:/i;
/** The sites below, which are often written without a scheme. */
const BARE_LINK = /^(?:www\.)?(?:uscode\.house\.gov|law\.cornell\.edu|govinfo\.gov)\//i;

const OFFICIAL_SITE = /^https?:\/\/(?:www\.)?uscode\.house\.gov(\/[^?]*)(.*)$/is;
const GRANULE =
  /granuleid:USC-(prelim|\d{4})-title(\d{1,2}a?)(?:-section([0-9a-z-]{1,60}))?(?![0-9a-z-])/i;
const SEARCH_TERMS = /title:(\d{1,2}a?)[ +]{1,4}section:([0-9a-z-]{1,60})(?![0-9a-z-])/i;

const CORNELL_SITE = /^https?:\/\/(?:www\.)?law\.cornell\.edu(\/[^?]*)/i;
const CORNELL_CODE = /^\/uscode\/text\/(\d{1,2}a?)(?:\/([0-9a-z-]{1,60}))?\/?$/i;
const CORNELL_RULE =
  /^\/rules\/(frcp|fre|frap|frcrmp|frbp)\/rule_(\d{1,4}(?:\.\d{1,2})?[a-z]?|[a-g])\/?$/i;
const CORNELL_SETS = new Map<string, RuleSet>([
  ['frap', 'App'],
  ['frbp', 'Bankr'],
  ['frcp', 'Civil'],
  ['frcrmp', 'Crim'],
  ['fre', 'Evid'],
]);

const GOVINFO_SITE = /^https?:\/\/(?:www\.)?govinfo\.gov(\/[^?]*)(.*)$/is;
/** The link service, which leads to the newest edition or to that of a year. */
const GOVINFO_LINK = /^\/link\/uscode\/(\d{1,2})\/([0-9a-z-]{1,60})\/?$/i;
/** File or page of one granule: `USCODE-2022-title42-chap21-subchapI-sec1983.htm`. */
const GOVINFO_GRANULE =
  /^\/(?:content\/pkg|app\/details)\/[^?]*\/USCODE-(\d{4})-title(\d{1,2})(-[0-9a-z-]*)\.?[a-z]{0,5}\/?$/i;

/** What the site puts before the labels of a subdivision or a rule in a fragment. */
const FRAGMENT_PREFIX = /^(?:substructure-location_|rule_[0-9a-z.]{1,8}(?:_|$))/i;

/** Another link or a citation of the Code behind white space, which is no part of an address. */
const ANOTHER = new RegExp(String.raw`(?<=\s)(?:https?:|${CODE_CITATION.source})`, 'iu');

const UNKNOWN_FORM: CitationReading = { kind: 'unparsed', reason: 'unknown_form' };

/** What a link names, and what it holds beside that. */
export interface CodeUrl {
  readonly reading: CitationReading;
  readonly setAside: SetAside;
}

/** A page, before its fragment is looked at. */
interface Page {
  /** `(2018)` */
  readonly edition?: string;
  readonly reading: CitationReading;
}

/** Percent-decodes. Undefined for a malformed escape. */
function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return;
  }
}

function readTarget(titleInUrl: string, section: string | undefined): CitationReading {
  const title = titleInUrl.toLowerCase().replace(/^0/, '');
  const isAppendix = title.endsWith('a');
  if (section === undefined) {
    return isAppendix ? { kind: 'appendix', path: [], title } : { kind: 'title', title };
  }
  const number = foldDashes(section);
  if (!isSectionNumber(number)) return UNKNOWN_FORM;
  if (isAppendix) return { kind: 'appendix', path: [], section: number, title };
  return {
    kind: 'sections',
    items: [{ kind: 'section', number, path: [] }],
    plural: false,
    title,
  };
}

function readOfficialPage(address: string): Page | undefined {
  const [, path = '', query = ''] = OFFICIAL_SITE.exec(address) ?? [];
  if (/^\/us\/usc\//i.test(path)) {
    return { reading: { kind: 'url', path: path.endsWith('/') ? path : `${path}/` } };
  }
  const granule = GRANULE.exec(query);
  if (granule) {
    const [, edition = '', title = '', section] = granule;
    const reading = readTarget(title, section);
    return /\d/.test(edition) ? { edition: `(${edition})`, reading } : { reading };
  }
  const terms = SEARCH_TERMS.exec(query);
  return terms ? { reading: readTarget(terms[1] ?? '', terms[2]) } : undefined;
}

function readCornellPage(address: string): Page | undefined {
  const path = CORNELL_SITE.exec(address)?.[1] ?? '';
  const code = CORNELL_CODE.exec(path);
  if (code) return { reading: readTarget(code[1] ?? '', code[2]) };
  const [, site = '', rule = ''] = CORNELL_RULE.exec(path) ?? [];
  const set = CORNELL_SETS.get(site.toLowerCase());
  const reading = set && readRuleCitation(formatRule(set, rule));
  return reading && { reading };
}

function readGovinfoPage(address: string): Page | undefined {
  const [, path = '', query = ''] = GOVINFO_SITE.exec(address) ?? [];
  const link = GOVINFO_LINK.exec(path);
  if (link) {
    const [, title = '', section] = link;
    const year = /[?&]year=(\d{4})(?!\d)/i.exec(query)?.[1];
    const isAppendix = /[?&]type=uscappendix(?![a-z])/i.test(query);
    const reading = readTarget(isAppendix ? `${title}a` : title, section);
    return { reading, ...(year !== undefined && { edition: `(${year})` }) };
  }
  const [, year = '', title = '', levels = ''] = GOVINFO_GRANULE.exec(path) ?? [];
  const at = levels.toLowerCase().lastIndexOf('-sec');
  if (at < 0) return;
  const isAppendix = /^-app(?![a-z])/i.test(levels);
  const reading = readTarget(isAppendix ? `${title}a` : title, levels.slice(at + 4));
  return reading.kind === 'unparsed' ? undefined : { edition: `(${year})`, reading };
}

/** Puts the labels of a fragment behind the section or rule of a page: `#c_3` is (c)(3). */
function select(reading: CitationReading, labels: readonly string[]): CitationReading | undefined {
  if (reading.kind === 'sections') {
    const [item] = reading.items;
    return item?.kind === 'section'
      ? { ...reading, items: [{ ...item, path: labels }] }
      : undefined;
  }
  if (reading.kind === 'rule') return { ...reading, path: labels };
  return reading.kind === 'appendix' && reading.section !== undefined
    ? { ...reading, path: labels }
    : undefined;
}

/**
 * Reads a link to uscode.house.gov, in its current form or the `view.xhtml` form that older
 * documents use, to the Code or the federal rules at law.cornell.edu, or to a section at
 * govinfo.gov. Undefined for a text that is no link. One with another provision behind it is refused,
 * because the answer to the link would drop that provision.
 */
export function readCodeUrl(text: string): CodeUrl | undefined {
  if (!ANY_LINK.test(text) && !BARE_LINK.test(text)) return;
  const another = ANOTHER.exec(text)?.index;
  if (another !== undefined) {
    const citation = trimClosing(
      text
        .slice(0, another)
        .trimEnd()
        .replace(/\s(?:and|or|&)$/i, ''),
    );
    const tail = text.slice(another);
    const reading: CitationReading = { kind: 'unparsed', reason: 'leftover', citation, tail };
    return { reading, setAside: NOTHING_SET_ASIDE };
  }
  const address = decode(ANY_LINK.test(text) ? text : `https://${text}`) ?? '';
  const hash = address.indexOf('#');
  const location = hash < 0 ? address : address.slice(0, hash);
  const page = readOfficialPage(location) ?? readCornellPage(location) ?? readGovinfoPage(location);
  if (!page) return { reading: UNKNOWN_FORM, setAside: NOTHING_SET_ASIDE };

  const { edition, reading } = page;
  const setAside = { ...NOTHING_SET_ASIDE, ...(edition !== undefined && { edition }) };
  const fragment = hash < 0 ? '' : address.slice(hash + 1);
  const labels = fragment.replace(FRAGMENT_PREFIX, '');
  if (labels === '') return { reading, setAside };
  const path = labels.split('_');
  const selected = path.every(isNumbered) ? select(reading, path) : undefined;
  return selected
    ? { reading: selected, setAside }
    : { reading, setAside: { ...setAside, words: [`#${fragment}`] } };
}
