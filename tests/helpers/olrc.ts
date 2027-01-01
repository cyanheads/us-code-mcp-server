/**
 * @fileoverview A stand-in for uscode.house.gov behind a `fetch`. It answers the download page and
 * the all-titles zip as the site does, conditional and partial requests included, and fails in the
 * ways a test asks for.
 * @module tests/helpers/olrc
 */

import { readFileSync } from 'node:fs';

/** Release point of the page in `tests/fixtures/olrc/`. */
export const POINT = '119-162not155';
export const PAGE_URL = 'https://uscode.house.gov/download.html';
export const ZIP_URL =
  'https://uscode.house.gov/download/releasepoints/us/pl/119/162not155/xml_uscAll@119-162not155.zip';
export const PAGE_DATE = 'Fri, 18 Dec 2026 18:30:50 GMT';

export function readPage(name: string): string {
  return readFileSync(new URL(`../fixtures/olrc/${name}`, import.meta.url), 'utf8');
}

/** The page as it reads once another release point is out. */
export function pageFor(releasePoint: string): string {
  return readPage('download.html')
    .replaceAll(POINT, releasePoint)
    .replaceAll(POINT.replace('-', '/'), releasePoint.replace('-', '/'));
}

/** Bytes that differ from place to place, so that a piece written to the wrong one shows. */
export function bytesOf(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  for (let at = 0; at < length; at++) bytes[at] = (at * 7919) % 251;
  return bytes;
}

/** What happens to one request instead of a sound answer. */
export type Fault =
  /** No connection. */
  | { readonly kind: 'refuse' }
  /** No answer until the caller gives up. */
  | { readonly kind: 'hang' }
  | { readonly kind: 'status'; readonly status: number }
  /** The connection breaks after some bytes of the body, with an error or `quietly`. */
  | { readonly after: number; readonly kind: 'cut'; readonly quietly?: boolean }
  /** The body stops after some bytes, and the connection stays open. */
  | { readonly after: number; readonly kind: 'stall' }
  /** Headers of a sound answer replaced, or left out where the value is `undefined`. */
  | { readonly headers: Readonly<Record<string, string | undefined>>; readonly kind: 'headers' }
  /** The whole file, whatever part was asked for. */
  | { readonly kind: 'whole' };

export interface OlrcRequest {
  readonly headers: Readonly<Record<string, string>>;
  readonly signal: AbortSignal | undefined;
  readonly url: string;
}

/** The body of one zip answer, sent as the test says. */
export class HeldZip {
  readonly kind = 'held';
  #controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  #rest = new Uint8Array();
  #sent = 0;
  #wanted = Promise.withResolvers<void>();

  /** Starts the answer with the part of the file that was asked for. */
  open(
    bytes: Uint8Array<ArrayBuffer>,
    signal: AbortSignal | undefined,
  ): ReadableStream<Uint8Array> {
    this.#rest = bytes;
    signal?.addEventListener('abort', () => this.#controller?.error(signal.reason), { once: true });
    return new ReadableStream<Uint8Array>(
      {
        start: (controller) => {
          this.#controller = controller;
        },
        pull: () => this.#wanted.resolve(),
      },
      { highWaterMark: 0 },
    );
  }

  /** Sends the next bytes. Settles once they are written and more are asked for. */
  async send(count: number): Promise<void> {
    await this.#wanted.promise;
    this.#wanted = Promise.withResolvers<void>();
    this.#controller?.enqueue(this.#rest.slice(this.#sent, this.#sent + count));
    this.#sent += count;
    await this.#wanted.promise;
  }

  end(): void {
    this.#controller?.close();
  }

  /** Breaks the connection. */
  cut(): void {
    this.#controller?.error(new TypeError('terminated'));
  }
}

const PIECE_BYTES = 64;
/** Pieces of a body long enough that small ones would take a test seconds. */
const LARGE_PIECE_BYTES = 1 << 16;

export class FakeOlrc {
  etag: string | undefined = '"f1bb922f438edd1:0"';
  page = readPage('download.html');
  pageDate: string | undefined = PAGE_DATE;
  zip = bytesOf(1000);
  /** For the coming requests of the page, the first one first. Sound answers follow. */
  readonly pageFaults: Fault[] = [];
  /** For the coming requests of the zip. A {@link HeldZip} is sound and sent by the test. */
  readonly zipFaults: (Fault | HeldZip)[] = [];
  /** What happens to every page request that has no fault of its own. */
  outage: Fault | undefined;
  readonly requests: OlrcRequest[] = [];
  readonly tableRequests: OlrcRequest[] = [];

  /** Offers another release point, on a page of another date. */
  publish(releasePoint: string, date = 'Mon, 21 Dec 2026 12:00:00 GMT'): void {
    this.page = pageFor(releasePoint);
    this.pageDate = date;
  }

  get pageRequests(): readonly OlrcRequest[] {
    return this.requests.filter(({ url }) => url === PAGE_URL);
  }

  get zipRequests(): readonly OlrcRequest[] {
    return this.requests.filter(({ url }) => url.endsWith('.zip'));
  }

  readonly fetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    const headers = Object.fromEntries(new Headers(init?.headers));
    const signal = init?.signal ?? undefined;
    signal?.throwIfAborted();
    if (url.includes('/classification/') || url.includes('/popularnames/')) {
      this.tableRequests.push({ headers, signal, url });
      return new Response('unavailable', { status: 404 });
    }
    this.requests.push({ headers, signal, url });
    const isPage = url === PAGE_URL;
    const fault = isPage ? (this.pageFaults.shift() ?? this.outage) : this.zipFaults.shift();
    switch (fault?.kind) {
      case 'refuse':
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
        });
      case 'hang': {
        const { promise, reject } = Promise.withResolvers<Response>();
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
        return promise;
      }
      case 'status':
        return new Response('no', { status: fault.status });
      default:
        return isPage
          ? this.#answerPage(headers, fault as Fault | undefined, signal)
          : this.#answerZip(headers, fault, signal);
    }
  };

  /** A body in pieces that ends, breaks, or stops where the fault says. */
  #body(
    bytes: Uint8Array<ArrayBuffer>,
    fault: Fault | undefined,
    signal: AbortSignal | undefined,
  ): ReadableStream<Uint8Array> {
    const limit = fault?.kind === 'cut' || fault?.kind === 'stall' ? fault.after : bytes.length;
    const step = bytes.length > LARGE_PIECE_BYTES ? LARGE_PIECE_BYTES : PIECE_BYTES;
    let sent = 0;
    return new ReadableStream<Uint8Array>(
      {
        start(controller) {
          signal?.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        },
        pull(controller) {
          if (sent < limit) {
            const piece = bytes.slice(sent, Math.min(sent + step, limit));
            sent += piece.length;
            controller.enqueue(piece);
          } else if (fault?.kind === 'cut' && !fault.quietly) {
            controller.error(new TypeError('terminated'));
          } else if (fault?.kind !== 'stall') controller.close();
        },
      },
      { highWaterMark: 0 },
    );
  }

  #answerPage(
    headers: OlrcRequest['headers'],
    fault: Fault | undefined,
    signal: AbortSignal | undefined,
  ): Response {
    const { page, pageDate } = this;
    const validator = pageDate === undefined ? {} : { 'last-modified': pageDate };
    if (pageDate !== undefined && headers['if-modified-since'] === pageDate) {
      return new Response(null, { headers: validator, status: 304 });
    }
    return new Response(this.#body(new TextEncoder().encode(page), fault, signal), {
      headers: { 'content-type': 'text/html', ...validator },
    });
  }

  #answerZip(
    headers: OlrcRequest['headers'],
    fault: Fault | HeldZip | undefined,
    signal: AbortSignal | undefined,
  ): Response {
    const { etag, zip } = this;
    const asked = /^bytes=(\d+)-$/.exec(headers.range ?? '')?.[1];
    const isSameFile = headers['if-range'] === undefined || headers['if-range'] === etag;
    const continues = asked !== undefined && isSameFile && fault?.kind !== 'whole';
    const from = continues ? Number(asked) : 0;
    const rest = zip.slice(from);
    const fields: Record<string, string | undefined> = {
      'content-length': String(rest.length),
      etag,
      ...(continues && { 'content-range': `bytes ${from}-${zip.length - 1}/${zip.length}` }),
      ...(fault?.kind === 'headers' && fault.headers),
    };
    const sent = new Headers();
    for (const [name, value] of Object.entries(fields)) {
      if (value !== undefined) sent.set(name, value);
    }
    const body =
      fault?.kind === 'held' ? fault.open(rest, signal) : this.#body(rest, fault, signal);
    return new Response(body, { headers: sent, status: continues ? 206 : 200 });
  }
}
