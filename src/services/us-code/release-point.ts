/**
 * @fileoverview Finds the current release point of the Code on OLRC's download page.
 * @module services/us-code/release-point
 */

import { httpErrorFromResponse, withRetry } from '@cyanheads/mcp-ts-core/utils';
import { IndexProblem } from './index-problem.js';
import type { ReleaseInfo } from './types.js';
import { Watchdog } from './watchdog.js';

const HOST = 'uscode.house.gov';
const PAGE_URL = `https://${HOST}/download.html`;

const ATTEMPTS = 3;
const ATTEMPT_LIMIT_MS = 15_000;
const TOTAL_LIMIT_MS = 45_000;

/** The all-titles file. The release point is everything after `@`, up to the extension. */
const ALL_TITLES_LINK = /\bhref\s*=\s*["']([^"']*xml_uscAll@(\d+-[^/"']+?)\.zip)["']/gi;
const TITLE_LINK = /\bxml_usc(\d+a?)@[^/"']+?\.zip["']/gi;
/**
 * The period that ends the sentence is not followed by a digit or a lower-case word (`Dec. 12`).
 */
const CURRENCY_SENTENCE =
  /All files are current through (Public Law .{1,300}?)\.(?= ?[^ \d\p{Ll}]| ?$)/u;
/** `162not155`: through law 162, without law 155. */
const PLAIN_POINT = /^(\d+)-(\d+)((?:not\d+)*)$/;

/** A law the text lacks. Check both sources since the sentence can be absent or more specific. */
export function outsideEdition(
  law: string,
  { currentThrough, releasePoint }: ReleaseInfo,
): 'excluded' | 'later' | undefined {
  const [, congress, number] = /^(\d+)-(\d+)$/.exec(law) ?? [];
  if (!congress || !number) return;
  const [point, ...excluded] = releasePoint.split('not');
  const [lastCongress, lastNumber] = point?.split('-') ?? [];
  const exceptions = currentThrough.split(/\bexcept\b/i)[1] ?? '';
  if (
    (congress === lastCongress && excluded.includes(number)) ||
    Array.from(exceptions.matchAll(/(\d+)[-–](\d+)/gu), ([, c, n]) => `${c}-${n}`).includes(law)
  )
    return 'excluded';
  if (
    Number(congress) > Number(lastCongress) ||
    (congress === lastCongress && Number(number) > Number(lastNumber))
  )
    return 'later';
  return;
}

/** What the download page offers. */
export interface PublishedRelease extends ReleaseInfo {
  /** Titles and appendices listed one by one, which the all-titles file must hold: `42`, `18a`. */
  readonly titles: readonly string[];
  /** Whether `currentThrough` is OLRC's sentence, or was made from the release point without it. */
  readonly wording: 'derived' | 'published';
  readonly zipUrl: string;
}

/** Text of a page on one line, without markup. */
function plainText(html: string): string {
  return html
    .replace(/<[^<>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ');
}

/** `119-162not155` in OLRC's words, or as it is when the shape is unknown. */
function describePoint(releasePoint: string): string {
  const [, congress, law, without = ''] = PLAIN_POINT.exec(releasePoint) ?? [];
  if (!congress || !law) return releasePoint;
  const through = `Public Law ${congress}-${law}`;
  const omitted = without
    .split('not')
    .slice(1)
    .map((number) => `Public Law ${congress}-${number}`);
  return omitted.length ? `${through}, except for ${omitted.join(' and ')}` : through;
}

/**
 * Reads the download page.
 *
 * @throws {IndexProblem} `link_missing` when it links no all-titles XML file on OLRC's host.
 */
export function parseDownloadPage(html: string): PublishedRelease {
  for (const [, href = '', releasePoint = ''] of html.matchAll(ALL_TITLES_LINK)) {
    const url = URL.parse(href, PAGE_URL);
    if (url?.protocol !== 'https:' || url.host !== HOST) continue;
    const sentence = CURRENCY_SENTENCE.exec(plainText(html))?.[1]?.trim();
    const titles = Array.from(html.matchAll(TITLE_LINK), ([, title = '']) =>
      title.replace(/^0+/, '').toLowerCase(),
    );
    return {
      currentThrough: sentence ?? describePoint(releasePoint),
      releasePoint,
      titles: [...new Set(titles)],
      wording: sentence ? 'published' : 'derived',
      zipUrl: url.href,
    };
  }
  throw new IndexProblem(
    'link_missing',
    'The OLRC download page no longer lists an all-titles XML file.',
  );
}

export interface PageRequest {
  readonly fetch: typeof globalThis.fetch;
  /** `Last-Modified` of the page when it was last read. The page ignores `If-None-Match`. */
  readonly modifiedSince?: string | undefined;
  readonly signal: AbortSignal;
  readonly userAgent: string;
}

/** The page as fetched. */
interface DownloadPage {
  readonly html: string;
  readonly lastModified?: string;
}

/**
 * Fetches the download page, or nothing when it has not changed since `modifiedSince`.
 *
 * @throws {IndexProblem} `unreachable` when no attempt gets the page.
 * @throws the reason of `signal` once it aborts.
 */
export async function fetchDownloadPage(request: PageRequest): Promise<DownloadPage | undefined> {
  const { modifiedSince, signal, userAgent } = request;
  try {
    return await withRetry(
      async (attempt) => {
        using limit = new Watchdog(ATTEMPT_LIMIT_MS, 'The download page took too long to answer.');
        const response = await request.fetch(PAGE_URL, {
          headers: {
            'User-Agent': userAgent,
            ...(modifiedSince && { 'If-Modified-Since': modifiedSince }),
          },
          signal: AbortSignal.any([attempt.signal, limit.signal]),
        });
        if (response.status === 304 && modifiedSince) return;
        if (!response.ok) throw await httpErrorFromResponse(response, { service: 'OLRC' });
        const html = await response.text();
        const lastModified = response.headers.get('last-modified');
        return { html, ...(lastModified && { lastModified }) };
      },
      {
        deadlineMs: TOTAL_LIMIT_MS,
        maxRetries: ATTEMPTS - 1,
        operation: 'FetchDownloadPage',
        signal,
      },
    );
  } catch (error) {
    signal.throwIfAborted();
    throw new IndexProblem('unreachable', undefined, { cause: error });
  }
}
