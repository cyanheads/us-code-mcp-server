/**
 * @fileoverview Tests for what each tool says when it has no index to answer from, a damaged one, or
 * one that was last checked long ago. A real manager reads real files, uscode.house.gov and the build are
 * stand-ins, and time passes only when a test says so.
 * @module tests/tools/index-state.tool.test
 */

import type * as fs from 'node:fs';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import type { IndexPointer } from '@/services/us-code/index-directory.js';
import { type IndexManager, initIndexManager } from '@/services/us-code/index-manager.js';
import { FakeBuild } from '../helpers/index-build.js';
import { changedCopy, damageTable, failReads } from '../helpers/index-damage.js';
import { change, POINTER } from '../helpers/index-files.js';
import { FakeOlrc, HeldZip } from '../helpers/olrc.js';
import { startClock, type TestClock, until } from '../helpers/real-io.js';
import { publishIndex, serveIndex } from '../helpers/served-index.js';
import { temporaryDirectory } from '../helpers/temporary-directory.js';
import { call, fail, type Tool } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

// How much room a volume has is up to the machine.
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof fs>();
  return { ...original, statfsSync: vi.fn(() => ({ bavail: 5_000_000, bsize: 4096 })) };
});

interface ToolCall {
  readonly input: z.input<Tool['input']>;
  readonly name: string;
  readonly tool: Tool;
}
const CALLS: readonly ToolCall[] = [
  {
    name: 'uscode_get_section',
    tool: getSectionTool,
    input: { citations: ['42 U.S.C. § 1983'] },
  },
  { name: 'uscode_search_sections', tool: searchSectionsTool, input: { query: 'rights' } },
  { name: 'uscode_browse_titles', tool: browseTitlesTool, input: {} },
  {
    name: 'uscode_find_references',
    tool: findReferencesTool,
    input: { target: '42 U.S.C. § 1983' },
  },
];

const SECOND_MS = 1000;
const DAY_MS = 24 * 60 * 60 * SECOND_MS;
/** How long a call waits for the first index. */
const WAIT_MS = 25 * SECOND_MS;

describe('wording on the index pointer', () => {
  const directory = temporaryDirectory();
  it('all four tools follow corrections on disk, while open and after a restart', async () => {
    const clock = startClock('2026-12-23T12:00:00.000Z');
    const corrected = 'Public Law 119-162 (December 17, 2026), except for Public Law 119-155';
    try {
      await publishIndex(directory, packFixtures(['usc42-range-placeholder.xml']));
      for (const first of [true, false]) {
        const manager = initIndexManager({ directory, refreshHours: 0, version: '0.0.0' });
        manager.start();
        try {
          if (first) {
            const before = await call(browseTitlesTool, {});
            expect(before.data.release.currentThrough).not.toContain('December 17');
            change(directory, POINTER, { currentThrough: corrected });
            await clock.advance(2 * SECOND_MS);
          }
          for (const { tool, input } of CALLS) {
            const { data, text } = await call(tool, input);
            expect(data.release.currentThrough).toBe(corrected);
            expect(text).toContain(corrected);
          }
        } finally {
          await manager.stop();
        }
      }
    } finally {
      clock.stop();
    }
  });

  it('keeps the index text and the same release point across checks', async () => {
    const pointer = await publishIndex(directory, packFixtures(['usc42-range-placeholder.xml']));
    const manager = initIndexManager({ directory, refreshHours: 0, version: '0.0.0' });
    manager.start();
    try {
      const { data, text } = await call(getSectionTool, { citations: ['42 USC 1983'] });
      expect(data.results[0]?.outcome).toBe('found');
      expect(text).toContain(pointer.currentThrough);
      expect(data.release.releasePoint).toBe('119-162not155');
    } finally {
      await manager.stop();
    }
  });
});

interface Watched<Value> {
  readonly settled: Promise<void>;
  /** Absent until then. */
  readonly value?: Value;
}

/** Lets a test see whether a call has been answered yet. */
function watch<Value>(promise: Promise<Value>): Watched<Value> {
  const watched: { settled: Promise<void>; value?: Value } = {
    settled: promise.then((value) => {
      watched.value = value;
    }),
  };
  return watched;
}

describe.each(CALLS)('$name without an index', ({ input, tool }) => {
  const root = temporaryDirectory();
  let made = 0;
  let olrc: FakeOlrc;
  let build: FakeBuild;
  let clock: TestClock;
  let manager: IndexManager;

  beforeEach(() => {
    clock = startClock('2026-12-22T12:00:00.000Z');
    olrc = new FakeOlrc();
    build = new FakeBuild();
    manager = initIndexManager({
      directory: join(root, String(++made)),
      fetch: olrc.fetch,
      refreshHours: 24,
      runBuild: build.run,
      version: '0.0.0',
    });
  });
  afterEach(async () => {
    await manager.stop();
    clock.stop();
  });

  it.each<[phase: string, begin: () => Promise<void>, progress: string, data: object]>([
    [
      'the release point is looked up',
      async () => {
        olrc.outage = { kind: 'hang' };
        manager.start();
      },
      'looking up the current release point',
      { phase: 'checking' },
    ],
    [
      'the download has just begun',
      async () => {
        olrc.zip = new Uint8Array(8_800_000);
        const held = new HeldZip();
        olrc.zipFaults.push(held);
        manager.start();
        await held.send(600_000);
      },
      'downloading 0.6 of 8.8 MB',
      { phase: 'downloading', done: 600_000, total: 8_800_000, unit: 'bytes' },
    ],
    [
      'the download has gone on long enough to tell its end',
      async () => {
        olrc.zip = new Uint8Array(8_800_000);
        const held = new HeldZip();
        olrc.zipFaults.push(held);
        manager.start();
        await held.send(600_000);
        await clock.advance(10 * SECOND_MS);
        await held.send(600_000);
      },
      'downloading 1.2 of 8.8 MB, about 2 minutes left',
      { phase: 'downloading', done: 1_200_000, total: 8_800_000, unit: 'bytes', secondsLeft: 64 },
    ],
    [
      'the titles are indexed',
      async () => {
        build.hold();
        manager.start();
        await until(() => build.isHolding);
        build.report(22, 58);
      },
      'indexing file 23 of 58',
      { phase: 'indexing', done: 22, total: 58, unit: 'files' },
    ],
  ])('waits 25 s and says so while %s', async (_, begin, progress, data) => {
    await begin();
    const refused = watch(fail(tool, input));
    await clock.advance(WAIT_MS - 1);
    expect(refused.value).toBeUndefined();
    await clock.advance(1);
    await refused.settled;
    expect(refused.value).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: `The US Code index is being built for the first time: ${progress}.`,
    });
    expect(refused.value?.data).toEqual({
      reason: 'index_building',
      ...data,
      retryable: true,
      recovery: {
        hint: 'Call the same tool again with the same arguments. Each call waits up to 25 seconds for the index to finish.',
      },
    });
  });

  it('names the cause when the first index cannot be built', async () => {
    olrc.outage = { kind: 'refuse' };
    manager.start();
    const refused = watch(fail(tool, input));
    await clock.runUntil(() => refused.value !== undefined);
    expect(refused.value).toMatchObject({
      code: JsonRpcErrorCode.ServiceUnavailable,
      message: 'The US Code index is not available: could not reach uscode.house.gov.',
    });
    expect(refused.value?.data).toEqual({
      reason: 'index_unavailable',
      retryable: true,
      recovery: {
        hint: 'Call the same tool again in one minute to start another attempt. If it repeats, report the message to whoever runs the server.',
      },
    });
  });

  it('stops waiting when its caller cancels, and another call is still answered', async () => {
    build.hold();
    manager.start();
    await until(() => build.isHolding);
    const caller = new AbortController();
    const cancelled = watch(fail(tool, input, caller.signal));
    const other = watch(call(tool, input));
    caller.abort(new Error('The client went away.'));
    // Time stands still, so only the signal can end the wait.
    await until(() => cancelled.value !== undefined);
    expect(cancelled.value).toMatchObject({
      code: JsonRpcErrorCode.RequestCancelled,
      message: 'The client went away.',
    });
    expect(other.value).toBeUndefined();
    build.finish();
    await other.settled;
    expect(other.value?.data.release.releasePoint).toBe('119-162not155');
  });
});

describe('a damaged index', () => {
  const NOW = '2026-12-22T12:00:00.000Z';
  const root = temporaryDirectory();
  const PREFIX: ToolCall = {
    name: 'uscode_search_sections with a prefix',
    tool: searchSectionsTool,
    input: { query: 'depriv*' },
  };
  let made = 0;
  let clock: TestClock;
  let olrc: FakeOlrc;
  let manager: IndexManager;

  /** Serves an index, whose table `damaged` cannot be read. */
  async function serveFile(damaged?: string, fields: Partial<IndexPointer> = {}): Promise<void> {
    const directory = join(root, String(++made));
    mkdirSync(directory);
    const files = packFixtures(['usc42-range-placeholder.xml']);
    const { file } = await publishIndex(directory, files, {
      builtAt: '2026-12-22T11:00:00.000Z',
      ...fields,
    });
    const sound = join(root, `${made}.db`);
    copyFileSync(join(directory, file), sound);
    if (damaged) damageTable(join(directory, file), damaged);
    const build = new FakeBuild();
    build.write = (path) => {
      changedCopy(sound, path, `UPDATE meta SET value = '${NOW}' WHERE key = 'built_at'`);
    };
    manager = initIndexManager({
      directory,
      fetch: olrc.fetch,
      refreshHours: 0,
      runBuild: build.run,
      version: '0.0.0',
    });
    manager.start();
  }

  beforeEach(() => {
    clock = startClock(NOW);
    olrc = new FakeOlrc();
  });
  afterEach(async () => {
    await manager.stop();
    clock.stop();
  });

  it.each([...CALLS.map((each) => ({ ...each, table: 'units' })), { ...PREFIX, table: 'words' }])(
    'is told of by $name, which answers once it is built again',
    async ({ input, table, tool }) => {
      await serveFile(table);
      const refused = await fail(tool, input);
      expect(refused).toMatchObject({
        code: JsonRpcErrorCode.ServiceUnavailable,
        message:
          'The US Code index was damaged and is being built again: looking up the current release point.',
      });
      expect(refused.data).toEqual({
        reason: 'index_building',
        phase: 'checking',
        retryable: true,
        recovery: {
          hint: 'Call the same tool again with the same arguments. Each call waits up to 25 seconds for the index to finish.',
        },
      });
      const { data } = await call(tool, input);
      expect(data.release.releasePoint).toBe('119-162not155');
      expect(olrc.zipRequests).toHaveLength(1);
    },
  );

  it.each(CALLS)('that was built again twice today is laid to the disk by $name', async (each) => {
    await serveFile('units', { repairs: 2 });
    for (let time = 0; time < 2; time++) {
      const refused = await fail(each.tool, each.input);
      expect(refused.message).toBe(
        'The US Code index was damaged and could not be built again: each of the last two builds was damaged within a day; check the disk, or set USCODE_INDEX_DIR to a directory on another one.',
      );
      // In place of the advice to call again in a minute, which would start nothing.
      expect(refused.data).toEqual({
        reason: 'index_unavailable',
        retryable: true,
        recovery: {
          hint: 'Report the message to whoever runs the server. The next attempt starts a day after the last build, and no call starts one before that.',
        },
      });
    }
    expect(olrc.requests).toEqual([]);
  });

  it.each(CALLS)('is not what $name makes of one that the disk did not give', async (each) => {
    await serveFile();
    // SQLITE_IOERR_READ
    failReads(266);
    const refused = await fail(each.tool, each.input);
    expect(refused.message).toBe(
      'The US Code index is not available: the index file could not be read.',
    );
    expect(refused.data).toEqual({
      reason: 'index_unavailable',
      retryable: true,
      recovery: {
        hint: 'Call the same tool again with the same arguments. The next call opens the file anew.',
      },
    });
    const { data } = await call(each.tool, each.input);
    expect(data.release.releasePoint).toBe('119-162not155');
    expect(olrc.requests).toEqual([]);
  });
});

describe('an index last checked on December 1', () => {
  const CHECKED_AT = '2026-12-01T09:30:00.000Z';
  const NOTICE =
    'This index was last confirmed current on 2026-12-01; a newer release point may exist.';
  serveIndex(() => packFixtures(['usc42-range-placeholder.xml']), { checkedAt: CHECKED_AT });

  const answerAfter = async (ageMs: number, { input, tool }: ToolCall) => {
    vi.useFakeTimers({ now: Date.parse(CHECKED_AT) + ageMs, toFake: ['Date'] });
    const { data, markdown, text } = await call(tool, input);
    return { blocks: markdown.blocks, notice: 'notice' in data ? data.notice : '', text };
  };
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(CALLS)('is said to be old by $name once 14 days have passed', async (each) => {
    const { blocks, notice, text } = await answerAfter(14 * DAY_MS + 1, each);
    expect(notice?.split(NOTICE)).toHaveLength(2);
    expect(blocks).toContain(notice);
    expect(text.split(NOTICE)).toHaveLength(2);
  });

  it.each(CALLS)('is not remarked on by $name until then', async (each) => {
    const { notice, text } = await answerAfter(14 * DAY_MS, each);
    expect(notice ?? '').not.toContain('last confirmed');
    expect(text).not.toContain('last confirmed');
  });
});
