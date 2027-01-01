/**
 * @fileoverview Tests for reading OLRC's download page: what it offers, and how it is asked for.
 * @module tests/services/us-code/release-point.test
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexProblem } from '@/services/us-code/index-problem.js';
import { fetchDownloadPage, parseDownloadPage } from '@/services/us-code/release-point.js';
import { FakeOlrc, PAGE_DATE, PAGE_URL, readPage } from '../../helpers/olrc.js';
import { countWork } from '../../helpers/work-meter.js';

const page = readPage('download.html');

/** A page with one link and one sentence. */
const written = ({
  href = 'download/xml_uscAll@119-163.zip',
  sentence = '',
}: {
  href?: string;
  sentence?: string;
}) => `<p>${sentence}</p>\n<a href="${href}">[XML]</a>`;

describe('the page of a release point', () => {
  it('gives the point, its wording, and the address of the zip', () => {
    expect(parseDownloadPage(page)).toMatchObject({
      releasePoint: '119-162not155',
      currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
      wording: 'published',
      zipUrl:
        'https://uscode.house.gov/download/releasepoints/us/pl/119/162not155/xml_uscAll@119-162not155.zip',
    });
  });

  it('lists each title with a file once, appendices included and the reserved title 53 left out', () => {
    expect(parseDownloadPage(page).titles.join(' ')).toBe(
      '1 2 3 4 5 5a 6 7 8 9 10 11 11a 12 13 14 15 16 17 18 18a 19 20 21 22 23 24 25 26 27 28 28a 29 30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 50a 51 52 54',
    );
  });

  it('words the point itself when only the sentence is missing', () => {
    expect(parseDownloadPage(readPage('download-no-sentence.html'))).toMatchObject({
      releasePoint: '119-162not155',
      currentThrough: 'Public Law 119-162, except for Public Law 119-155',
      wording: 'derived',
    });
  });

  it.each([
    ['119-163', 'Public Law 119-163'],
    ['119-162not155', 'Public Law 119-162, except for Public Law 119-155'],
    [
      '119-164not155not163',
      'Public Law 119-164, except for Public Law 119-155 and Public Law 119-163',
    ],
    // Shapes OLRC has not used.
    ['119-162not155,157', '119-162not155,157'],
    ['119-162u1', '119-162u1'],
  ])('derives the wording of %s', (releasePoint, currentThrough) => {
    const html = written({ href: `x/xml_uscAll@${releasePoint}.zip` });
    expect(parseDownloadPage(html)).toMatchObject({ currentThrough, releasePoint });
  });

  it.each([
    [
      'a sentence that ends the paragraph',
      'All files are current through Public Law 119-163.',
      'Public Law 119-163',
    ],
    [
      'an abbreviated month',
      'All files are current through Public Law 119-163 (Dec. 19, 2026), except for Public Law 119-155. Titles in <b>bold</b> have changed.',
      'Public Law 119-163 (Dec. 19, 2026), except for Public Law 119-155',
    ],
    [
      'markup and line breaks inside the sentence',
      'All files are\n  current&nbsp;through <b>Public Law</b> 119-163. Titles in bold have changed.',
      'Public Law 119-163',
    ],
  ])('reads %s', (_, sentence, currentThrough) => {
    expect(parseDownloadPage(written({ sentence }))).toMatchObject({
      currentThrough,
      wording: 'published',
    });
  });
});

describe('a damaged page', () => {
  it('takes work that grows with its length', () => {
    const work = (length: number) =>
      countWork(() => parseDownloadPage(`${'<'.repeat(length)}${written({})}`));
    expect(work(2000)).toBeLessThan(work(500) * 6);
  });
});

describe('a page without a usable link', () => {
  const problemOf = (html: string): unknown => {
    try {
      return parseDownloadPage(html);
    } catch (error) {
      return error;
    }
  };

  it.each([
    ['the all-titles XML link is gone', readPage('download-no-link.html')],
    ['the page is another one', '<html><body>Down for maintenance.</body></html>'],
    ['the page is empty', ''],
  ])('is a missing link when %s', (_, html) => {
    const problem = problemOf(html);
    expect(problem).toBeInstanceOf(IndexProblem);
    expect(problem).toMatchObject({
      code: 'link_missing',
      message: 'The OLRC download page no longer lists an all-titles XML file.',
    });
  });

  it.each([
    'https://example.com/xml_uscAll@119-163.zip',
    '//example.com/xml_uscAll@119-163.zip',
    'https://uscode.house.gov.example.com/xml_uscAll@119-163.zip',
    'https://not-uscode.house.gov/xml_uscAll@119-163.zip',
    'https://uscode.house.gov@example.com/xml_uscAll@119-163.zip',
    'https://uscode.house.gov:8443/xml_uscAll@119-163.zip',
    'http://uscode.house.gov/xml_uscAll@119-163.zip',
  ])('does not take the file from %s', (href) => {
    expect(problemOf(written({ href }))).toMatchObject({ code: 'link_missing' });
  });

  it('passes over a link to another host and takes the one to OLRC', () => {
    const html =
      written({ href: 'https://example.com/xml_uscAll@119-999.zip' }) +
      written({ href: 'https://uscode.house.gov/a/xml_uscAll@119-163.zip' });
    expect(parseDownloadPage(html)).toMatchObject({
      releasePoint: '119-163',
      zipUrl: 'https://uscode.house.gov/a/xml_uscAll@119-163.zip',
    });
  });
});

describe('asking for the page', () => {
  let olrc: FakeOlrc;
  const life = new AbortController();
  const ask = (options: { modifiedSince?: string; signal?: AbortSignal } = {}) =>
    fetchDownloadPage({
      fetch: olrc.fetch,
      signal: life.signal,
      userAgent: 'us-code-mcp-server/0.1.0',
      ...options,
    });
  /** The outcome of a request, with a rejection that is never unhandled meanwhile. */
  const settled = (request: Promise<unknown>) => {
    const outcome: { error?: unknown; isSettled: boolean; value?: unknown } = { isSettled: false };
    request.then(
      (value) => Object.assign(outcome, { isSettled: true, value }),
      (error: unknown) => Object.assign(outcome, { isSettled: true, error }),
    );
    return outcome;
  };

  beforeEach(() => {
    olrc = new FakeOlrc();
    vi.useFakeTimers();
    // Waits between attempts are then 1 s and 2 s exactly.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('returns the page and its date, and names the server', async () => {
    expect(await ask()).toEqual({ html: page, lastModified: PAGE_DATE });
    expect(olrc.requests.map(({ headers, url }) => ({ headers, url }))).toEqual([
      { headers: { 'user-agent': 'us-code-mcp-server/0.1.0' }, url: PAGE_URL },
    ]);
  });

  it('returns nothing when the page has not changed since the date it had', async () => {
    expect(await ask({ modifiedSince: PAGE_DATE })).toBeUndefined();
    expect(olrc.requests[0]?.headers['if-modified-since']).toBe(PAGE_DATE);
  });

  it('returns a page that has no date', async () => {
    olrc.pageDate = undefined;
    expect(await ask()).toEqual({ html: page });
  });

  it('asks again after a dropped connection and a server error', async () => {
    olrc.pageFaults.push({ kind: 'refuse' }, { kind: 'status', status: 503 });
    const asked = ask();
    await vi.advanceTimersByTimeAsync(3000);
    expect((await asked)?.html).toBe(page);
    expect(olrc.requests).toHaveLength(3);
  });

  it('gives up after three attempts', async () => {
    olrc.outage = { kind: 'refuse' };
    const outcome = settled(ask());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(olrc.requests).toHaveLength(3);
    expect(outcome.error).toBeInstanceOf(IndexProblem);
    expect(outcome.error).toMatchObject({
      code: 'unreachable',
      message: 'Could not reach uscode.house.gov.',
    });
  });

  it('does not repeat a request that was refused for good', async () => {
    olrc.outage = { kind: 'status', status: 403 };
    const outcome = settled(ask());
    await vi.advanceTimersByTimeAsync(60_000);
    expect(olrc.requests).toHaveLength(1);
    expect(outcome.error).toMatchObject({ code: 'unreachable' });
  });

  it('does not take "unchanged" for an answer when it never had the page', async () => {
    const unchanged: typeof fetch = async () => new Response(null, { status: 304 });
    const outcome = settled(
      fetchDownloadPage({ fetch: unchanged, signal: life.signal, userAgent: 'x' }),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(outcome.error).toMatchObject({ code: 'unreachable' });
  });

  it('ends an attempt after 15 s without an answer', async () => {
    olrc.pageFaults.push({ kind: 'hang' });
    const asked = ask();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(olrc.requests[0]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(olrc.requests[0]?.signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await asked)?.html).toBe(page);
    expect(olrc.requests).toHaveLength(2);
  });

  it('counts a body that stops halfway toward the 15 s', async () => {
    olrc.pageFaults.push({ kind: 'stall', after: 500 });
    const asked = ask();
    await vi.advanceTimersByTimeAsync(16_000);
    expect((await asked)?.html).toBe(page);
    expect(olrc.requests).toHaveLength(2);
  });

  it('gives up after 45 s in all', async () => {
    olrc.outage = { kind: 'hang' };
    const outcome = settled(ask());
    await vi.advanceTimersByTimeAsync(44_999);
    expect(outcome.isSettled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(outcome.error).toMatchObject({ code: 'unreachable' });
    // The third attempt began at 33 s and did not get its whole 15 s.
    expect(olrc.requests).toHaveLength(3);
  });

  it.each([
    ['during an attempt', { kind: 'hang' }, 5000],
    ['between two attempts', { kind: 'refuse' }, 500],
  ] as const)('ends with the reason of the caller, %s', async (_, fault, afterMs) => {
    olrc.outage = fault;
    const caller = new AbortController();
    const outcome = settled(ask({ signal: caller.signal }));
    await vi.advanceTimersByTimeAsync(afterMs);
    const reason = new Error('The server is stopping.');
    caller.abort(reason);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(outcome.error).toBe(reason);
    expect(olrc.requests).toHaveLength(1);
  });
});
