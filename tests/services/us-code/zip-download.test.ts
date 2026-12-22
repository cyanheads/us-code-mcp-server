/**
 * @fileoverview Tests for the resumable download. The file it writes is a real one, and time passes
 * only when a test says so.
 * @module tests/services/us-code/zip-download.test
 */

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IndexProblem } from '@/services/us-code/index-problem.js';
import { type DownloadProgress, downloadZip } from '@/services/us-code/zip-download.js';
import { bytesOf, FakeOlrc, HeldZip, ZIP_URL } from '../../helpers/olrc.js';
import { startClock, type TestClock, turn, until } from '../../helpers/real-io.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';

const ETAG = '"f1bb922f438edd1:0"';
const root = temporaryDirectory();
let made = 0;

let directory: string;
let olrc: FakeOlrc;
let caller: AbortController;
let clock: TestClock;
let progress: DownloadProgress[];

const path = () => join(directory, 'download.zip.part');
const statePath = () => join(directory, 'download.zip.json');
const onDisk = () => new Uint8Array(readFileSync(path()));

/** Leaves the first bytes of a file as an earlier download would have. */
function leave(bytes: Uint8Array, state: unknown): void {
  writeFileSync(path(), bytes);
  writeFileSync(statePath(), typeof state === 'string' ? state : JSON.stringify(state));
}

interface Outcome {
  error?: unknown;
  isSettled: boolean;
}

function start(): Outcome {
  const outcome: Outcome = { isSettled: false };
  downloadZip({
    fetch: olrc.fetch,
    onProgress: (step) => progress.push(step),
    path: path(),
    signal: caller.signal,
    statePath: statePath(),
    url: ZIP_URL,
    userAgent: 'us-code-mcp-server/0.1.0',
  }).then(
    () => Object.assign(outcome, { isSettled: true }),
    (error: unknown) => Object.assign(outcome, { error, isSettled: true }),
  );
  return outcome;
}

/** Runs a download to its end. */
async function download(): Promise<Outcome> {
  const outcome = start();
  await clock.runUntil(() => outcome.isSettled);
  return outcome;
}

const ranges = () =>
  olrc.requests.map(({ headers }) => [headers.range, headers['if-range']] as const);

beforeEach(() => {
  directory = join(root, String(++made));
  mkdirSync(directory);
  olrc = new FakeOlrc();
  caller = new AbortController();
  progress = [];
  clock = startClock('2026-12-22T12:00:00Z');
});
afterEach(() => {
  caller.abort();
  clock.stop();
});

describe('a download from the beginning', () => {
  it('writes the whole file and reports every piece', async () => {
    olrc.zip = bytesOf(150);
    expect(await download()).toEqual({ isSettled: true });
    expect(onDisk()).toEqual(bytesOf(150));
    expect(progress).toEqual([
      { done: 0, total: 150 },
      { done: 64, total: 150 },
      { done: 128, total: 150 },
      { done: 150, total: 150 },
    ]);
  });

  it('asks for an answer that is not compressed, names the server, and asks for no part', async () => {
    await download();
    expect(olrc.requests.map(({ headers, url }) => ({ headers, url }))).toEqual([
      {
        headers: { 'accept-encoding': 'identity', 'user-agent': 'us-code-mcp-server/0.1.0' },
        url: ZIP_URL,
      },
    ]);
  });
});

describe('a download that was cut', () => {
  it.each([
    ['with an error', false],
    ['without one', true],
  ])('continues where the connection ended %s', async (_, quietly) => {
    olrc.zipFaults.push({ kind: 'cut', after: 300, quietly }, { kind: 'cut', after: 77, quietly });
    expect(await download()).toEqual({ isSettled: true });
    expect(ranges()).toEqual([
      [undefined, undefined],
      ['bytes=300-', ETAG],
      ['bytes=377-', ETAG],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
    expect(progress.at(-1)).toEqual({ done: 1000, total: 1000 });
  });

  it('continues what an earlier call left on disk', async () => {
    leave(bytesOf(1000).slice(0, 640), { etag: ETAG, totalBytes: 1000 });
    await download();
    expect(ranges()).toEqual([['bytes=640-', ETAG]]);
    expect(progress[0]).toEqual({ done: 640, total: 1000 });
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('asks for nothing when the earlier call had finished the file', async () => {
    leave(bytesOf(1000), { etag: ETAG, totalBytes: 1000 });
    expect(await download()).toEqual({ isSettled: true });
    expect(olrc.requests).toEqual([]);
  });

  it('starts over when the server sends the whole file instead of the rest', async () => {
    leave(bytesOf(1000).slice(0, 640), { etag: ETAG, totalBytes: 1000 });
    olrc.zipFaults.push({ kind: 'whole' });
    await download();
    expect(progress[0]).toEqual({ done: 0, total: 1000 });
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('starts over when the file on the server is another one, and continues that one', async () => {
    leave(new Uint8Array(640).fill(255), { etag: '"older"', totalBytes: 900 });
    olrc.zipFaults.push({ kind: 'cut', after: 500 });
    await download();
    expect(ranges()).toEqual([
      ['bytes=640-', '"older"'],
      ['bytes=500-', ETAG],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('starts over when the rest belongs to a file of another length', async () => {
    leave(bytesOf(640), { etag: ETAG, totalBytes: 900 });
    await download();
    expect(ranges()).toEqual([
      ['bytes=640-', ETAG],
      [undefined, undefined],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it.each([
    ['another place', 'bytes 0-359/1000'],
    ['no place', undefined],
    ['no length', 'bytes 640-999/*'],
  ])('starts over when a partial answer names %s', async (_, range) => {
    leave(bytesOf(1000).slice(0, 640), { etag: ETAG, totalBytes: 1000 });
    olrc.zipFaults.push({ kind: 'headers', headers: { 'content-range': range } });
    await download();
    expect(ranges()).toEqual([
      ['bytes=640-', ETAG],
      [undefined, undefined],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it.each([
    ['no ETag', undefined],
    ['a weak ETag', 'W/"f1bb922f438edd1:0"'],
  ])(
    'starts over when the server gives %s, which cannot tie two answers together',
    async (_, etag) => {
      olrc.etag = etag;
      olrc.zipFaults.push({ kind: 'cut', after: 300 });
      await download();
      expect(ranges()).toEqual([
        [undefined, undefined],
        [undefined, undefined],
      ]);
      expect(onDisk()).toEqual(bytesOf(1000));
    },
  );

  it.each([
    ['is damaged', '{"etag":'],
    ['has another shape', { etag: ETAG, totalBytes: '1000' }],
    ['names a shorter file than the one on disk', { etag: ETAG, totalBytes: 500 }],
  ])('starts over when the state on disk %s', async (_, state) => {
    leave(new Uint8Array(640).fill(255), state);
    await download();
    expect(ranges()).toEqual([[undefined, undefined]]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });
});

describe('a length that disagrees', () => {
  it('gets the rest when the body is shorter than the answer said', async () => {
    olrc.zipFaults.push({ kind: 'cut', after: 990, quietly: true });
    await download();
    expect(ranges()).toEqual([
      [undefined, undefined],
      ['bytes=990-', ETAG],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('starts over when the body is longer than the answer said', async () => {
    olrc.zipFaults.push({ kind: 'headers', headers: { 'content-length': '900' } });
    await download();
    expect(ranges()).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('writes nothing past the length the answer said', async () => {
    olrc.zipFaults.push({ kind: 'headers', headers: { 'content-length': '300' } });
    await download();
    expect(progress.filter(({ done, total }) => done > total)).toEqual([]);
    expect(progress.at(-1)).toEqual({ done: 1000, total: 1000 });
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('never accepts a file whose length the server does not say', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      olrc.zipFaults.push({ kind: 'headers', headers: { 'content-length': undefined } });
    }
    expect((await download()).error).toMatchObject({ code: 'download_unfinished' });
    expect(olrc.requests).toHaveLength(5);
  });
});

describe('giving up', () => {
  it('ends after five attempts and keeps what arrived', async () => {
    for (const after of [100, 20, 3, 200, 50]) olrc.zipFaults.push({ kind: 'cut', after });
    const { error } = await download();
    expect(error).toBeInstanceOf(IndexProblem);
    expect(error).toMatchObject({
      code: 'download_unfinished',
      message: 'The download from uscode.house.gov did not finish.',
    });
    expect(ranges().map(([range]) => range)).toEqual([
      undefined,
      'bytes=100-',
      'bytes=120-',
      'bytes=123-',
      'bytes=323-',
    ]);
    expect(onDisk()).toEqual(bytesOf(1000).slice(0, 373));

    await download();
    expect(ranges().at(-1)).toEqual(['bytes=373-', ETAG]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('does not repeat a request that was refused for good', async () => {
    olrc.zipFaults.push({ kind: 'status', status: 404 });
    expect((await download()).error).toMatchObject({ code: 'download_unfinished' });
    expect(olrc.requests).toHaveLength(1);
  });

  it('asks again after a dropped connection and a server error', async () => {
    olrc.zipFaults.push({ kind: 'refuse' }, { kind: 'status', status: 503 });
    expect(await download()).toEqual({ isSettled: true });
    expect(olrc.requests).toHaveLength(3);
  });
});

describe('time limits', () => {
  it('ends an attempt 30 s after the last byte and continues from there', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const outcome = start();
    await held.send(200);
    await clock.advance(29_999);
    expect(olrc.requests[0]?.signal?.aborted).toBe(false);
    await clock.advance(1);
    expect(olrc.requests[0]?.signal?.aborted).toBe(true);
    await clock.runUntil(() => outcome.isSettled);
    expect(ranges().at(-1)).toEqual(['bytes=200-', ETAG]);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('ends an attempt 30 s after a request that nobody answers', async () => {
    olrc.zipFaults.push({ kind: 'hang' });
    const outcome = start();
    await until(() => olrc.requests.length === 1);
    await clock.advance(29_999);
    expect(olrc.requests[0]?.signal?.aborted).toBe(false);
    await clock.advance(1);
    expect(olrc.requests[0]?.signal?.aborted).toBe(true);
    await clock.runUntil(() => outcome.isSettled);
    expect(olrc.requests).toHaveLength(2);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('lets a slow download go on as long as bytes keep coming', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const outcome = start();
    for (let piece = 0; piece < 100; piece++) {
      await held.send(10);
      await clock.advance(29_000);
    }
    held.end();
    await until(() => outcome.isSettled);
    expect(outcome).toEqual({ isSettled: true });
    expect(olrc.requests).toHaveLength(1);
    expect(onDisk()).toEqual(bytesOf(1000));
  });

  it('ends after 60 minutes however steadily bytes come, and keeps them', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const outcome = start();
    for (let second = 0; second < 3580; second += 20) {
      await held.send(1);
      await clock.advance(20_000);
    }
    await held.send(1);
    await clock.advance(19_999);
    await turn();
    expect(outcome.isSettled).toBe(false);
    await clock.advance(1);
    await until(() => outcome.isSettled);
    expect(outcome.error).toMatchObject({ code: 'download_unfinished' });
    expect(olrc.requests).toHaveLength(1);
    expect(onDisk()).toEqual(bytesOf(1000).slice(0, 180));
  });
});

describe('stopping', () => {
  it.each([
    ['while bytes arrive', 200, 0],
    ['between two attempts', undefined, 500],
  ])(
    'ends with the reason of the caller %s and keeps the partial file',
    async (_, sent, afterMs) => {
      const held = new HeldZip();
      if (sent === undefined) olrc.zipFaults.push({ kind: 'cut', after: 200 });
      else olrc.zipFaults.push(held);
      const outcome = start();
      if (sent !== undefined) await held.send(sent);
      else await until(() => clock.retryWaits === 1);
      await clock.advance(afterMs);
      const reason = new Error('The server is stopping.');
      caller.abort(reason);
      await until(() => outcome.isSettled);
      expect(outcome.error).toBe(reason);
      expect(olrc.requests).toHaveLength(1);
      expect(onDisk()).toEqual(bytesOf(1000).slice(0, 200));
      expect(JSON.parse(readFileSync(statePath(), 'utf8'))).toEqual({
        etag: ETAG,
        totalBytes: 1000,
      });
    },
  );
});

describe('a file that cannot be written', () => {
  // Permissions do not bind the superuser.
  it.skipIf(process.getuid?.() === 0)(
    'is a problem of the directory, and is not tried again',
    async () => {
      chmodSync(directory, 0o555);
      const { error } = await download();
      chmodSync(directory, 0o755);
      expect(error).toMatchObject({
        code: 'directory_unwritable',
        message:
          'The index directory cannot be written; set USCODE_INDEX_DIR to a writable directory.',
      });
      expect(olrc.requests).toHaveLength(1);
    },
  );
});
