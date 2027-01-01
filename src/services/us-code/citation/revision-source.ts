/**
 * @fileoverview Source numbers in OLRC's Historical and Revision Notes.
 * @module services/us-code/citation/revision-source
 */

import { isSectionNumber, sortKey } from './section-number.js';

/** A revision table may list the note to a former section separately from the section itself. */
export interface RevisionSection {
  readonly citation: string;
  readonly isNote: boolean;
}

/** Candidate phrases for both the index lookup and the follow-up notes search. */
export function revisionQuery(title: string, number: string): string {
  if (/^\d+$/.test(title))
    return `"${title}:${number}" OR "${title} U.S.C. ${number}" OR ("Based on" "${title}" "${number}")`;
  if (title.endsWith(' App.')) return `"${title}:${number}" OR ("Based on" "${title}" "${number}")`;
  return `"${title} \u{a7} ${number}" OR "${title} Sec. ${number}"`;
}

const SOURCE =
  /^(?:(\d{1,2}(?: App\.)?)(?:: ?| U\.S\.C\. )|(?:5 U\.S\.C\. App\. \()?([A-Z]{3,4}) (?:\u{a7}|Sec\.) )(\d[0-9A-Za-z\u{2013}-]*)(?=$|[ ().,;])/u;

/** Commas inside parentheses can introduce citations that only explain applicability. */
function* sourcesIn(cell: string): Generator<string> {
  let start = 0;
  let depth = 0;
  for (const { 0: token, index } of cell.matchAll(/[()[\],;/]| and /g)) {
    if (token === '(' || token === '[') depth++;
    else if (token === ')' || token === ']') depth = Math.max(0, depth - 1);
    else if (!depth || token === '/') {
      yield cell.slice(start, index).trim();
      start = index + token.length;
      depth = 0;
    }
  }
  yield cell.slice(start).trim();
}

/**
 * Older revisions introduce their source instead of printing a table. Each list has its own
 * title, before the edition or after the numbers. Stop before the acts and editorial discussion.
 */
function* proseSources(line: string): Generator<string> {
  const lead = line
    .replace(/ (?:\((?!\w+\))|(?<=[a-z\d]{2}\. )[A-Z][a-z]+ ).*$/u, '')
    .replaceAll(/(?:,? )?\(\w+\)/gu, '')
    .replaceAll(/, (?:first and second paragraphs|Art\. \d+),/gu, '')
    .replaceAll(/ \[§ (\d+[a-z]*)\]/giu, ', $1')
    .replaceAll(
      /(?:title )?(\d+),? U\. ?S\. ?(?:C\.|Code),? \d{4},? ed\.[,;]? (?:Supp\. [IVX]+, )?(?=§)/giu,
      'title $1 ',
    );
  const lists =
    /(?:title (\d+) )?(\bsections?|§§?) (\d[\da-z–-]*(?: note)?(?:(?:, (?:and )?| and )\d[\da-z–-]*(?: note)?)*)(?:,? (?:of )?title (\d+)(, App\.)?)?/giu;
  for (const [, before, label, list, after, appendix] of lead.matchAll(lists)) {
    if (!(before || after) || !list || !label) continue;
    const title = `${before ?? after}${appendix ? ' App.' : ''}`;
    for (const item of list.split(/, (?:and )?| and /)) {
      // Plural lists can mix ranges with intact numbers such as 726–1.
      const dash = item.indexOf('–');
      if (dash > 0 && /(?:s|§§)$/i.test(label)) {
        const first = item.slice(0, dash);
        const last = item.slice(dash + 1);
        if (isSectionNumber(first) && isSectionNumber(last) && sortKey(first) < sortKey(last)) {
          yield `${title}:${first}`;
          yield `${title}:${last}`;
          continue;
        }
      }
      yield `${title}:${item}`;
    }
  }
}

/** The source is the second column. Some notes print a flat row or a “Based on” line. */
export function revisionSource(
  text: string,
  title: string,
  number: string,
): 'section' | 'note' | undefined {
  let found: 'note' | undefined;
  const wanted = number.toLowerCase().replaceAll('-', '\u{2013}');
  for (const line of text.split('\n')) {
    const cell = line.startsWith('|')
      ? line.split('|')[2]
      : /^(?:Based on |[0-9][0-9A-Za-z]*(?:\([^()]+\))* )(.+)/.exec(line)?.[1];
    if (!cell) continue;
    const entries = line.startsWith('Based on ')
      ? [...sourcesIn(cell), ...proseSources(line)]
      : sourcesIn(cell);
    for (const entry of entries) {
      const match = SOURCE.exec(entry);
      if (!match || (match[1] ?? match[2]) !== title) continue;
      if (match[3]?.toLowerCase().replaceAll('-', '\u{2013}') !== wanted) continue;
      if (!/^\)? ?\(?note\b/i.test(entry.slice(match[0].length))) return 'section';
      found = 'note';
    }
  }
  return found;
}
