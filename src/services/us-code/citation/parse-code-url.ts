/**
 * @fileoverview Reads links to the pages of the United States Code that documents carry.
 * @module services/us-code/citation/parse-code-url
 */

import { foldDashes } from './normalize-citation.js';
import type { CitationReading } from './parsed-citation.js';
import { isSectionNumber } from './section-number.js';

const OFFICIAL_SITE = /^https?:\/\/(?:www\.)?uscode\.house\.gov(\/[^?#]*)(.*)$/is;
const GRANULE =
  /granuleid:USC-(prelim|\d{4})-title(\d{1,2}a?)(?:-section([0-9a-z-]{1,60}))?(?![0-9a-z-])/i;
const SEARCH_TERMS = /title:(\d{1,2}a?)[ +]{1,4}section:([0-9a-z-]{1,60})(?![0-9a-z-])/i;
const CORNELL =
  /^https?:\/\/(?:www\.)?law\.cornell\.edu\/uscode\/text\/(\d{1,2}a?)(?:\/([0-9a-z-]{1,60}))?\/?(?:[?#].*)?$/is;

const UNKNOWN_FORM: CitationReading = { kind: 'unparsed', reason: 'unknown_form' };

/** A link, and the edition it asked for. */
export interface CodeUrl {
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

/**
 * Reads a link to uscode.house.gov, in its current form or the `view.xhtml` form that older
 * documents use, or to the Code at law.cornell.edu.
 */
export function readCodeUrl(url: string): CodeUrl {
  const address = decode(url);
  if (address === undefined) return { reading: UNKNOWN_FORM };

  const official = OFFICIAL_SITE.exec(address);
  if (official) {
    const [, path = '', query = ''] = official;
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
    return { reading: terms ? readTarget(terms[1] ?? '', terms[2]) : UNKNOWN_FORM };
  }

  const cornell = CORNELL.exec(address);
  return { reading: cornell ? readTarget(cornell[1] ?? '', cornell[2]) : UNKNOWN_FORM };
}
