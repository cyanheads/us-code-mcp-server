/**
 * @fileoverview Tests for the life of the index as callers and other processes see it: the first
 * build, the calls that wait for it, refreshing, sharing a directory, and stopping. Files are real,
 * uscode.house.gov and the build are stand-ins, and time passes only when a test says so. Two
 * managers on one directory stand for two processes.
 * @module tests/services/us-code/index-manager.test
 */

import type * as fs from 'node:fs';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { JsonRpcErrorCode, McpError } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildLock } from '@/services/us-code/index-directory.js';
import {
  getIndexManager,
  IndexManager,
  type IndexManagerOptions,
  initIndexManager,
} from '@/services/us-code/index-manager.js';
import type { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { FakeBuild, writeIndex } from '../../helpers/index-build.js';
import {
  changedCopy,
  damageHeader,
  damageRest,
  damageTable,
  failReads,
} from '../../helpers/index-damage.js';
import {
  buildFile,
  change,
  downloadFile,
  filesIn,
  indexFile,
  LOCK,
  POINTER,
  PROGRESS,
  REJECTION,
  readJson,
} from '../../helpers/index-files.js';
import { bytesOf, FakeOlrc, HeldZip, PAGE_DATE, POINT, readPage } from '../../helpers/olrc.js';
import { startClock, type TestClock, turn, until } from '../../helpers/real-io.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { buildFrom, packFixtures } from '../../helpers/uslm-index.js';

// How much room a volume has is up to the machine.
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof fs>();
  return { ...original, statfsSync: vi.fn(() => ({ bavail: 5_000_000, bsize: 4096 })) };
});

const NOW = '2026-12-22T12:00:00.000Z';
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const NEWER = '119-163';

const root = temporaryDirectory();
let made = 0;
let path: string;
let olrc: FakeOlrc;
let build: FakeBuild;
let clock: TestClock;
let managers: IndexManager[];
const never = new AbortController().signal;

function make(options: Partial<IndexManagerOptions> = {}): IndexManager {
  const manager = new IndexManager({
    directory: path,
    fetch: olrc.fetch,
    refreshHours: 24,
    runBuild: build.run,
    version: '0.1.0',
    ...options,
  });
  managers.push(manager);
  return manager;
}

interface Call {
  error?: unknown;
  index?: UsCodeIndex;
  isSettled: boolean;
}

/** A tool call that asks for the index. */
function call(manager: IndexManager, signal: AbortSignal = never): Call {
  const outcome: Call = { isSettled: false };
  manager.acquire(signal).then(
    (index) => Object.assign(outcome, { index, isSettled: true }),
    (error: unknown) => Object.assign(outcome, { error, isSettled: true }),
  );
  return outcome;
}

/** A tool call seen through to its answer, without time passing. */
async function answer(manager: IndexManager): Promise<Call> {
  const outcome = call(manager);
  await clock.runUntil(() => outcome.isSettled);
  return outcome;
}

const pointOf = async (manager: IndexManager) =>
  (await answer(manager)).index?.release.releasePoint;

/** Lets the running attempt end. It has a progress file from its first turn on until it ends. */
async function idle(): Promise<void> {
  await turn();
  await clock.runUntil(() => !existsSync(join(path, PROGRESS)));
  await turn();
}

/** Moves the time in steps, and lets an attempt that falls due end before the next one. */
async function pass(ms: number, stepMs: number): Promise<void> {
  for (let left = ms; left > 0; left -= stepMs) {
    await clock.advance(Math.min(left, stepMs));
    await idle();
  }
}

/** Has an index published by a process that has ended since, and last checked some time ago. */
async function seed(checkedAgoMs = 0): Promise<void> {
  const manager = make();
  manager.start();
  expect(await pointOf(manager)).toBe(POINT);
  await idle();
  await manager.stop();
  const checkedAt = new Date(Date.now() - checkedAgoMs).toISOString();
  change(path, POINTER, { builtAt: checkedAt, checkedAt });
  olrc.requests.length = 0;
  build.releases.length = 0;
}

const indexFiles = () => filesIn(path).filter((name) => name.endsWith('.db'));

beforeEach(() => {
  clock = startClock(NOW);
  path = join(root, String(++made));
  olrc = new FakeOlrc();
  build = new FakeBuild();
  managers = [];
});
afterEach(async () => {
  await Promise.all(managers.map((manager) => manager.stop()));
  clock.stop();
});

describe('an index on disk', () => {
  it('answers the first call, and OLRC is not asked until the next check is due', async () => {
    await seed(HOUR_MS);
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    await clock.advance(23 * HOUR_MS - 1);
    expect(olrc.requests).toEqual([]);
    await clock.advance(1);
    expect(olrc.pageRequests).toHaveLength(1);
  });

  it('answers while an overdue check is still running', async () => {
    await seed(2 * DAY_MS);
    olrc.outage = { kind: 'hang' };
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    expect(olrc.requests).toHaveLength(1);
  });

  it('is described by the time of its build and of its last check', async () => {
    await seed(HOUR_MS);
    const manager = make();
    manager.start();
    await answer(manager);
    expect(manager.status()).toEqual({
      builtAt: '2026-12-22T11:00:00.000Z',
      lastCheckedAt: '2026-12-22T11:00:00.000Z',
    });
  });

  it('is not described before a call was given it', () => {
    expect(() => make().status()).toThrow('No index is open. Call acquire() first.');
  });
});

describe('a call without an index', () => {
  it('waits for the first build, which publishes it', async () => {
    const manager = make();
    manager.start();
    const waiting = call(manager);
    build.hold();
    await until(() => build.isHolding);
    expect(waiting.isSettled).toBe(false);
    build.finish();
    await until(() => waiting.isSettled);
    expect(waiting.index?.release).toEqual({
      releasePoint: POINT,
      currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
    });
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });

  it('says it is looking up the release point after 25 s of that', async () => {
    olrc.outage = { kind: 'hang' };
    const manager = make();
    manager.start();
    const waiting = call(manager);
    await clock.advance(25 * SECOND_MS - 1);
    expect(waiting.isSettled).toBe(false);
    await clock.advance(1);
    expect(waiting.error).toBeInstanceOf(McpError);
    expect(waiting.error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message:
        'The US Code index is being built for the first time: looking up the current release point.',
      data: { reason: 'index_building', phase: 'checking' },
    });
  });

  it('says how far the download is, and about how long it takes', async () => {
    olrc.zip = new Uint8Array(8_800_000);
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const manager = make();
    manager.start();
    await held.send(600_000);
    const waiting = call(manager);
    await clock.advance(9 * SECOND_MS);
    await held.send(100_000);
    await clock.advance(SECOND_MS);
    await held.send(500_000);
    await clock.advance(15 * SECOND_MS);
    // 1.2 MB in 10 s, and 7.6 MB to go.
    expect(waiting.error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message:
        'The US Code index is being built for the first time: downloading 1.2 of 8.8 MB, about 2 minutes left.',
      data: {
        reason: 'index_building',
        phase: 'downloading',
        done: 1_200_000,
        total: 8_800_000,
        unit: 'bytes',
        secondsLeft: 64,
      },
    });
  });

  it('gives no time left before data has arrived for 10 s', async () => {
    olrc.zip = new Uint8Array(8_800_000);
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const manager = make();
    manager.start();
    await held.send(600_000);
    const waiting = call(manager);
    await clock.advance(25 * SECOND_MS);
    const { data, message } = waiting.error as McpError;
    expect(message).toBe(
      'The US Code index is being built for the first time: downloading 0.6 of 8.8 MB.',
    );
    expect(data).toEqual({
      reason: 'index_building',
      phase: 'downloading',
      done: 600_000,
      total: 8_800_000,
      unit: 'bytes',
    });
  });

  it.each([
    [35, '40 seconds'],
    [60, '1 minute'],
    [61, '2 minutes'],
    [240, '4 minutes'],
  ])('puts %i s left as "about %s left"', async (seconds, words) => {
    // 100 bytes in 10 s, and 10 bytes for each second to go.
    olrc.zip = bytesOf(100 + 10 * seconds);
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const manager = make();
    manager.start();
    await held.send(0);
    const waiting = call(manager);
    await clock.advance(10 * SECOND_MS);
    await held.send(100);
    await clock.advance(15 * SECOND_MS);
    expect((waiting.error as McpError).message).toMatch(new RegExp(`, about ${words} left\\.$`));
    expect((waiting.error as McpError).data).toMatchObject({ secondsLeft: seconds });
  });

  it('names the file being indexed', async () => {
    build.hold();
    const manager = make();
    manager.start();
    await until(() => build.isHolding);
    build.report(22, 58);
    const waiting = call(manager);
    await clock.advance(25 * SECOND_MS);
    expect(waiting.error).toMatchObject({
      message: 'The US Code index is being built for the first time: indexing file 23 of 58.',
      data: { reason: 'index_building', phase: 'indexing', done: 22, total: 58, unit: 'files' },
    });

    // The indexes made after the last file still belong to it.
    build.report(58, 58);
    const second = call(manager);
    await clock.advance(25 * SECOND_MS);
    expect((second.error as McpError).message).toMatch(/: indexing file 58 of 58\.$/);
  });

  it('waits another 25 s when it is made again, and is answered once the index is there', async () => {
    build.hold();
    const manager = make();
    manager.start();
    await until(() => build.isHolding);
    const first = call(manager);
    await clock.advance(25 * SECOND_MS);
    expect(first.isSettled).toBe(true);
    const second = call(manager);
    await clock.advance(24 * SECOND_MS);
    expect(second.isSettled).toBe(false);
    build.finish();
    await until(() => second.isSettled);
    expect(second.index?.release.releasePoint).toBe(POINT);
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('ends alone when its caller cancels', async () => {
    build.hold();
    const manager = make();
    manager.start();
    await until(() => build.isHolding);
    const caller = new AbortController();
    const [cancelled, other] = [call(manager, caller.signal), call(manager)];
    const reason = new Error('The client went away.');
    caller.abort(reason);
    await turn();
    expect(cancelled.error).toBe(reason);
    expect(other.isSettled).toBe(false);
    build.finish();
    await until(() => other.isSettled);
    expect(other.index?.release.releasePoint).toBe(POINT);
  });

  it('ends at once when its caller had cancelled before', async () => {
    olrc.outage = { kind: 'hang' };
    const manager = make();
    manager.start();
    const reason = new Error('The client went away.');
    const cancelled = call(manager, AbortSignal.abort(reason));
    await turn();
    expect(cancelled.error).toBe(reason);
  });
});

describe('the cause a caller is told when there is no index', () => {
  const cannotWrite = (fields: object) => () => {
    build.failure = Object.assign(new Error(`cannot write ${path}/x.db`), fields);
  };

  it.each([
    [
      'could not reach uscode.house.gov',
      () => {
        olrc.outage = { kind: 'refuse' };
      },
    ],
    [
      'the download from uscode.house.gov did not finish',
      () => {
        for (let attempt = 0; attempt < 5; attempt++)
          olrc.zipFaults.push({ kind: 'cut', after: 9 });
      },
    ],
    [
      'the download page no longer lists an all-titles XML file',
      () => {
        olrc.page = readPage('download-no-link.html');
      },
    ],
    [
      'the downloaded Code failed its checks',
      () => {
        build.result = { sections: 12 };
      },
    ],
    [
      'the downloaded Code failed its checks',
      () => {
        build.failure = new Error(`${path}/usc07.xml is damaged.`);
      },
    ],
    [
      'not enough free disk space (1 GB is needed)',
      () => {
        vi.mocked(statfsSync).mockReturnValueOnce({ bavail: 1, bsize: 4096 } as fs.StatsFs);
      },
    ],
    ['not enough free disk space (1 GB is needed)', cannotWrite({ code: 'ENOSPC' })],
    [
      'the index directory cannot be written; set USCODE_INDEX_DIR to a writable directory',
      cannotWrite({ code: 'EACCES' }),
    ],
  ])('is "%s"', async (cause, breakIt) => {
    breakIt();
    const manager = make();
    manager.start();
    const { error } = await answer(manager);
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: `The US Code index is not available: ${cause}.`,
    });
    // Nothing else, so neither a path nor the error behind it.
    expect((error as McpError).data).toEqual({ reason: 'index_unavailable' });
    expect((error as McpError).cause).toBeUndefined();
  });

  it('never names a path once the index is in use either', async () => {
    await seed(2 * DAY_MS);
    olrc.publish(NEWER);
    build.failure = new Error(`${path}/usc07.xml is damaged.`);
    const manager = make();
    manager.start();
    await idle();
    await answer(manager);
    expect(manager.status().lastProblem).toBe('The downloaded Code failed its checks.');
    expect(readFileSync(join(path, POINTER), 'utf8')).not.toContain(root);
  });
});

describe('attempts without an index', () => {
  /** Minutes since the start at which the page was asked for. */
  let askedAt: number[];
  const watched: typeof fetch = async (...request) => {
    askedAt.push((Date.now() - Date.parse(NOW)) / MINUTE_MS);
    return olrc.fetch(...request);
  };
  beforeEach(() => {
    askedAt = [];
    // Refused for good, so that each attempt is one request.
    olrc.outage = { kind: 'status', status: 403 };
  });

  it('follow 1, 5, and 15 minutes after a failure, and then an hour', async () => {
    make({ fetch: watched }).start();
    await pass(4 * HOUR_MS, MINUTE_MS);
    expect(askedAt).toEqual([0, 1, 6, 21, 81, 141, 201]);
  });

  it('follow the same way when the index is never refreshed', async () => {
    make({ fetch: watched, refreshHours: 0 }).start();
    await pass(30 * MINUTE_MS, MINUTE_MS);
    expect(askedAt).toEqual([0, 1, 6, 21]);
  });

  it('are started by a call only when the last failure is over 60 s old', async () => {
    const manager = make({ fetch: watched });
    manager.start();
    await answer(manager);
    await pass(MINUTE_MS, MINUTE_MS);
    expect(askedAt).toEqual([0, 1]);

    // The next attempt of its own would come 5 minutes after the second.
    await clock.advance(59 * SECOND_MS);
    expect((await answer(manager)).error).toMatchObject({ data: { reason: 'index_unavailable' } });
    expect(askedAt).toHaveLength(2);
    await clock.advance(2 * SECOND_MS);
    expect((await answer(manager)).error).toMatchObject({ data: { reason: 'index_unavailable' } });
    expect(askedAt).toHaveLength(3);
  });

  it('are one at a time, however many calls come', async () => {
    const manager = make({ fetch: watched });
    manager.start();
    await pass(MINUTE_MS, MINUTE_MS);
    // The attempt that follows on its own is 5 minutes away.
    await clock.advance(61 * SECOND_MS);
    olrc.outage = undefined;
    const calls = Array.from({ length: 5 }, () => call(manager));
    await until(() => calls.every(({ isSettled }) => isSettled));
    expect(calls.map(({ index }) => index?.release.releasePoint)).toEqual(Array(5).fill(POINT));
    // Two failed attempts before, and one for all five calls.
    expect(olrc.pageRequests).toHaveLength(3);
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('begin even when nobody called start()', async () => {
    olrc.outage = undefined;
    expect(await pointOf(make())).toBe(POINT);
  });
});

describe('checks for a newer release point', () => {
  it('come at the interval, counted from the last one', async () => {
    await seed(23.5 * HOUR_MS);
    make().start();
    await clock.advance(30 * MINUTE_MS - 1);
    expect(olrc.requests).toHaveLength(0);
    await clock.advance(1);
    await idle();
    expect(olrc.requests).toHaveLength(1);
    await clock.advance(DAY_MS - 1);
    expect(olrc.requests).toHaveLength(1);
    await clock.advance(1);
    expect(olrc.requests).toHaveLength(2);
  });

  it('come at the interval after one that failed, too', async () => {
    await seed(2 * DAY_MS);
    olrc.outage = { kind: 'status', status: 403 };
    make().start();
    await idle();
    await clock.advance(DAY_MS - 1);
    expect(olrc.requests).toHaveLength(1);
    await clock.advance(1);
    expect(olrc.requests).toHaveLength(2);
  });

  it('never come with an interval of 0, once there is an index', async () => {
    await seed(100 * DAY_MS);
    const manager = make({ refreshHours: 0 });
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    await clock.advance(400 * DAY_MS);
    expect(olrc.requests).toEqual([]);
  });

  it('come after a year with an interval of a year, which no single timer can hold', async () => {
    await seed();
    make({ refreshHours: 8760 }).start();
    await clock.advance(8760 * HOUR_MS - 1);
    expect(olrc.requests).toEqual([]);
    await clock.advance(1);
    expect(olrc.requests).toHaveLength(1);
  });

  it('come at once when the last one lies in the future, as after a clock was set back', async () => {
    await seed(-2 * DAY_MS);
    const manager = make();
    manager.start();
    await idle();
    expect(olrc.requests).toHaveLength(1);
    await answer(manager);
    expect(manager.status().lastCheckedAt).toBe(NOW);
  });

  it('ask only whether the page has changed, and note the time when it has not', async () => {
    await seed(2 * DAY_MS);
    const manager = make();
    manager.start();
    await idle();
    expect(olrc.requests.map(({ headers }) => headers)).toEqual([
      {
        'if-modified-since': PAGE_DATE,
        'user-agent': 'us-code-mcp-server/0.1.0 (+https://github.com/cyanheads/us-code-mcp-server)',
      },
    ]);
    await answer(manager);
    expect(manager.status()).toEqual({
      builtAt: '2026-12-20T12:00:00.000Z',
      lastCheckedAt: NOW,
    });
  });

  it.each([
    ['newer', NEWER],
    ['older', '119-160'],
  ])(
    'replace the index when the release point on offer is %s, and serve the old one until then',
    async (_, offered) => {
      await seed(2 * DAY_MS);
      olrc.publish(offered);
      build.hold();
      const manager = make();
      manager.start();
      await until(() => build.isHolding);
      expect(await pointOf(manager)).toBe(POINT);
      build.finish();
      await idle();
      expect(await pointOf(manager)).toBe(offered);
      expect(readJson(path, POINTER)).toMatchObject({ builtAt: NOW, releasePoint: offered });
    },
  );

  it('keep the index and say why when the page has lost its link, until a check succeeds', async () => {
    await seed(2 * DAY_MS);
    const sound = olrc.page;
    olrc.page = readPage('download-no-link.html');
    olrc.pageDate = undefined;
    const manager = make();
    manager.start();
    await idle();
    expect(await pointOf(manager)).toBe(POINT);
    const problem = 'The OLRC download page no longer lists an all-titles XML file.';
    expect(manager.status()).toEqual({
      builtAt: '2026-12-20T12:00:00.000Z',
      lastCheckedAt: '2026-12-20T12:00:00.000Z',
      lastProblem: problem,
    });
    // Another process learns it from the pointer.
    const other = make({ refreshHours: 0 });
    other.start();
    await answer(other);
    expect(other.status().lastProblem).toBe(problem);

    olrc.page = sound;
    await pass(DAY_MS, DAY_MS);
    await answer(manager);
    expect(manager.status()).toEqual({
      builtAt: '2026-12-20T12:00:00.000Z',
      lastCheckedAt: '2026-12-23T12:00:00.000Z',
    });
  });
});

describe('an index that was last confirmed long ago', () => {
  it('is called stale once that is over 14 days', async () => {
    await seed(14 * DAY_MS);
    olrc.outage = { kind: 'hang' };
    const manager = make();
    manager.start();
    await answer(manager);
    expect(manager.status().staleSince).toBeUndefined();
    await clock.advance(1);
    expect(manager.status().staleSince).toBe('2026-12-08');
  });

  it('is not once a check succeeds', async () => {
    await seed(30 * DAY_MS);
    const manager = make();
    manager.start();
    await idle();
    await answer(manager);
    expect(manager.status().staleSince).toBeUndefined();
  });
});

describe('an index that was replaced', () => {
  /** A process that has the old index open and never checks for itself. */
  async function readerAndUpdater(): Promise<{ reader: IndexManager; updater: IndexManager }> {
    await seed(2 * DAY_MS);
    const reader = make({ refreshHours: 0 });
    reader.start();
    expect(await pointOf(reader)).toBe(POINT);
    olrc.publish(NEWER);
    const updater = make();
    updater.start();
    await idle();
    return { reader, updater };
  }

  it('is left by other processes within a second or so, and deleted after 60 s', async () => {
    const { reader } = await readerAndUpdater();
    expect(await pointOf(reader)).toBe(POINT);
    await clock.advance(1001);
    expect(await pointOf(reader)).toBe(NEWER);
    expect(indexFiles()).toEqual([indexFile(POINT), indexFile(NEWER)]);
    await clock.advance(MINUTE_MS - 1002);
    expect(indexFiles()).toEqual([indexFile(POINT), indexFile(NEWER)]);
    await clock.advance(1);
    expect(indexFiles()).toEqual([indexFile(NEWER)]);
    expect(await pointOf(reader)).toBe(NEWER);
  });

  it('stays when another process has gone back to it meanwhile', async () => {
    await readerAndUpdater();
    olrc.publish(POINT, 'Tue, 22 Dec 2026 12:00:30 GMT');
    await clock.advance(30 * SECOND_MS);
    const other = make({ refreshHours: 0.001 });
    other.start();
    await idle();
    expect(readJson(path, POINTER).releasePoint).toBe(POINT);
    await clock.advance(31 * SECOND_MS);
    expect(indexFiles()).toContain(indexFile(POINT));
    expect(await pointOf(other)).toBe(POINT);
  });

  it('is deleted by the next update when the process ended before the 60 s', async () => {
    const { updater } = await readerAndUpdater();
    await updater.stop();
    await clock.advance(DAY_MS);
    expect(indexFiles()).toEqual([indexFile(POINT), indexFile(NEWER)]);
    make().start();
    await idle();
    expect(indexFiles()).toEqual([indexFile(NEWER)]);
  });
});

describe('two processes without an index', () => {
  it('share one build, and the one that waits reports the progress of the other', async () => {
    build.hold();
    const [builder, waiter] = [make(), make()];
    builder.start();
    await until(() => build.isHolding);
    waiter.start();
    build.report(22, 58);
    // The builder writes its progress every 2 s.
    await clock.advance(2 * SECOND_MS);
    const early = call(waiter);
    await clock.advance(25 * SECOND_MS);
    expect(early.error).toMatchObject({
      message: 'The US Code index is being built for the first time: indexing file 23 of 58.',
      data: { reason: 'index_building', phase: 'indexing', done: 22, total: 58, unit: 'files' },
    });

    const late = call(waiter);
    build.finish();
    await idle();
    await clock.advance(SECOND_MS);
    expect(late.index?.release.releasePoint).toBe(POINT);
    expect(await pointOf(builder)).toBe(POINT);
    expect(olrc.requests).toHaveLength(2);
    expect(build.releases).toHaveLength(1);
  });

  it('take turns when the first one fails', async () => {
    build.hold();
    const [first, second] = [make(), make()];
    first.start();
    await until(() => build.isHolding);
    second.start();
    const waiting = call(second);
    build.failure = Object.assign(new Error('disk full'), { code: 'ENOSPC' });
    build.finish();
    await idle();
    expect(waiting.isSettled).toBe(false);
    build.failure = undefined;
    await clock.advance(SECOND_MS);
    await until(() => waiting.isSettled);
    expect(waiting.index?.release.releasePoint).toBe(POINT);
    // The zip of the first one was complete.
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('take turns when the first one dies, whatever it left', async () => {
    mkdirSync(path);
    const lock = BuildLock.tryTake(join(path, LOCK));
    writeFileSync(join(path, buildFile(99_999)), 'half an index');
    writeFileSync(
      join(path, PROGRESS),
      JSON.stringify({ phase: 'indexing', done: 3, total: 58, unit: 'files' }),
    );
    const manager = make();
    manager.start();
    const early = call(manager);
    await clock.advance(25 * SECOND_MS);
    expect((early.error as McpError).message).toMatch(/: indexing file 4 of 58\.$/);
    expect(olrc.requests).toEqual([]);

    const waiting = call(manager);
    lock?.[Symbol.dispose]();
    await clock.advance(SECOND_MS);
    await until(() => waiting.isSettled);
    expect(waiting.index?.release.releasePoint).toBe(POINT);
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });
});

describe('two processes with an index', () => {
  it('do not check at the same time', async () => {
    await seed(2 * DAY_MS);
    using _ = BuildLock.tryTake(join(path, LOCK));
    const manager = make();
    manager.start();
    await turn();
    expect(olrc.requests).toEqual([]);
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status().lastProblem).toBeUndefined();
  });

  it('do not check again what the other has just checked', async () => {
    await seed(23 * HOUR_MS);
    const [first, second] = [make(), make({ refreshHours: 23.5 })];
    first.start();
    second.start();
    await clock.advance(30 * MINUTE_MS);
    await idle();
    expect(olrc.requests).toHaveLength(1);
    await clock.advance(30 * MINUTE_MS);
    await idle();
    expect(olrc.requests).toHaveLength(1);
  });
});

describe('an index that cannot be used', () => {
  const index = () => join(path, indexFile(POINT));
  const setMeta = (filePath: string, key: string, value: string): void => {
    using db = new DatabaseSync(filePath);
    db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(value, key);
  };

  it.each([
    ['is not a database', () => writeFileSync(index(), Buffer.alloc(8192, 7))],
    ['is empty', () => truncateSync(index(), 0)],
    ['is missing', () => rmSync(index())],
  ])('is built again when it %s, although no check is due', async (_, damage) => {
    await seed(HOUR_MS);
    damage();
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    // The page is wanted whole, since what is on disk is worth nothing.
    expect(olrc.requests.map(({ headers }) => headers['if-modified-since'])).toEqual([
      undefined,
      undefined,
    ]);
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });

  it.each([
    ['is missing', () => rmSync(join(path, POINTER))],
    ['is empty', () => truncateSync(join(path, POINTER), 0)],
    ['is damaged JSON', () => writeFileSync(join(path, POINTER), '{"file":')],
  ])(
    'recovers a sound index when the pointer %s, even while OLRC is unreachable',
    async (_, breakPointer) => {
      await seed(HOUR_MS);
      breakPointer();
      olrc.outage = { kind: 'refuse' };
      const manager = make();
      manager.start();
      expect(await pointOf(manager)).toBe(POINT);
      await idle();
      expect(existsSync(index())).toBe(true);
      expect(readJson(path, POINTER)).toMatchObject({
        file: indexFile(POINT),
        releasePoint: POINT,
      });
      expect(build.releases).toEqual([]);
    },
  );

  it('preserves a stale recovered index and records lastProblem when OLRC is unreachable', async () => {
    await seed(2 * DAY_MS);
    setMeta(index(), 'built_at', '2026-12-20T12:00:00.000Z');
    rmSync(join(path, POINTER));
    olrc.outage = { kind: 'refuse' };
    const manager = make();
    manager.start();
    // Served immediately without waiting for the background retry loop to finish.
    expect((await manager.acquire(never)).release.releasePoint).toBe(POINT);
    await idle();
    expect(existsSync(index())).toBe(true);
    expect(readJson(path, POINTER)).toMatchObject({
      file: indexFile(POINT),
      releasePoint: POINT,
      builtAt: '2026-12-20T12:00:00.000Z',
      checkedAt: '2026-12-20T12:00:00.000Z',
      lastProblem: 'Could not reach uscode.house.gov.',
    });
    expect(manager.status()).toMatchObject({
      builtAt: '2026-12-20T12:00:00.000Z',
      lastCheckedAt: '2026-12-20T12:00:00.000Z',
      lastProblem: 'Could not reach uscode.house.gov.',
    });
  });

  it('recovers a sound index and rewrites its pointer without fetching when refreshHours is 0', async () => {
    await seed(2 * DAY_MS);
    rmSync(join(path, POINTER));
    const manager = make({ refreshHours: 0 });
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    await idle();
    expect(olrc.requests).toEqual([]);
    expect(readJson(path, POINTER)).toMatchObject({
      file: indexFile(POINT),
      releasePoint: POINT,
    });
  });

  it('picks the newest openable index by built_at when multiple files exist without a pointer, and cleans up the rest', async () => {
    mkdirSync(path, { recursive: true });
    writeIndex(join(path, indexFile('119-160')), {
      releasePoint: '119-160',
      currentThrough: 'Public Law 119-160',
    });
    setMeta(join(path, indexFile('119-160')), 'built_at', '2026-12-20T12:00:00.000Z');
    writeIndex(join(path, indexFile('119-162')), {
      releasePoint: '119-162',
      currentThrough: 'Public Law 119-162',
    });
    setMeta(join(path, indexFile('119-162')), 'built_at', '2026-12-22T11:30:00.000Z');
    writeFileSync(join(path, indexFile('119-163')), Buffer.alloc(8192, 7));

    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe('119-162');
    await idle();
    expect(olrc.requests).toEqual([]);
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile('119-162')].sort());
    expect(readJson(path, POINTER)).toMatchObject({
      file: indexFile('119-162'),
      releasePoint: '119-162',
      builtAt: '2026-12-22T11:30:00.000Z',
      checkedAt: '2026-12-22T11:30:00.000Z',
    });
  });

  it.each([
    ['corrupt', () => writeFileSync(index(), Buffer.alloc(8192, 7))],
    ['empty', () => truncateSync(index(), 0)],
    ['of another schema version', () => setMeta(index(), 'schema_version', '999')],
  ])('deletes a %s index and rebuilds when the pointer is missing', async (_, ruin) => {
    await seed(HOUR_MS);
    ruin();
    rmSync(join(path, POINTER));
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    await idle();
    expect(olrc.zipRequests).toHaveLength(1);
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });

  it('is built again even when the index is never refreshed', async () => {
    await seed(HOUR_MS);
    truncateSync(index(), 0);
    const manager = make({ refreshHours: 0 });
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('stays in use while it is open when the pointer is deleted, and rewrites the pointer at the next check', async () => {
    await seed(23 * HOUR_MS);
    const [manager, reader] = [make(), make({ refreshHours: 0 })];
    manager.start();
    reader.start();
    await answer(reader);
    rmSync(join(path, POINTER));
    await clock.advance(1001);
    expect(await pointOf(manager)).toBe(POINT);
    expect(olrc.requests).toEqual([]);

    await clock.advance(HOUR_MS - 1001);
    await idle();
    expect(build.releases).toEqual([]);
    expect(readJson(path, POINTER)).toMatchObject({
      file: indexFile(POINT),
      releasePoint: POINT,
    });
    expect(await pointOf(reader)).toBe(POINT);
  });

  it('keeps checkedAt and staleSince intact when the pointer disappears while serving an older build', async () => {
    await seed(HOUR_MS);
    const oldBuiltAt = '2026-12-01T00:00:00.000Z';
    const freshCheckedAt = readJson(path, POINTER).checkedAt;
    setMeta(index(), 'built_at', oldBuiltAt);
    writeFileSync(
      join(path, POINTER),
      JSON.stringify({
        ...readJson(path, POINTER),
        builtAt: oldBuiltAt,
        checkedAt: freshCheckedAt,
      }),
    );
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status()).toMatchObject({ lastCheckedAt: freshCheckedAt });
    expect(manager.status().staleSince).toBeUndefined();

    rmSync(join(path, POINTER));
    await clock.advance(1001);
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status()).toMatchObject({ lastCheckedAt: freshCheckedAt });
    expect(manager.status().staleSince).toBeUndefined();
  });

  it('stays in use when its whole directory is deleted, and is built again at the next check', async () => {
    await seed(2 * DAY_MS);
    olrc.publish(NEWER);
    const manager = make();
    manager.start();
    await idle();
    expect(await pointOf(manager)).toBe(NEWER);
    rmSync(path, { recursive: true });
    // Past the time at which the replaced file would have been deleted.
    await clock.advance(2 * MINUTE_MS);
    expect(await pointOf(manager)).toBe(NEWER);

    await clock.advance(DAY_MS);
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(NEWER)].sort());
    expect(await pointOf(manager)).toBe(NEWER);
  });
});

describe('an index that is found damaged', () => {
  const SECTION = '/us/usc/t42/s1983';
  const WORDS = 'Every person who, under color of any statute';
  const BUILDING = {
    code: JsonRpcErrorCode.ServiceUnavailable,
    message:
      'The US Code index was damaged and is being built again: looking up the current release point.',
    data: { reason: 'index_building', phase: 'checking' },
  };
  const UNREADABLE = {
    code: JsonRpcErrorCode.ServiceUnavailable,
    message: 'The US Code index is not available: the index file could not be read.',
    data: {
      reason: 'index_unavailable',
      recovery: {
        hint: 'Call the same tool again with the same arguments. The next call opens the file anew.',
      },
    },
  };
  const DAMAGED_AGAIN = {
    code: JsonRpcErrorCode.ServiceUnavailable,
    message:
      'The US Code index was damaged and could not be built again: each of the last two builds was damaged within a day; check the disk, or set USCODE_INDEX_DIR to a directory on another one.',
    data: {
      reason: 'index_unavailable',
      recovery: {
        hint: 'Report the message to whoever runs the server. The next attempt starts a day after the last build, and no call starts one before that.',
      },
    },
  };

  let sound: string;
  beforeAll(async () => {
    const built = await buildFrom(root, packFixtures());
    built.index.close();
    sound = built.path;
  });
  beforeEach(() => {
    build.write = (to, { releasePoint }) => {
      const now = new Date().toISOString();
      changedCopy(
        sound,
        to,
        `UPDATE meta SET value = '${releasePoint}' WHERE key = 'release_point';
         UPDATE meta SET value = '${now}' WHERE key = 'built_at';`,
      );
    };
  });

  const file = (releasePoint = POINT) => join(path, indexFile(releasePoint));
  const read = (index: UsCodeIndex) => index.text(index.unitByKey(SECTION)?.id ?? 0);

  /** A tool call that reads a provision. */
  async function ask(manager: IndexManager): Promise<{ error?: unknown; words?: string }> {
    const { error, index } = await answer(manager);
    if (!index) return { error };
    try {
      return { words: read(index).slice(0, WORDS.length) };
    } catch (failure) {
      return { error: failure };
    }
  }

  /** A process that has an index in use, last checked some time ago. */
  async function serving(
    checkedAgoMs = HOUR_MS,
    options: Partial<IndexManagerOptions> = {},
  ): Promise<IndexManager> {
    await seed(checkedAgoMs);
    const manager = make(options);
    manager.start();
    return manager;
  }

  it('is not used any more by the call that meets the damage, and is built again', async () => {
    const manager = await serving();
    damageRest(file());
    build.hold();
    const { error } = await ask(manager);
    expect(error).toBeInstanceOf(McpError);
    expect(error).toMatchObject(BUILDING);

    // The titles are sound and were read before, but nothing of this file is given out.
    const waiting = call(manager);
    await until(() => build.isHolding);
    expect(waiting.isSettled).toBe(false);
    expect(readJson(path, POINTER)).toMatchObject({ builtAt: '2026-12-22T11:00:00.000Z' });
    expect(readJson(path, POINTER).damagedAt).toBe(NOW);
    expect(existsSync(file())).toBe(false);
    build.report(22, 58);
    await clock.advance(25 * SECOND_MS);
    expect(waiting.error).toMatchObject({
      message: 'The US Code index was damaged and is being built again: indexing file 23 of 58.',
      data: { reason: 'index_building', phase: 'indexing', done: 22, total: 58, unit: 'files' },
    });

    build.finish();
    expect(await ask(manager)).toEqual({ words: WORDS });
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
    const pointer = readJson(path, POINTER);
    expect(pointer).toMatchObject({ builtAt: '2026-12-22T12:00:25.000Z', repairs: 1 });
    expect(pointer).not.toHaveProperty('damagedAt');
    // What the damaged file knew of the page is not relied on.
    expect(olrc.requests.map(({ headers }) => headers['if-modified-since'])).toEqual([
      undefined,
      undefined,
    ]);
  });

  it.each<[what: string, damage: () => void, use: (index: UsCodeIndex) => unknown]>([
    [
      'the list of words, which only a prefix reads',
      () => damageTable(file(), 'words'),
      (index) => index.search.words.termsForPrefix('regulat'),
    ],
    [
      'the search index',
      () => damageTable(file(), 'text_fts_data'),
      (index) => index.search.count('text', { match: 'marriage' }),
    ],
    [
      'an outline that is no list',
      () => changedCopy(sound, file(), "UPDATE texts SET outline = '[['"),
      (index) => index.outline(index.unitByKey(SECTION)?.id ?? 0),
    ],
    [
      'credits that are no list',
      () => changedCopy(sound, file(), "UPDATE texts SET credits = '{'"),
      (index) => index.sourceCredit(index.unitByKey(SECTION)?.id ?? 0),
    ],
    [
      'a unit that is gone',
      () => changedCopy(sound, file(), "DELETE FROM units WHERE key = '/us/usc/t42'"),
      (index) => index.titles(),
    ],
  ])('is noticed by %s', async (_, damage, use) => {
    await seed(HOUR_MS);
    damage();
    const manager = make();
    manager.start();
    const { index } = await answer(manager);
    expect(() => index && use(index)).toThrow(expect.objectContaining(BUILDING));
    expect(use((await answer(manager)).index as UsCodeIndex)).toBeDefined();
    expect(build.releases).toHaveLength(1);
  });

  it('is not what a query that cannot be parsed means', async () => {
    const manager = await serving();
    const { index } = await answer(manager);
    expect(() => index?.search.count('text', { match: '"marriage' })).toThrow(
      expect.objectContaining({ errcode: 1 }),
    );
    expect((await answer(manager)).index).toBe(index);
    expect(olrc.requests).toEqual([]);
  });

  it('is built again when it is never refreshed, too', async () => {
    const manager = await serving(HOUR_MS, { refreshHours: 0 });
    damageRest(file());
    expect((await ask(manager)).error).toMatchObject(BUILDING);
    expect(await ask(manager)).toEqual({ words: WORDS });
    await clock.advance(40 * DAY_MS);
    expect(olrc.zipRequests).toHaveLength(1);
  });

  it('leaves its room to the new one', async () => {
    const manager = await serving();
    damageRest(file());
    let wasThere: boolean | undefined;
    vi.mocked(statfsSync).mockImplementationOnce(() => {
      wasThere = existsSync(file());
      return { bavail: 5_000_000, bsize: 4096 } as fs.StatsFs;
    });
    await ask(manager);
    await idle();
    expect(wasThere).toBe(false);
  });

  it('is told of together with the cause when it cannot be built again', async () => {
    const manager = await serving();
    damageRest(file());
    olrc.outage = { kind: 'status', status: 403 };
    expect((await ask(manager)).error).toMatchObject(BUILDING);
    const { error } = await ask(manager);
    expect(error).toMatchObject({
      message:
        'The US Code index was damaged and could not be built again: could not reach uscode.house.gov.',
    });
    expect((error as McpError).data).toEqual({ reason: 'index_unavailable' });
    // Attempts follow as they do after any other failure without an index.
    await pass(6 * MINUTE_MS, MINUTE_MS);
    expect(olrc.pageRequests).toHaveLength(3);
    olrc.outage = undefined;
    await clock.advance(61 * SECOND_MS);
    expect(await ask(manager)).toEqual({ words: WORDS });
    expect(readJson(path, POINTER)).toMatchObject({ repairs: 1 });
  });

  it('is built at once although a check has just failed, whose cause is not told', async () => {
    await seed(2 * DAY_MS);
    olrc.outage = { kind: 'status', status: 403 };
    const manager = make();
    manager.start();
    await idle();
    olrc.outage = undefined;
    damageRest(file());
    expect((await ask(manager)).error).toMatchObject(BUILDING);
    expect(await ask(manager)).toEqual({ words: WORDS });
  });

  it('gives a caller who cancels the reason of that, and goes on being built', async () => {
    const manager = await serving();
    damageRest(file());
    build.hold();
    await ask(manager);
    const caller = new AbortController();
    const cancelled = call(manager, caller.signal);
    await until(() => build.isHolding);
    const reason = new DOMException('The operation was aborted.', 'AbortError');
    caller.abort(reason);
    await turn();
    expect(cancelled.error).toBe(reason);
    build.finish();
    expect(await ask(manager)).toEqual({ words: WORDS });
    expect(build.releases).toHaveLength(1);
  });

  it('ends every call that holds it with its answer or as one that waits', async () => {
    const manager = await serving();
    const calls = [call(manager), call(manager), call(manager)];
    await until(() => calls.every(({ isSettled }) => isSettled));
    const [first, second] = calls.map(({ index }) => index as UsCodeIndex);
    damageRest(file());
    expect(() => first && read(first)).toThrow(expect.objectContaining(BUILDING));
    expect(() => second?.titles()).toThrow(expect.objectContaining(BUILDING));
    // The third has nothing to look up, and closes its answer with the state of the index.
    expect(manager.status()).toEqual({
      builtAt: '2026-12-22T11:00:00.000Z',
      lastCheckedAt: '2026-12-22T11:00:00.000Z',
    });
    expect(await ask(manager)).toEqual({ words: WORDS });
  });

  it('does not touch the index that has just taken its place', async () => {
    const manager = await serving(2 * DAY_MS, { refreshHours: 0 });
    const { index: old } = await answer(manager);
    olrc.publish(NEWER);
    make().start();
    await idle();
    damageRest(file());
    await clock.advance(1001);
    // This call moves to the new index while the one before still holds the old one.
    const next = manager.acquire(never);
    expect(() => old && read(old)).toThrow(expect.objectContaining(UNREADABLE));
    expect((await next).release.releasePoint).toBe(NEWER);
    expect(await ask(manager)).toEqual({ words: WORDS });
    expect(readJson(path, POINTER)).not.toHaveProperty('damagedAt');
    expect(build.releases).toHaveLength(1);
  });

  describe('while a check is running', () => {
    it('is built as soon as that check is given up, and no call hears of a failure', async () => {
      await seed(2 * DAY_MS);
      olrc.pageFaults.push({ kind: 'hang' });
      const manager = make();
      manager.start();
      damageRest(file());
      expect((await ask(manager)).error).toMatchObject(BUILDING);
      expect(await ask(manager)).toEqual({ words: WORDS });
      const [check, page] = olrc.pageRequests;
      expect(check?.headers['if-modified-since']).toBe(PAGE_DATE);
      expect(check?.signal?.aborted).toBe(true);
      expect(page?.headers['if-modified-since']).toBeUndefined();
      expect(manager.status()).toEqual({ builtAt: NOW, lastCheckedAt: NOW });
      expect(readJson(path, POINTER)).toMatchObject({ builtAt: NOW, repairs: 1 });
    });

    it.each([0, 1, 2, 3, 4, 5, 6, 8, 10])(
      'is never put back by it, here when it is met %i turns after the start',
      async (turns) => {
        await seed(2 * DAY_MS);
        const manager = make();
        manager.start();
        damageTable(file(), 'texts');
        for (let count = 0; count < turns; count++) await turn();
        expect((await ask(manager)).error).toMatchObject(BUILDING);
        expect(await ask(manager)).toEqual({ words: WORDS });
        await idle();
        expect(readJson(path, POINTER)).toMatchObject({ builtAt: NOW, repairs: 1 });
        expect(readJson(path, POINTER)).not.toHaveProperty('damagedAt');
        expect(build.releases).toHaveLength(1);
      },
    );

    it('keeps what was downloaded of a newer release', async () => {
      await seed(2 * DAY_MS);
      olrc.publish(NEWER);
      const held = new HeldZip();
      olrc.zipFaults.push(held);
      const manager = make();
      manager.start();
      await held.send(300);
      damageRest(file());
      expect((await ask(manager)).error).toMatchObject(BUILDING);
      expect(await ask(manager)).toEqual({ words: WORDS });
      expect(await pointOf(manager)).toBe(NEWER);
      expect(olrc.zipRequests.map(({ headers }) => headers.range)).toEqual([
        undefined,
        'bytes=300-',
      ]);
      await idle();
      expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(NEWER)].sort());
      expect(readJson(path, POINTER)).toMatchObject({ repairs: 1 });
    });

    it('is not built when the server stops', async () => {
      await seed(2 * DAY_MS);
      olrc.pageFaults.push({ kind: 'hang' });
      const manager = make();
      manager.start();
      damageRest(file());
      const asked = ask(manager);
      await asked;
      await manager.stop();
      expect(build.releases).toEqual([]);
      expect((await answer(manager)).error).toMatchObject({ message: 'The server is stopping.' });
    });
  });

  describe('again and again', () => {
    /** Has a call meet damage, and lets the repair end. Gives what the call was told. */
    async function damageAgain(manager: IndexManager): Promise<unknown> {
      damageRest(file());
      const { error } = await ask(manager);
      await idle();
      return error;
    }

    it('is built twice, and not a third time before a day has passed', async () => {
      const manager = await serving();
      for (const repairs of [1, 2]) {
        expect(await damageAgain(manager)).toMatchObject(BUILDING);
        expect(readJson(path, POINTER)).toMatchObject({ repairs });
        await clock.advance(HOUR_MS);
      }
      olrc.requests.length = 0;
      // The call that meets it is told the truth at once, and so is each one after it.
      expect(await damageAgain(manager)).toMatchObject(DAMAGED_AGAIN);
      expect((await ask(manager)).error).toMatchObject(DAMAGED_AGAIN);
      expect(existsSync(file())).toBe(false);

      await manager.stop();
      const restarted = make();
      restarted.start();
      expect((await ask(restarted)).error).toMatchObject(DAMAGED_AGAIN);
      for (let hours = 0; hours < 22; hours++) {
        await pass(HOUR_MS, 10 * MINUTE_MS);
        expect((await ask(restarted)).error).toMatchObject(DAMAGED_AGAIN);
      }
      expect(olrc.requests).toEqual([]);

      // The last build came an hour before the third damage.
      await pass(HOUR_MS, 10 * MINUTE_MS);
      expect(await ask(restarted)).toEqual({ words: WORDS });
      expect(olrc.zipRequests).toHaveLength(1);
      expect(readJson(path, POINTER)).toMatchObject({ repairs: 3 });
    });

    it('is limited in the same way when it cannot even be opened', async () => {
      await seed(HOUR_MS);
      const start = async () => {
        const manager = make();
        manager.start();
        const said = await ask(manager);
        await idle();
        await manager.stop();
        await clock.advance(HOUR_MS);
        return said;
      };
      for (const repairs of [1, 2]) {
        damageHeader(file());
        expect(await start()).toEqual({ words: WORDS });
        expect(readJson(path, POINTER)).toMatchObject({ repairs });
      }
      olrc.requests.length = 0;
      damageHeader(file());
      expect((await start()).error).toMatchObject(DAMAGED_AGAIN);
      expect(olrc.requests).toEqual([]);
    });

    it('is built without a limit when each file has held for a day', async () => {
      const manager = await serving(HOUR_MS, { refreshHours: 8760 });
      for (let day = 0; day < 4; day++) {
        expect(await damageAgain(manager)).toMatchObject(BUILDING);
        expect(readJson(path, POINTER)).toMatchObject({ repairs: 1 });
        await clock.advance(DAY_MS);
      }
      expect(olrc.zipRequests).toHaveLength(4);
    });
  });

  describe('in a directory of two processes', () => {
    it('is left by the other one within a second or so, which waits for the same build', async () => {
      const finder = await serving();
      const other = make();
      other.start();
      expect(await ask(other)).toEqual({ words: WORDS });
      damageRest(file());
      build.hold();
      expect((await ask(finder)).error).toMatchObject(BUILDING);
      await until(() => build.isHolding);
      build.report(22, 58);
      await clock.advance(2 * SECOND_MS);
      const waiting = call(other);
      await clock.advance(25 * SECOND_MS);
      expect(waiting.error).toMatchObject({
        message: 'The US Code index was damaged and is being built again: indexing file 23 of 58.',
        data: { reason: 'index_building' },
      });
      build.finish();
      expect(await ask(finder)).toEqual({ words: WORDS });
      await clock.advance(SECOND_MS);
      expect(await ask(other)).toEqual({ words: WORDS });
      expect(build.releases).toHaveLength(1);
      expect(olrc.zipRequests).toHaveLength(1);
    });

    it('is built once when both meet the damage', async () => {
      const first = await serving();
      const second = make();
      second.start();
      damageRest(file());
      const told = await Promise.all([ask(first), ask(second)]);
      expect(told).toMatchObject([{ error: BUILDING }, { error: BUILDING }]);
      expect(await ask(first)).toEqual({ words: WORDS });
      await clock.advance(SECOND_MS);
      expect(await ask(second)).toEqual({ words: WORDS });
      expect(build.releases).toHaveLength(1);
      expect(readJson(path, POINTER)).toMatchObject({ repairs: 1 });
    });

    it('waits for the check of the other one, which knows nothing of it', async () => {
      await seed(2 * DAY_MS);
      const held = new HeldZip();
      olrc.publish(NEWER);
      olrc.zipFaults.push(held);
      const checking = make();
      checking.start();
      await held.send(300);
      const finder = make({ refreshHours: 0 });
      finder.start();
      damageRest(file());
      expect((await ask(finder)).error).toMatchObject({ data: { reason: 'index_building' } });
      // Only the holder of the lock changes the directory.
      expect(readJson(path, POINTER)).not.toHaveProperty('damagedAt');
      expect(existsSync(file())).toBe(true);
      const waiting = call(finder);
      await held.send(700);
      held.end();
      await clock.runUntil(() => waiting.isSettled || existsSync(file(NEWER)));
      await clock.advance(SECOND_MS);
      await until(() => waiting.isSettled);
      expect(waiting.index?.release.releasePoint).toBe(NEWER);
      expect(build.releases).toHaveLength(1);
    });

    it('is not opened by one that starts later, which goes on when the first one stops', async () => {
      const first = await serving();
      damageRest(file());
      build.hold();
      await ask(first);
      await until(() => build.isHolding);
      await first.stop();
      const next = make();
      next.start();
      const waiting = call(next);
      await until(() => build.isHolding);
      build.report(3, 58);
      await clock.advance(25 * SECOND_MS);
      expect((waiting.error as McpError).message).toBe(
        'The US Code index was damaged and is being built again: indexing file 4 of 58.',
      );
      build.finish();
      expect(await ask(next)).toEqual({ words: WORDS });
      expect(readJson(path, POINTER)).toMatchObject({ repairs: 1 });
      // The zip of the first one was complete.
      expect(olrc.zipRequests).toHaveLength(1);
    });

    // Permissions do not bind the superuser.
    it.skipIf(process.getuid?.() === 0)(
      'is given up by one that cannot write, until another one has built it again',
      async () => {
        const reader = await serving(HOUR_MS, { refreshHours: 0 });
        damageRest(file());
        chmodSync(path, 0o555);
        try {
          await ask(reader);
          for (let time = 0; time < 2; time++) {
            expect((await ask(reader)).error).toMatchObject({
              message:
                'The US Code index was damaged and could not be built again: the index directory cannot be written; set USCODE_INDEX_DIR to a writable directory.',
              data: { reason: 'index_unavailable' },
            });
          }
          expect(olrc.requests).toEqual([]);
        } finally {
          chmodSync(path, 0o755);
        }
        const writer = make();
        writer.start();
        expect((await ask(writer)).error).toMatchObject(BUILDING);
        expect(await ask(writer)).toEqual({ words: WORDS });
        expect(await ask(reader)).toEqual({ words: WORDS });
      },
    );
  });

  describe('by an error of the disk', () => {
    /** SQLITE_IOERR_READ */
    const REFUSED = 266;
    /** SQLITE_IOERR_VNODE */
    const DELETED = 6922;
    /** SQLITE_IOERR_GETTEMPPATH */
    const NO_TEMPORARY_FILE = 6410;

    it('is opened anew first, and counts as damaged when the same file gives it again', async () => {
      const manager = await serving();
      failReads(REFUSED);
      expect((await ask(manager)).error).toMatchObject(UNREADABLE);
      expect(await ask(manager)).toEqual({ words: WORDS });
      expect(olrc.requests).toEqual([]);
      failReads(REFUSED);
      expect((await ask(manager)).error).toMatchObject(BUILDING);
      expect(await ask(manager)).toEqual({ words: WORDS });
      // Another file starts with a clean record.
      failReads(REFUSED);
      expect((await ask(manager)).error).toMatchObject(UNREADABLE);
      expect(build.releases).toHaveLength(1);
    });

    it('is only opened anew, however often its connection is lost', async () => {
      const manager = await serving();
      for (let time = 0; time < 3; time++) {
        failReads(DELETED);
        expect((await ask(manager)).error).toMatchObject(UNREADABLE);
        expect(await ask(manager)).toEqual({ words: WORDS });
      }
      expect(olrc.requests).toEqual([]);
    });

    it('is left alone when the error is about a temporary file', async () => {
      const manager = await serving();
      const { index } = await answer(manager);
      for (let time = 0; time < 3; time++) {
        failReads(NO_TEMPORARY_FILE);
        expect((await ask(manager)).error).toMatchObject({ errcode: NO_TEMPORARY_FILE });
      }
      expect((await answer(manager)).index).toBe(index);
      expect(olrc.requests).toEqual([]);
    });

    it('does not end a check with a failure', async () => {
      await seed(2 * DAY_MS);
      olrc.pageFaults.push({ kind: 'hang' });
      const manager = make();
      manager.start();
      failReads(DELETED);
      expect((await ask(manager)).error).toMatchObject(UNREADABLE);
      expect(await ask(manager)).toEqual({ words: WORDS });
      await idle();
      expect(manager.status()).toEqual({
        builtAt: '2026-12-20T12:00:00.000Z',
        lastCheckedAt: NOW,
      });
      expect(build.releases).toEqual([]);
    });

    // There Bun uses the SQLite of the system, which does not read a deleted file.
    it.runIf(process.versions.bun !== undefined && process.platform === 'darwin')(
      'is built again by the call after the first when its file was deleted',
      async () => {
        const manager = await serving();
        const { index } = await answer(manager);
        rmSync(file());
        let failure: unknown;
        // The system tells SQLite of it a moment later.
        await until(() => {
          try {
            if (index) read(index);
          } catch (error) {
            failure = error;
          }
          return failure !== undefined;
        });
        expect(failure).toMatchObject(UNREADABLE);
        build.hold();
        const waiting = call(manager);
        await until(() => build.isHolding);
        await clock.advance(25 * SECOND_MS);
        expect((waiting.error as McpError).message).toBe(
          'The US Code index is being built again: indexing file 1 of 58.',
        );
        build.finish();
        expect(await ask(manager)).toEqual({ words: WORDS });
        expect(readJson(path, POINTER)).not.toHaveProperty('repairs');
      },
    );
  });
});

// Permissions do not bind the superuser.
describe.skipIf(process.getuid?.() === 0)('a directory that can be read but not written', () => {
  afterEach(() => chmodSync(path, 0o755));
  const problem =
    'The index directory cannot be written; set USCODE_INDEX_DIR to a writable directory.';

  it('serves the index in it and keeps the failed check in memory', async () => {
    await seed(2 * DAY_MS);
    chmodSync(path, 0o555);
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status()).toEqual({
      builtAt: '2026-12-20T12:00:00.000Z',
      lastCheckedAt: '2026-12-20T12:00:00.000Z',
      lastProblem: problem,
    });
    expect(readJson(path, POINTER).lastProblem).toBeUndefined();
    expect(olrc.requests).toEqual([]);
  });

  it('serves the index in it when the lock file is missing as well', async () => {
    await seed(2 * DAY_MS);
    rmSync(join(path, LOCK));
    chmodSync(path, 0o555);
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status().lastProblem).toBe(problem);
  });

  it('recovers and serves a sound index when the pointer is missing too, keeping the write failure in memory', async () => {
    await seed(HOUR_MS);
    rmSync(join(path, POINTER));
    chmodSync(path, 0o555);
    const manager = make();
    manager.start();
    expect(await pointOf(manager)).toBe(POINT);
    await turn();
    expect(manager.status().lastProblem).toBe(problem);
    expect(olrc.requests).toEqual([]);
  });

  it('is the cause when there is no index in it, and nothing is downloaded', async () => {
    mkdirSync(path);
    chmodSync(path, 0o555);
    const manager = make();
    manager.start();
    expect((await answer(manager)).error).toMatchObject({
      message:
        'The US Code index is not available: the index directory cannot be written; set USCODE_INDEX_DIR to a writable directory.',
      data: { reason: 'index_unavailable' },
    });
    expect(olrc.requests).toEqual([]);
  });

  it('is the cause when it cannot even be made', async () => {
    mkdirSync(path);
    chmodSync(path, 0o555);
    const manager = make({ directory: join(path, 'index') });
    manager.start();
    expect((await answer(manager)).error).toMatchObject({
      message: expect.stringContaining('the index directory cannot be written'),
    });
  });
});

describe('a release point whose build keeps failing its checks', () => {
  beforeEach(() => {
    build.result = { sections: 12 };
  });
  const zips = () => olrc.zipRequests.length;

  it('is downloaded twice and then not for a day, however many calls come', async () => {
    const manager = make();
    manager.start();
    await idle();
    await pass(MINUTE_MS, MINUTE_MS);
    expect(zips()).toBe(2);
    // The second failure came a minute after the start.
    for (let minutes = 10; minutes < 24 * 60; minutes += 10) {
      await clock.advance(10 * MINUTE_MS);
      const { error } = await answer(manager);
      expect((error as McpError).message).toBe(
        'The US Code index is not available: the downloaded Code failed its checks.',
      );
      await idle();
    }
    expect(zips()).toBe(2);
    // Every call did look whether another release point was out.
    expect(olrc.pageRequests.length).toBeGreaterThan(143);

    await clock.advance(10 * MINUTE_MS);
    await answer(manager);
    await idle();
    expect(zips()).toBe(3);
  });

  it('rests across a restart and in a second process', async () => {
    const first = make();
    first.start();
    await idle();
    await pass(MINUTE_MS, MINUTE_MS);
    await first.stop();
    expect(zips()).toBe(2);

    const [restarted, other] = [make(), make()];
    restarted.start();
    await answer(restarted);
    await idle();
    other.start();
    await answer(other);
    await pass(3 * HOUR_MS, 10 * MINUTE_MS);
    expect(zips()).toBe(2);
    expect(olrc.pageRequests.length).toBeGreaterThan(4);
  });

  it('counts the failures of two processes together', async () => {
    const first = make();
    first.start();
    await idle();
    await first.stop();
    const second = make();
    second.start();
    await idle();
    expect(zips()).toBe(2);
    await clock.advance(61 * SECOND_MS);
    await answer(second);
    expect(zips()).toBe(2);
  });

  it('rests with an index in use, which stays, and is tried again a day later', async () => {
    build.result = {};
    await seed(2 * DAY_MS);
    build.result = { sections: 12 };
    olrc.publish(NEWER);
    const manager = make({ refreshHours: 1 });
    manager.start();
    await idle();
    await pass(HOUR_MS, HOUR_MS);
    expect(zips()).toBe(2);
    await pass(23 * HOUR_MS, HOUR_MS);
    expect(zips()).toBe(2);
    expect(olrc.pageRequests).toHaveLength(25);
    expect(await pointOf(manager)).toBe(POINT);
    expect(manager.status().lastProblem).toBe(
      'Release point 119-163 failed its checks 2 times. It is tried again a day after the last time.',
    );

    build.result = {};
    await pass(HOUR_MS, HOUR_MS);
    expect(zips()).toBe(3);
    expect(await pointOf(manager)).toBe(NEWER);
    expect(manager.status().lastProblem).toBeUndefined();
    expect(filesIn(path)).not.toContain(REJECTION);
  });

  it('gives way at once to another one', async () => {
    const manager = make();
    manager.start();
    await idle();
    await pass(MINUTE_MS, MINUTE_MS);
    build.result = {};
    olrc.publish(NEWER);
    await clock.advance(61 * SECOND_MS);
    expect(await pointOf(manager)).toBe(NEWER);
    await idle();
    expect(filesIn(path)).toEqual([LOCK, POINTER, indexFile(NEWER)].sort());
  });

  it('is tried again when the record of it is damaged', async () => {
    const manager = make();
    manager.start();
    await idle();
    await pass(MINUTE_MS, MINUTE_MS);
    writeFileSync(join(path, REJECTION), '{"releasePoint":"119-1');
    await clock.advance(61 * SECOND_MS);
    await answer(manager);
    await idle();
    expect(zips()).toBe(3);
    expect(readJson(path, REJECTION)).toMatchObject({ failures: 1, releasePoint: POINT });
  });

  it('rests as well when the failure is that its index cannot be opened', async () => {
    build.result = {};
    build.write = (file) => writeFileSync(file, Buffer.alloc(8192, 7));
    const manager = make();
    manager.start();
    expect((await answer(manager)).error).toMatchObject({
      message: 'The US Code index is not available: the downloaded Code failed its checks.',
    });
    await idle();
    await pass(MINUTE_MS, MINUTE_MS);
    expect(zips()).toBe(2);
    await clock.advance(61 * SECOND_MS);
    await answer(manager);
    await idle();
    expect(zips()).toBe(2);
  });
});

describe('a new index that cannot be opened', () => {
  it('does not take the place of the one in use, on disk either', async () => {
    await seed(2 * DAY_MS);
    olrc.publish(NEWER);
    build.write = (file, release) => {
      writeIndex(file, release);
      truncateSync(file, 4096);
    };
    const manager = make();
    manager.start();
    await idle();
    expect(await pointOf(manager)).toBe(POINT);
    await clock.advance(2 * MINUTE_MS);
    expect(readJson(path, POINTER).releasePoint).toBe(POINT);
    const restarted = make({ refreshHours: 0 });
    restarted.start();
    expect(await pointOf(restarted)).toBe(POINT);
    expect(restarted.status().lastProblem).toBe('The new index was built but cannot be opened.');
  });
});

describe('stopping', () => {
  it('during a download keeps what has arrived, and the next start goes on from there', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const manager = make();
    manager.start();
    await held.send(300);
    const waiting = call(manager);
    await manager.stop();
    await turn();
    expect(waiting.error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'The server is stopping.',
    });
    expect(filesIn(path)).toContain(downloadFile(POINT));

    const next = make();
    next.start();
    expect(await pointOf(next)).toBe(POINT);
    expect(olrc.zipRequests.map(({ headers }) => headers.range)).toEqual([undefined, 'bytes=300-']);
    expect(build.zips).toEqual([bytesOf(1000)]);
  });

  it('during a build leaves no build and no progress, and gives the lock back', async () => {
    build.hold();
    const manager = make();
    manager.start();
    await until(() => build.isHolding);
    await manager.stop();
    expect(
      filesIn(path).filter((name) => /^(\.build|progress|rejected|current)/.test(name)),
    ).toEqual([]);
    using lock = BuildLock.tryTake(join(path, LOCK));
    expect(lock).toBeDefined();
  });

  it('ends the wait for the lock of another process', async () => {
    mkdirSync(path);
    using _ = BuildLock.tryTake(join(path, LOCK));
    const manager = make();
    manager.start();
    await manager.stop();
    await clock.advance(HOUR_MS);
    expect(olrc.requests).toEqual([]);
  });

  it('closes the index, refuses later calls, and starts nothing more', async () => {
    await seed(HOUR_MS);
    const manager = make();
    manager.start();
    const { index } = await answer(manager);
    await manager.stop();
    await manager.stop();
    expect(() => index?.unitById(1)).toThrow();
    expect((await answer(manager)).error).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'The server is stopping.',
    });
    manager.start();
    await clock.advance(3 * DAY_MS);
    expect(olrc.requests).toEqual([]);
  });
});

describe('the manager of the server', () => {
  it('is there once it has been initialized', () => {
    expect(() => getIndexManager()).toThrow(
      'IndexManager not initialized. Call initIndexManager() in setup().',
    );
    const manager = initIndexManager({ directory: path, refreshHours: 0, version: '0.1.0' });
    expect(getIndexManager()).toBe(manager);
  });
});
