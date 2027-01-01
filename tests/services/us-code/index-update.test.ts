/**
 * @fileoverview Tests for one update of the index: what is asked of OLRC, what is refused, and what
 * is on disk afterwards. The page, the download, and the directory are the real code over a fake
 * `fetch`. Only the build is a stand-in.
 * @module tests/services/us-code/index-update.test
 */

import * as fs from 'node:fs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type DamagedPointer,
  IndexDirectory,
  type IndexPointer,
  type IndexProgress,
} from '@/services/us-code/index-directory.js';
import { IndexProblem } from '@/services/us-code/index-problem.js';
import { updateIndex } from '@/services/us-code/index-update.js';
import { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { FakeBuild, WHOLE_CODE, writeIndex } from '../../helpers/index-build.js';
import {
  downloadFile,
  downloadState,
  filesIn,
  indexFile,
  POINTER,
  REJECTION,
  readJson,
} from '../../helpers/index-files.js';
import { bytesOf, FakeOlrc, HeldZip, PAGE_DATE, readPage, ZIP_URL } from '../../helpers/olrc.js';
import { startClock, type TestClock, until } from '../../helpers/real-io.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';

// How much room a volume has is up to the machine.
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof fs>();
  return { ...original, statfsSync: vi.fn(() => ({ bavail: 5_000_000, bsize: 4096 })) };
});

const NOW = '2026-12-22T12:00:00.000Z';
const YESTERDAY = '2026-12-21T11:00:00.000Z';
const HOUR_MS = 3_600_000;
const NEWER = '119-163';

const root = temporaryDirectory();
let made = 0;
let path: string;
let directory: IndexDirectory;
let olrc: FakeOlrc;
let build: FakeBuild;
let clock: TestClock;
let progress: IndexProgress[];
let stopping: AbortController;

interface Outcome {
  error?: unknown;
  isSettled: boolean;
  replaced?: string | undefined;
}

function start(current?: IndexPointer, damaged?: DamagedPointer): Outcome {
  const outcome: Outcome = { isSettled: false };
  updateIndex(
    {
      current,
      damaged,
      directory,
      fetch: olrc.fetch,
      onProgress: (step) => progress.push(step),
      runBuild: build.run,
      userAgent: 'us-code-mcp-server/0.1.0',
    },
    stopping.signal,
  ).then(
    (replaced) => Object.assign(outcome, { isSettled: true, replaced }),
    (error: unknown) => Object.assign(outcome, { error, isSettled: true }),
  );
  return outcome;
}

async function update(current?: IndexPointer, damaged?: DamagedPointer): Promise<Outcome> {
  const outcome = start(current, damaged);
  await clock.runUntil(() => outcome.isSettled);
  return outcome;
}

/** Publishes an index the way an earlier update did, yesterday. */
function serve(fields: Partial<IndexPointer> = {}): IndexPointer {
  const releasePoint = fields.releasePoint ?? '119-162not155';
  const pointer: IndexPointer = {
    file: indexFile(releasePoint),
    releasePoint,
    currentThrough: 'Public Law 119-162, except for Public Law 119-155',
    builtAt: YESTERDAY,
    checkedAt: YESTERDAY,
    pageLastModified: PAGE_DATE,
    sections: 60_000,
    linkedRefs: 300_000,
    ...fields,
  };
  writeIndex(join(path, pointer.file), pointer);
  directory.writePointer(pointer);
  return pointer;
}

beforeEach(() => {
  clock = startClock(NOW);
  path = join(root, String(++made));
  mkdirSync(path);
  directory = new IndexDirectory(path);
  olrc = new FakeOlrc();
  build = new FakeBuild();
  progress = [];
  stopping = new AbortController();
});
afterEach(() => {
  stopping.abort();
  clock.stop();
});

describe('the first index', () => {
  it('is built from the whole zip of the current release point and published', async () => {
    olrc.zipFaults.push({ kind: 'cut', after: 400 });
    expect(await update()).toEqual({ isSettled: true, replaced: undefined });
    expect(build.zips).toEqual([bytesOf(1000)]);
    expect(build.releases).toEqual([
      {
        releasePoint: '119-162not155',
        currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
      },
    ]);
    expect(filesIn(path)).toEqual([POINTER, indexFile('119-162not155')].sort());
    const at = new Date().toISOString();
    expect(readJson(path, POINTER)).toEqual({
      file: indexFile('119-162not155'),
      releasePoint: '119-162not155',
      currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
      builtAt: at,
      checkedAt: at,
      pageLastModified: PAGE_DATE,
      sections: 60_000,
      linkedRefs: 300_000,
    });
    const index = UsCodeIndex.open(join(path, indexFile('119-162not155')));
    expect(index.release.releasePoint).toBe('119-162not155');
    index.close();
  });

  it('takes the address of the zip from the page', async () => {
    await update();
    expect(olrc.requests.map(({ url }) => url)).toEqual([
      'https://uscode.house.gov/download.html',
      ZIP_URL,
    ]);
  });

  it('carries wording made from the release point when the page has none', async () => {
    olrc.page = readPage('download-no-sentence.html');
    await update();
    expect(readJson(path, POINTER).currentThrough).toBe(
      'Public Law 119-162, except for Public Law 119-155',
    );
  });

  it('reports the download and then the files of the build', async () => {
    olrc.zip = bytesOf(100);
    build.hold();
    const outcome = start();
    await until(() => build.isHolding);
    build.report(22, 58);
    build.finish();
    await until(() => outcome.isSettled);
    expect(progress).toEqual([
      { phase: 'downloading', done: 0, total: 100, unit: 'bytes' },
      { phase: 'downloading', done: 64, total: 100, unit: 'bytes' },
      { phase: 'downloading', done: 100, total: 100, unit: 'bytes' },
      // The number of title files that the page lists.
      { phase: 'indexing', done: 0, total: 58, unit: 'files' },
      { phase: 'indexing', done: 22, total: 58, unit: 'files' },
    ]);
  });
});

describe('the time left of a download', () => {
  const last = () => progress.at(-1);

  it('is given once data has arrived for 10 s', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    start();
    await held.send(100);
    await clock.advance(9_999);
    await held.send(99);
    expect(last()).toEqual({ phase: 'downloading', done: 199, total: 1000, unit: 'bytes' });
    await clock.advance(1);
    await held.send(1);
    // 200 bytes in 10 s, and 800 to go.
    expect(last()).toEqual({
      phase: 'downloading',
      done: 200,
      total: 1000,
      unit: 'bytes',
      secondsLeft: 40,
    });
  });

  it('counts only bytes of this download, not those an earlier one left', async () => {
    writeFileSync(join(path, downloadFile('119-162not155')), bytesOf(1000).slice(0, 500));
    writeFileSync(
      join(path, downloadState('119-162not155')),
      JSON.stringify({ etag: olrc.etag, totalBytes: 1000 }),
    );
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    start();
    await held.send(0);
    await clock.advance(10_000);
    await held.send(100);
    // 100 bytes in 10 s, and 400 to go.
    expect(last()).toMatchObject({ done: 600, secondsLeft: 40 });
  });

  it('follows the rate at which bytes arrive when the file is fetched from the beginning again', async () => {
    // Without a validator nothing can be continued.
    olrc.etag = undefined;
    const [first, second] = [new HeldZip(), new HeldZip()];
    olrc.zipFaults.push(first, second);
    start();
    for (let piece = 0; piece < 5; piece++) {
      await clock.advance(10_000);
      await first.send(100);
    }
    first.cut();
    await until(() => clock.retryWaits === 1);
    await clock.advance(1000);
    await second.send(0);
    for (let piece = 0; piece < 2; piece++) {
      await clock.advance(10_000);
      await second.send(100);
    }
    // 10 bytes a second all along, and 800 to go. The second between the attempts may count.
    expect(last()).toMatchObject({ done: 200, total: 1000 });
    const { secondsLeft } = last() as { secondsLeft: number };
    expect(secondsLeft).toBeGreaterThanOrEqual(80);
    expect(secondsLeft).toBeLessThanOrEqual(82);
  });
});

describe('a check with an index in use', () => {
  it('keeps the published wording when the same point loses its sentence', async () => {
    const current = serve({
      currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
    });
    olrc.pageDate = 'Mon, 21 Dec 2026 12:00:00 GMT';
    olrc.page = readPage('download-no-sentence.html');
    await update(current);
    expect(directory.readPointer()?.currentThrough).toBe(current.currentThrough);
    expect(olrc.zipRequests).toHaveLength(0);
  });

  it('only notes the time when the page has not changed', async () => {
    const current = serve({ lastProblem: 'Could not reach uscode.house.gov.' });
    expect(await update(current)).toEqual({ isSettled: true, replaced: undefined });
    expect(olrc.requests.map(({ headers }) => headers['if-modified-since'])).toEqual([PAGE_DATE]);
    const { lastProblem: _, ...confirmed } = current;
    expect(readJson(path, POINTER)).toEqual({ ...confirmed, checkedAt: NOW });
    expect(build.releases).toEqual([]);
  });

  it('takes corrected wording from the page without rebuilding the same point', async () => {
    const current = serve({ lastProblem: 'Could not reach uscode.house.gov.' });
    olrc.pageDate = 'Mon, 21 Dec 2026 12:00:00 GMT';
    olrc.page = olrc.page.replaceAll('December 12', 'December 17');
    await update(current);
    expect(olrc.zipRequests).toEqual([]);
    const { lastProblem: _, ...confirmed } = current;
    expect(readJson(path, POINTER)).toEqual({
      ...confirmed,
      checkedAt: NOW,
      currentThrough: 'Public Law 119-162 (December 17, 2026), except for Public Law 119-155',
      pageLastModified: 'Mon, 21 Dec 2026 12:00:00 GMT',
    });
  });

  it('asks for the page without a date when the last one had none', async () => {
    const { pageLastModified: _, ...current } = serve();
    await update(current);
    expect(olrc.requests[0]?.headers['if-modified-since']).toBeUndefined();
    expect(readJson(path, POINTER)).toMatchObject({ checkedAt: NOW, pageLastModified: PAGE_DATE });
  });

  it.each([
    ['newer', '119-160', '119-162not155'],
    ['older', '119-163', '119-162not155'],
  ])('replaces it when the release point on offer is %s', async (_, served, offered) => {
    const current = serve({
      releasePoint: served,
      pageLastModified: 'Tue, 01 Dec 2026 12:00:00 GMT',
    });
    expect(await update(current)).toEqual({ isSettled: true, replaced: indexFile(served) });
    expect(readJson(path, POINTER)).toMatchObject({
      builtAt: NOW,
      file: indexFile(offered),
      releasePoint: offered,
    });
    // Other processes may still be reading the replaced file.
    expect(existsSync(join(path, indexFile(served)))).toBe(true);
  });

  it('deletes the download of a release point that is no longer offered', async () => {
    const current = serve({ pageLastModified: 'Tue, 01 Dec 2026 12:00:00 GMT' });
    olrc.publish(NEWER);
    writeFileSync(join(path, downloadFile('119-161')), 'half a zip');
    writeFileSync(join(path, downloadState('119-161')), '{}');
    olrc.zipFaults.push({ kind: 'status', status: 404 });
    expect((await update(current)).error).toMatchObject({ code: 'download_unfinished' });
    expect(filesIn(path)).toEqual([POINTER, current.file].sort());
  });
});

describe('a check that fails', () => {
  it.each([
    [
      'the page cannot be fetched',
      () => {
        olrc.outage = { kind: 'refuse' };
      },
      'unreachable',
    ],
    [
      'the page has lost its link',
      () => {
        olrc.page = readPage('download-no-link.html');
        olrc.pageDate = undefined;
      },
      'link_missing',
    ],
    [
      'the zip cannot be fetched',
      () => {
        olrc.publish(NEWER);
        for (let attempt = 0; attempt < 5; attempt++) olrc.zipFaults.push({ kind: 'refuse' });
      },
      'download_unfinished',
    ],
    [
      'the volume is nearly full',
      () => {
        olrc.publish(NEWER);
        vi.mocked(fs.statfsSync).mockReturnValueOnce({ bavail: 1, bsize: 4096 } as fs.StatsFs);
      },
      'disk_full',
    ],
  ])('leaves the index and its pointer alone when %s', async (_, breakIt, code) => {
    const current = serve();
    breakIt();
    const { error } = await update(current);
    expect(error).toBeInstanceOf(IndexProblem);
    expect(error).toMatchObject({ code });
    expect(readJson(path, POINTER)).toEqual(current);
    expect(existsSync(join(path, current.file))).toBe(true);
    expect(build.releases).toEqual([]);
    // Only a build that failed its checks counts against a release point.
    expect(existsSync(join(path, REJECTION))).toBe(false);
  });

  it('asks for no zip when the volume is nearly full', async () => {
    vi.mocked(fs.statfsSync).mockReturnValueOnce({ bavail: 1, bsize: 4096 } as fs.StatsFs);
    await update();
    expect(olrc.zipRequests).toEqual([]);
  });
});

describe('the checks before publication', () => {
  const without = (...names: string[]) => WHOLE_CODE.files.filter((name) => !names.includes(name));

  it.each([
    [
      'the zip lacks a title',
      { files: without('usc42.xml') },
      'Release point 119-163 failed its checks: the download lacks title 42.',
    ],
    [
      'the zip lacks a title and an appendix',
      { files: without('usc05A.xml', 'usc54.xml') },
      'Release point 119-163 failed its checks: the download lacks title 5a, 54.',
    ],
    [
      'it has one section too few',
      { sections: 54_999 },
      'Release point 119-163 failed its checks: it has 54999 sections, and at least 55000 are expected.',
    ],
    [
      'it has one linked reference too few',
      { linkedReferences: 199_999 },
      'Release point 119-163 failed its checks: it has 199999 linked references, and at least 200000 are expected.',
    ],
    [
      'it lost more than a tenth of the sections',
      { sections: 62_999 },
      'Release point 119-163 failed its checks: it has 62999 sections, and the index in use has 70000.',
    ],
    [
      'it lost more than a tenth of the linked references',
      { linkedReferences: 269_999, sections: 70_000 },
      'Release point 119-163 failed its checks: it has 269999 linked references, and the index in use has 300000.',
    ],
  ])('refuse the build when %s, and keep the index in use', async (_, result, message) => {
    const current = serve({ sections: 70_000, linkedRefs: 300_000 });
    olrc.publish(NEWER);
    build.result = { sections: 70_000, ...result };
    const { error } = await update(current);
    expect(error).toMatchObject({ code: 'checks_failed', message });
    expect(readJson(path, POINTER)).toEqual(current);
    // Neither the build nor the zip it came from.
    expect(filesIn(path)).toEqual([POINTER, current.file, REJECTION].sort());
    expect(readJson(path, REJECTION)).toEqual({ releasePoint: NEWER, failures: 1, at: NOW });
  });

  it('pass a build that lost exactly a tenth', async () => {
    const current = serve({ sections: 70_000, linkedRefs: 300_000 });
    olrc.publish(NEWER);
    build.result = { linkedReferences: 270_000, sections: 63_000 };
    expect((await update(current)).error).toBeUndefined();
    expect(readJson(path, POINTER)).toMatchObject({ sections: 63_000, linkedRefs: 270_000 });
  });

  it('pass a first build that has just enough', async () => {
    build.result = { linkedReferences: 200_000, sections: 55_000 };
    expect((await update()).error).toBeUndefined();
    expect(readJson(path, POINTER)).toMatchObject({ sections: 55_000, linkedRefs: 200_000 });
  });
});

describe('a build that fails', () => {
  it('for the files it read is told without a path, and the next one gets another download', async () => {
    build.failure = new Error(`usc07.xml of ${path} does not match its checksum.`);
    const { error } = await update();
    expect(error).toMatchObject({
      code: 'checks_failed',
      message: 'The downloaded Code failed its checks.',
      cause: build.failure,
    });
    expect(filesIn(path)).toEqual([REJECTION]);

    build.failure = undefined;
    await update();
    expect(olrc.zipRequests).toHaveLength(2);
    expect(filesIn(path)).toEqual([POINTER, indexFile('119-162not155')].sort());
  });

  it.each([
    ['ENOSPC', { code: 'ENOSPC' }, 'disk_full'],
    ['EDQUOT', { code: 'EDQUOT' }, 'disk_full'],
    ['SQLITE_FULL', { code: 'ERR_SQLITE_ERROR', errcode: 13 }, 'disk_full'],
    ['EACCES', { code: 'EACCES' }, 'directory_unwritable'],
    ['EROFS', { code: 'EROFS' }, 'directory_unwritable'],
    [
      'SQLITE_READONLY_DBMOVED',
      { code: 'ERR_SQLITE_ERROR', errcode: 1032 },
      'directory_unwritable',
    ],
    ['SQLITE_IOERR_WRITE', { code: 'ERR_SQLITE_ERROR', errcode: 778 }, 'directory_unwritable'],
    ['SQLITE_CANTOPEN', { code: 'ERR_SQLITE_ERROR', errcode: 14 }, 'directory_unwritable'],
  ])(
    'for the disk with %s keeps the zip and is not held against the release',
    async (_, fields, code) => {
      build.failure = Object.assign(new Error(`cannot write ${path}`), fields);
      const { error } = await update();
      expect(error).toMatchObject({ code });
      expect((error as Error).message).not.toContain(path);
      expect(filesIn(path)).toEqual(
        [downloadFile('119-162not155'), downloadState('119-162not155')].sort(),
      );

      build.failure = undefined;
      expect((await update()).error).toBeUndefined();
      expect(olrc.zipRequests).toHaveLength(1);
      expect(build.zips.at(-1)).toEqual(bytesOf(1000));
    },
  );

  it('because its thread ended keeps the zip and is not held against the release', async () => {
    build.failure = new IndexProblem('build_stopped');
    expect((await update()).error).toBe(build.failure);
    expect(filesIn(path)).toEqual(
      [downloadFile('119-162not155'), downloadState('119-162not155')].sort(),
    );

    build.failure = undefined;
    expect((await update()).error).toBeUndefined();
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('of SQLite over damaged content is a failed check', async () => {
    build.failure = Object.assign(new Error('database disk image is malformed'), {
      code: 'ERR_SQLITE_ERROR',
      errcode: 11,
    });
    expect((await update()).error).toMatchObject({ code: 'checks_failed' });
  });
});

describe('a release point that keeps failing its checks', () => {
  beforeEach(() => {
    build.result = { sections: 12 };
  });

  it('is not downloaded a third time within a day', async () => {
    await update();
    await update();
    expect(olrc.zipRequests).toHaveLength(2);
    await clock.advance(24 * HOUR_MS - 1);
    const { error } = await update();
    expect(error).toMatchObject({
      code: 'checks_failed',
      message:
        'Release point 119-162not155 failed its checks 2 times. It is tried again a day after the last time.',
    });
    expect(olrc.zipRequests).toHaveLength(2);
    expect(readJson(path, REJECTION)).toEqual({
      releasePoint: '119-162not155',
      failures: 2,
      at: NOW,
    });
  });

  it('is tried once more after a day, and then rests again', async () => {
    await update();
    await update();
    await clock.advance(24 * HOUR_MS);
    await update();
    expect(olrc.zipRequests).toHaveLength(3);
    await update();
    expect(olrc.zipRequests).toHaveLength(3);
  });

  it('gives way at once to another release point, which starts with a clean record', async () => {
    await update();
    await update();
    olrc.publish(NEWER);
    await update();
    expect(olrc.zipRequests).toHaveLength(3);
    expect(readJson(path, REJECTION)).toMatchObject({ failures: 1, releasePoint: NEWER });
  });

  it('is forgotten once an index is published', async () => {
    await update();
    build.result = {};
    expect((await update()).error).toBeUndefined();
    expect(existsSync(join(path, REJECTION))).toBe(false);
  });

  it('counts again from one when the record is damaged', async () => {
    await update();
    await update();
    writeFileSync(join(path, REJECTION), '{"releasePoint":');
    await update();
    expect(olrc.zipRequests).toHaveLength(3);
    expect(readJson(path, REJECTION)).toMatchObject({ failures: 1 });
  });
});

describe('a damaged index', () => {
  /** An index built some hours ago and found damaged now. */
  const damagedAfter = (hours: number, fields: Partial<IndexPointer> = {}): DamagedPointer =>
    directory.markDamaged(
      serve({ builtAt: new Date(Date.now() - hours * HOUR_MS).toISOString(), ...fields }),
    );
  /** The pointer of the last build, found damaged some hours later. */
  async function damagedAgain(hours: number): Promise<DamagedPointer> {
    await clock.advance(hours * HOUR_MS);
    return directory.markDamaged(directory.readPointer() as IndexPointer);
  }

  it('is replaced as if there were none: the whole page, and fewer sections than it had', async () => {
    build.result = { linkedReferences: 200_000, sections: 55_000 };
    expect((await update(undefined, damagedAfter(5 * 24))).error).toBeUndefined();
    expect(olrc.requests.map(({ headers }) => headers['if-modified-since'])).toEqual([
      undefined,
      undefined,
    ]);
    const pointer = readJson(path, POINTER);
    expect(pointer).toMatchObject({ builtAt: NOW, repairs: 1, sections: 55_000 });
    expect(pointer).not.toHaveProperty('damagedAt');
  });

  it.each([
    ['a file that held for a day starts a new row', 24, 2, 1],
    ['a file that held for less goes on with the row', 23.99, 1, 2],
    ['the first repair counts as one, however short the file held', 0, undefined, 1],
    ['a time of its build in the future counts as short', -5, 1, 2],
  ])('is counted: %s', async (_, hours, repairs, expected) => {
    const damaged = damagedAfter(hours, repairs === undefined ? {} : { repairs });
    expect((await update(undefined, damaged)).error).toBeUndefined();
    expect(readJson(path, POINTER).repairs).toBe(expected);
  });

  it('is built twice in a row, and then not until a day after the last build', async () => {
    expect((await update(undefined, damagedAfter(1))).error).toBeUndefined();
    expect((await update(undefined, await damagedAgain(1))).error).toBeUndefined();
    expect(olrc.zipRequests).toHaveLength(2);
    const third = await damagedAgain(1);
    expect(third.repairs).toBe(2);

    olrc.requests.length = 0;
    await clock.advance(23 * HOUR_MS - 1);
    const { error } = await update(undefined, third);
    expect(error).toBeInstanceOf(IndexProblem);
    expect(error).toMatchObject({ code: 'damaged_again' });
    expect(olrc.requests).toEqual([]);
    expect(readJson(path, POINTER)).toEqual(third);

    await clock.advance(1);
    expect((await update(undefined, third)).error).toBeUndefined();
    expect(readJson(path, POINTER)).toMatchObject({ repairs: 3 });
    // The row goes on, so one a day is all from here.
    olrc.requests.length = 0;
    expect((await update(undefined, await damagedAgain(1))).error).toMatchObject({
      code: 'damaged_again',
    });
    expect(olrc.requests).toEqual([]);
  });

  it('may be built when the clock was set back behind its last build', async () => {
    const damaged = damagedAfter(-48, { repairs: 2 });
    expect((await update(undefined, damaged)).error).toBeUndefined();
  });

  it('keeps its count while checks confirm the new one, and loses it with a newer release', async () => {
    await update(undefined, damagedAfter(1));
    await clock.advance(HOUR_MS);
    await update(directory.readPointer());
    expect(readJson(path, POINTER)).toMatchObject({
      checkedAt: '2026-12-22T13:00:00.000Z',
      repairs: 1,
    });
    olrc.publish(NEWER);
    await update(directory.readPointer());
    expect(readJson(path, POINTER)).toMatchObject({ releasePoint: NEWER });
    expect(readJson(path, POINTER)).not.toHaveProperty('repairs');
  });
});

describe('an update that is stopped', () => {
  const reason = new Error('The server is stopping.');

  it('during the download keeps what has arrived', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const outcome = start();
    await held.send(300);
    stopping.abort(reason);
    await until(() => outcome.isSettled);
    expect(outcome.error).toBe(reason);
    expect(filesIn(path)).toEqual(
      [downloadFile('119-162not155'), downloadState('119-162not155')].sort(),
    );
  });

  it('during the build deletes the build, keeps the zip, and blames nobody', async () => {
    build.hold();
    const outcome = start();
    await until(() => build.isHolding);
    stopping.abort(reason);
    await until(() => outcome.isSettled);
    expect(outcome.error).toBe(reason);
    expect(filesIn(path)).toEqual(
      [downloadFile('119-162not155'), downloadState('119-162not155')].sort(),
    );
  });
});
