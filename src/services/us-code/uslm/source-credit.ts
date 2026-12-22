/**
 * @fileoverview Reads the source credit: the laws that enacted and amended a provision, with their
 * provisions, dates, and Statutes at Large pages.
 *
 * OLRC links only the first provision and the first page of an entry (`Pub. L. 111–203, title IX`
 * and `124 Stat. 1848`), so the rest is read from the words between the links.
 *
 * Also makes the official address of a public law or a Statutes at Large page.
 * @module services/us-code/uslm/source-credit
 */

import { findPrintedLaw, type LawTarget, lawTarget, trimProvision } from './law-links.js';
import { type Footnote, type RenderedText, renderText, type TextLink } from './render-text.js';
import type { UslmElement } from './uslm-node.js';

/** One law of a source credit. */
interface CreditEntry {
  /** `YYYY-MM-DD`. Absent when the credit prints none before the next law. */
  readonly date?: string;
  /** Key of the law. Absent for a Statutes at Large page that follows no linked law. */
  readonly law?: string;
  /** Printed words between the law and its date: `title IX, §§ 922(b), (c), 929A`. */
  readonly provision?: string;
  /** `124 Stat. 1848`, in order. */
  readonly statutes: readonly string[];
}

/** A credit entry and where its law stands in the text. */
interface LocatedCreditEntry {
  readonly at: number;
  readonly entry: CreditEntry;
}

interface SourceCredit {
  readonly entries: readonly LocatedCreditEntry[];
  readonly footnotes: readonly Footnote[];
  readonly text: string;
}

/** Ends the words that belong to the law before them. */
const PROVISION_END =
  /;|,? (?:and )?(?:as |temporarily |retroactively )?(?:added|amended|renumbered|restated|revised|redesignated)\b|, eff\./;
const PAGE = String.raw`\d+[A-Z]*(?:\u{2013}\d+[A-Z]*)?`;
const MORE_PAGES = new RegExp(
  String.raw`(?:, (?:and )?| and )(${PAGE}(?: to ${PAGE})?)(?=[,;.)\]]|$| and )`,
  'uy',
);
const PAGE_RANGE_END = new RegExp(String.raw` to (${PAGE})(?=[,;.)\]]|$| and )`, 'uy');
const STATUTE_LINK = /^\/us\/stat\/([^/]+)\/([^/]+)/;

/** Pages of the Statutes at Large from a linked page on. */
function readPages(text: string, link: TextLink, volume: string): string[] {
  let citation = text.slice(link.start, link.end);
  PAGE_RANGE_END.lastIndex = link.end;
  const range = PAGE_RANGE_END.exec(text);
  let at = link.end;
  if (range) {
    citation += range[0];
    at = PAGE_RANGE_END.lastIndex;
  }
  const pages = [citation];
  for (;;) {
    MORE_PAGES.lastIndex = at;
    const more = MORE_PAGES.exec(text);
    if (!more) return pages;
    pages.push(`${volume} Stat. ${more[1]}`);
    at = MORE_PAGES.lastIndex;
  }
}

/** The provision after a law's name, up to the entry's date, page, or next action. */
function readProvision(text: string, link: TextLink, limit: number): string | undefined {
  const words = text.slice(link.start, limit);
  const name = findPrintedLaw(words);
  const rest = words.slice(name && name.start < link.end - link.start ? name.end : 0);
  const end = PROVISION_END.exec(rest)?.index ?? rest.length;
  return trimProvision(rest.slice(0, end)) || undefined;
}

type EntryDraft = { -readonly [K in keyof CreditEntry]: CreditEntry[K] } & { statutes: string[] };

/** A link to a law, a link to a page, or a date, in the order printed. */
type CreditMark =
  | { readonly at: number; readonly date: string }
  | { readonly at: number; readonly law: LawTarget; readonly link: TextLink }
  | { readonly at: number; readonly link: TextLink; readonly volume: string };

function readMarks({ dates, links }: RenderedText): CreditMark[] {
  const marks: CreditMark[] = [];
  for (const link of links) {
    const law = lawTarget(link.href);
    const volume = law ? undefined : STATUTE_LINK.exec(link.href)?.[1];
    if (law) marks.push({ at: link.start, law, link });
    else if (volume) marks.push({ at: link.start, link, volume });
  }
  for (const { date, start } of dates) {
    // A date inside a link is part of an act's name.
    if (!links.some((link) => link.start <= start && start < link.end)) {
      marks.push({ at: start, date });
    }
  }
  return marks.sort((a, b) => a.at - b.at);
}

/** Reads the `sourceCredit` element of a unit. */
export function readSourceCredit(element: UslmElement): SourceCredit {
  const rendered = renderText(element.children);
  const { footnotes, text } = rendered;
  const marks = readMarks(rendered);
  const entries: { readonly at: number; readonly entry: EntryDraft }[] = [];
  let current: EntryDraft | undefined;
  let lastEnd = 0;
  const open = (at: number, start: Omit<EntryDraft, 'statutes'>): EntryDraft => {
    const entry: EntryDraft = { ...start, statutes: [] };
    entries.push({ at, entry });
    return entry;
  };
  for (const [index, mark] of marks.entries()) {
    // A semicolon closes an entry. A page or date after it belongs to something OLRC does not link,
    // such as a reorganization plan.
    if (text.slice(lastEnd, mark.at).includes(';')) current = undefined;
    if ('date' in mark) {
      if (current?.law && !current.date && current.statutes.length === 0) {
        if (!text.slice(0, mark.at).endsWith('eff. ')) current.date = mark.date;
      }
      continue;
    }
    const { link } = mark;
    if ('law' in mark) {
      const provision = readProvision(text, link, marks[index + 1]?.at ?? text.length);
      current = open(link.start, { ...mark.law, ...(provision && { provision }) });
    } else {
      current ??= open(link.start, {});
      current.statutes.push(...readPages(text, link, mark.volume));
    }
    lastEnd = link.end;
  }
  return { text, footnotes, entries };
}

/** GovInfo serves a law's text from the 104th Congress on, and answers 400 for earlier ones. */
const FIRST_LINKED_CONGRESS = 104;
/** Last volume of the Statutes at Large that GovInfo resolves. */
const LAST_LINKED_VOLUME = 138;

/** Official text of a public law, where one can be linked. */
export function lawUrl(law: string): string | undefined {
  const [, congress, number] = /^(\d+)-(\d+)$/.exec(law) ?? [];
  if (!congress || Number(congress) < FIRST_LINKED_CONGRESS) return;
  return `https://www.govinfo.gov/link/plaw/${congress}/public/${number}?link-type=html`;
}

/** Official page of a Statutes at Large citation, where volume and page are plain numbers. */
export function statuteUrl(citation: string): string | undefined {
  const [, volume, page] = /^(\d+) Stat\. (\d+)$/.exec(citation) ?? [];
  if (!volume || Number(volume) < 1 || Number(volume) > LAST_LINKED_VOLUME) return;
  return `https://www.govinfo.gov/link/statute/${volume}/${page}`;
}
