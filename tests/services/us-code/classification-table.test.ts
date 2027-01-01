/**
 * @fileoverview OLRC Code-order tables and their coverage apart from the text edition.
 * @module tests/services/us-code/classification-table.test
 */
import { describe, expect, it } from 'vitest';
import { readClassifications } from '@/services/us-code/classification-table.js';
import { IndexDirectory } from '@/services/us-code/index-directory.js';
import { IndexManager } from '@/services/us-code/index-manager.js';
import { refreshTables } from '@/services/us-code/olrc-tables.js';
import { FakeOlrc, PAGE_DATE } from '../../helpers/olrc.js';
import { startClock, until } from '../../helpers/real-io.js';
import { publishIndex } from '../../helpers/served-index.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { packFixtures, RELEASE } from '../../helpers/uslm-index.js';

const list = '<a href="tbl119cd_1st.html">first</a><a href="tbl119cd_2nd.html">second</a>';
const first = `(Public Laws 119-1 through 119-73)
<PRE>
Title Section      Description      Pub. L.  Sec.                  139 Stat.
-------------      -----------      -------------                  ---------
1     1            nt new           119-4    3                        10
</pre>`;
const second = `(Public Law 119-70 and Public Laws 119-74 through 119-164)
<PRE>
Title Section      Description      Pub. L.  Sec.                  140 Stat.
-------------      -----------      -------------                  ---------
2     60a          nt [tbl]         119-163                           <a href="/statviewer.html?volume=140&page=1357">1357</a>
16    824p                          119-155  2101(a)-(e)(1)           1227-1230
38    5701         nt prec new      119-163  237                      1405
42    4332                          119-155  1104                     1153
42    4337         new              119-155  2201                     1268
42    4347         new              119-155  1121(a) "209"            1171
42    4347         repealed         119-155  1121(a)                  1171
54    302701       prec             119-155  2301(a)(4)               1308
</pre>`;

describe('classification tables', () => {
  const directory = temporaryDirectory();
  const isolated = temporaryDirectory();
  const retryDirectory = temporaryDirectory();
  it('retries a failed wording check when a companion table was saved', async () => {
    const clock = startClock('2026-12-22T12:00:00.000Z');
    const olrc = new FakeOlrc();
    olrc.page = olrc.page.replaceAll('December 12', 'December 17');
    olrc.pageFaults.push({ kind: 'status', status: 403 });
    const disk = new IndexDirectory(retryDirectory);
    const fetch: typeof globalThis.fetch = async (url, init) =>
      String(url).endsWith('popularnames.html')
        ? new Response(
            '<div class="popular-name-table-entry" release-point="119-164"><p class="popular-name">ERISA</p><p content-type="see">See Employee Retirement Income Security Act</p></div>',
          )
        : olrc.fetch(url, init);
    const manager = new IndexManager({
      directory: retryDirectory,
      fetch,
      version: '0.2.1',
      refreshHours: 24,
    });
    try {
      const published = await publishIndex(
        retryDirectory,
        packFixtures(['usc42-range-placeholder.xml']),
        {
          builtAt: '2026-12-15T00:00:00.000Z',
          currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
          pageLastModified: PAGE_DATE,
        },
      );
      manager.start();
      await until(() => !!disk.readTables(published)?.popular);
      const index = await manager.acquire(new AbortController().signal);
      expect(index.release.currentThrough).toContain('December 12');
      await clock.advance(24 * 3_600_000);
      await until(() => disk.readPointer()?.checkedAt !== published.checkedAt);
      expect(index.release.currentThrough).toContain('December 17');
      expect(olrc.pageRequests.at(-1)?.headers['if-modified-since']).toBeUndefined();
      expect(olrc.zipRequests).toHaveLength(0);
    } finally {
      await manager.stop();
      clock.stop();
    }
  });
  it('recovers a later page correction even when both optional tables fail', async () => {
    const clock = startClock('2026-12-22T12:00:00.000Z');
    const olrc = new FakeOlrc();
    olrc.page = olrc.page.replaceAll('December 12', 'December 17');
    const manager = new IndexManager({
      directory: isolated,
      fetch: olrc.fetch,
      version: '0.2.1',
      refreshHours: 24,
    });
    try {
      await publishIndex(isolated, packFixtures(['usc42-range-placeholder.xml']), {
        builtAt: '2026-12-15T00:00:00.000Z',
        currentThrough: 'Public Law 119-162 (December 12, 2026), except for Public Law 119-155',
        pageLastModified: PAGE_DATE,
      });
      manager.start();
      const index = await manager.acquire(new AbortController().signal);
      await until(() => olrc.tableRequests.length === 2);
      await clock.advance(1);
      expect(index.release.currentThrough).toContain('December 17');
      expect(new IndexDirectory(isolated).readPointer()?.currentThrough).toContain('December 17');
      expect(olrc.zipRequests).toHaveLength(0);
    } finally {
      await manager.stop();
      clock.stop();
    }
  });
  it('recovers the date even if a previous check already saved the new Last-Modified, then follows 304 and table failures', async () => {
    const clock = startClock('2026-12-22T12:00:00.000Z');
    const olrc = new FakeOlrc();
    olrc.page = olrc.page.replaceAll('December 12', 'December 17');
    const disk = new IndexDirectory(directory);
    const publishedTables = () => {
      const pointer = disk.readPointer();
      return pointer && disk.readTables(pointer);
    };
    let page = second;
    let reads = 0;
    const fetch: typeof globalThis.fetch = async (url, init) => {
      switch (new URL(String(url)).pathname) {
        case '/classification/tables.html':
          return new Response(list);
        case '/classification/tbl119cd_1st.html':
          return new Response(first);
        case '/classification/tbl119cd_2nd.html':
          return new Response(page);
        case '/popularnames/popularnames.html':
          reads++;
          return new Response(
            '<div class="popular-name-table-entry" release-point="119-164not155not163"><p class="popular-name">ERISA</p><p content-type="see">See Employee Retirement Income Security Act</p></div>',
          );
        default:
          return olrc.fetch(url, init);
      }
    };
    const manager = new IndexManager({ directory, fetch, version: '0.2.1', refreshHours: 24 });
    try {
      await publishIndex(directory, packFixtures(['usc42-range-placeholder.xml']), {
        pageLastModified: PAGE_DATE,
      });
      manager.start();
      await until(() => !!publishedTables());
      const index = await manager.acquire(new AbortController().signal);
      expect(index.release.currentThrough).toContain('December 17');
      expect(disk.readPointer()?.currentThrough).toContain('December 17');
      expect(manager.tables.classification?.rows).toHaveLength(6);
      expect(manager.tables.popular?.entries[0]?.name).toBe('ERISA');
      expect(olrc.zipRequests).toHaveLength(0);
      page = 'maintenance';
      await clock.advance(24 * 3_600_000);
      await until(
        () =>
          olrc.pageRequests.length === 2 &&
          !!publishedTables()?.popular &&
          !manager.tables.classification,
      );
      expect(reads).toBe(1);
      expect(olrc.pageRequests.at(-1)?.headers['if-modified-since']).toBe(PAGE_DATE);
      expect(manager.tables.popular?.releasePoint).toBe('119-164not155not163');
      expect(
        (await manager.acquire(new AbortController().signal)).release.currentThrough,
      ).toContain('December 17');
    } finally {
      await manager.stop();
      clock.stop();
    }
  });

  it('propagates caller cancellation independently of table availability', async () => {
    const controller = new AbortController();
    const fetch: typeof globalThis.fetch = async () => {
      controller.abort();
      throw controller.signal.reason;
    };
    await expect(
      refreshTables(
        { ...RELEASE, checkedAt: '2026-12-22T12:00:00.000Z' },
        { fetch, signal: controller.signal, userAgent: 'test' },
        undefined,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('reads both sessions and distinguishes coverage from the last row', async () => {
    const read = async (path: string) =>
      path.endsWith('tables.html') ? list : path.endsWith('1st.html') ? first : second;
    const data = await readClassifications(RELEASE, read);
    expect(data.through).toBe('119-164');
    expect(data.rows.map((row) => row.number)).toEqual([
      '60a',
      '824p',
      '4332',
      '4337',
      '4347',
      '4347',
    ]);
    expect(data.rows[0]).toMatchObject({
      action: 'nt [tbl]',
      provision: '',
      statutesAtLarge: '140 Stat. 1357',
    });
    expect(data.rows[1]).toMatchObject({
      action: '',
      provision: '2101(a)-(e)(1)',
      statutesAtLarge: '140 Stat. 1227-1230',
    });
    expect(data.rows.at(-2)?.provision).toBe('1121(a) "209"');
  });

  it('discovers prior sessions when a new Congress has only one', async () => {
    const calls: string[] = [];
    const data = await readClassifications(
      { releasePoint: '119-164not155not163', currentThrough: 'Public Law 119-164' },
      async (path) => {
        calls.push(path);
        if (path.endsWith('priortables.html')) return list;
        if (path.endsWith('tables.html')) return '<a href="tbl120cd_1st.html">new</a>';
        if (path.endsWith('tbl120cd_1st.html')) return first.replaceAll('119-', '120-');
        return path.endsWith('1st.html') ? first : second;
      },
    );
    expect(calls).toHaveLength(5);
    expect(data.through).toBe('120-73');
    expect(data.rows.map((row) => row.law)).toEqual([
      '119-163',
      '119-155',
      '119-155',
      '119-155',
      '119-155',
      '119-155',
      '120-4',
    ]);
  });

  it.each(['', list, second.slice(0, -8), second.replace('119-155  1104', 'bad-law  1104')])(
    'does not present a broken table as complete',
    async (bad) => {
      await expect(
        readClassifications(RELEASE, async (path) => (path.endsWith('tables.html') ? list : bad)),
      ).rejects.toThrow();
    },
  );
});
