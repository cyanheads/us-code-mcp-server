/**
 * @fileoverview Tests for the files of the index directory: who may write them, what counts as
 * readable, and what is deleted when.
 * @module tests/services/us-code/index-directory.test
 */

import * as fs from 'node:fs';
import {
  chmodSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  IndexDirectory,
  type IndexPointer,
  type IndexProgress,
} from '@/services/us-code/index-directory.js';
import { SCHEMA_VERSION } from '@/services/us-code/schema.js';
import { writeIndex } from '../../helpers/index-build.js';
import {
  buildFile,
  downloadFile,
  downloadState,
  filesIn,
  indexFile,
  LOCK,
  POINTER,
  PROGRESS,
  REJECTION,
  readJson,
} from '../../helpers/index-files.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';

// How much room a volume has is up to the machine.
vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof fs>();
  return {
    ...original,
    fsyncSync: vi.fn(original.fsyncSync),
    statfsSync: vi.fn(original.statfsSync),
  };
});

const NOW = '2026-12-22T12:00:00.000Z';
const DAY_MS = 86_400_000;
const daysAgo = (days: number): string => new Date(Date.parse(NOW) - days * DAY_MS).toISOString();

const root = temporaryDirectory();
let made = 0;
let path: string;
let directory: IndexDirectory;

const pointer: IndexPointer = {
  file: indexFile('119-162not155'),
  releasePoint: '119-162not155',
  currentThrough: 'Public Law 119-162, except for Public Law 119-155',
  builtAt: NOW,
  checkedAt: NOW,
  pageLastModified: 'Fri, 18 Dec 2026 18:30:50 GMT',
  sections: 60_000,
  linkedRefs: 300_000,
};

/** Puts files in the directory. A value that is no string is written as JSON. */
function put(files: Readonly<Record<string, unknown>>): void {
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(join(path, name), typeof value === 'string' ? value : JSON.stringify(value));
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
  path = join(root, String(++made));
  directory = new IndexDirectory(path);
  directory.create();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the build lock', () => {
  it('goes to one holder at a time', () => {
    const other = new IndexDirectory(path);
    const first = directory.tryLock();
    expect(first).toBeDefined();
    expect(other.tryLock()).toBeUndefined();
    // The failed try must not have taken the lock away from its holder.
    expect(other.tryLock()).toBeUndefined();
    first?.[Symbol.dispose]();
    using second = other.tryLock();
    expect(second).toBeDefined();
    expect(directory.tryLock()).toBeUndefined();
  });

  it('is given out again after a file was left by a process that died', () => {
    writeFileSync(join(path, LOCK), '');
    using lock = directory.tryLock();
    expect(lock).toBeDefined();
  });

  it('belongs to one directory', () => {
    using _ = directory.tryLock();
    const other = new IndexDirectory(join(root, `${made}-other`));
    other.create();
    using lock = other.tryLock();
    expect(lock).toBeDefined();
  });

  it('fails with an error, not as if it were held, where the file cannot be made', () => {
    expect(() => new IndexDirectory(join(path, 'missing')).tryLock()).toThrow();
  });
});

describe('the pointer', () => {
  it('reads back as written and leaves no other file', () => {
    directory.writePointer(pointer);
    expect(directory.readPointer()).toEqual(pointer);
    expect(filesIn(path)).toEqual([POINTER]);
  });

  it.each([
    ['damaged', '{"file":'],
    ['empty', ''],
    ['of another shape', { ...pointer, sections: 'many' }],
    ['without a date that can be read', { ...pointer, checkedAt: 'yesterday' }],
    ['naming a file outside the directory', { ...pointer, file: '../uscode-s1-1.db' }],
    ['naming a file that is no index', { ...pointer, file: 'notes.txt' }],
    ['marked with a date that cannot be read', { ...pointer, damagedAt: 'today' }],
  ])('counts as absent when it is %s', (_, value) => {
    put({ [POINTER]: value });
    expect(directory.readPointer()).toBeUndefined();
  });

  it('is told apart from the one before it, even when both say the same', () => {
    expect(directory.pointerStamp()).toBeUndefined();
    directory.writePointer(pointer);
    const before = directory.pointerStamp();
    expect(directory.pointerStamp()).toBe(before);
    directory.writePointer(pointer);
    expect(directory.pointerStamp()).not.toBe(before);
  });

  it('says whether its index is there', () => {
    expect(directory.hasIndex(pointer)).toBe(false);
    put({ [pointer.file]: 'index' });
    expect(directory.hasIndex(pointer)).toBe(true);
  });

  it('flushes pointer and rejection writes to disk, skips fsync for progress, and tolerates directory fsync failure', () => {
    const sync = vi.mocked(fsyncSync);
    sync.mockClear();
    directory.writePointer(pointer);
    expect(sync).toHaveBeenCalled();

    sync.mockClear();
    directory.recordRejection('119-163');
    expect(sync).toHaveBeenCalled();

    sync.mockClear();
    directory.writeProgress({ phase: 'checking' });
    expect(sync).not.toHaveBeenCalled();

    // Directory fsync can return EINVAL/EPERM/EBADF on some filesystems or Windows.
    sync.mockClear();
    sync
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw Object.assign(new Error('unsupported dir sync'), { code: 'EINVAL' });
      });
    expect(() => directory.writePointer(pointer)).not.toThrow();
    expect(directory.readPointer()).toEqual(pointer);
    expect(sync).toHaveBeenCalledTimes(2);

    // File fsync failures must still propagate.
    sync.mockImplementationOnce(() => {
      throw Object.assign(new Error('disk io error'), { code: 'EIO' });
    });
    expect(() => directory.writePointer(pointer)).toThrow('disk io error');
  });

  it('lists only candidate index files of the current schema version', () => {
    put({
      [indexFile('119-160')]: 'a',
      [indexFile('119-162not155')]: 'b',
      [`${indexFile('119-160')}-journal`]: '',
      [buildFile(123)]: 'c',
      [`uscode-s${SCHEMA_VERSION + 1}-119-162.db`]: 'd',
      [`uscode-s${SCHEMA_VERSION}-bad name.db`]: 'e',
      'notes.txt': 'f',
    });
    expect(directory.indexFiles()).toEqual([indexFile('119-160'), indexFile('119-162not155')]);
  });
});

describe('progress', () => {
  it.each<IndexProgress>([
    { phase: 'checking' },
    { phase: 'downloading', done: 5, total: 10, unit: 'bytes' },
    { phase: 'downloading', done: 5, total: 10, unit: 'bytes', secondsLeft: 70 },
    { phase: 'indexing', done: 5, total: 58, unit: 'files' },
  ])('reads back as written: %o', (progress) => {
    directory.writeProgress(progress);
    expect(directory.readProgress()).toEqual(progress);
    expect(filesIn(path)).toEqual([PROGRESS]);
    directory.clearProgress();
    expect(directory.readProgress()).toBeUndefined();
    expect(filesIn(path)).toEqual([]);
  });

  it('counts as absent when another version wrote a phase this one does not know', () => {
    put({ [PROGRESS]: { phase: 'polishing' } });
    expect(directory.readProgress()).toBeUndefined();
  });
});

describe('a rejected release point', () => {
  it('counts failures in a row, and dates the last', () => {
    directory.recordRejection('119-163');
    expect(readJson(path, REJECTION)).toEqual({
      releasePoint: '119-163',
      failures: 1,
      at: '2026-12-22T12:00:00.000Z',
    });
    vi.setSystemTime('2026-12-22T13:00:00Z');
    directory.recordRejection('119-163');
    expect(directory.readRejection()).toEqual({
      releasePoint: '119-163',
      failures: 2,
      at: '2026-12-22T13:00:00.000Z',
    });
    expect(filesIn(path)).toEqual([REJECTION]);
  });

  it('starts at one again for another release point', () => {
    directory.recordRejection('119-163');
    directory.recordRejection('119-163');
    directory.recordRejection('119-164');
    expect(directory.readRejection()).toMatchObject({ releasePoint: '119-164', failures: 1 });
  });

  it.each([
    ['damaged', '{"releasePoint":"119-163","fail'],
    ['of another shape', { releasePoint: '119-163', failures: 2 }],
  ])('counts as none when the file is %s, and starts at one again', (_, value) => {
    put({ [REJECTION]: value });
    expect(directory.readRejection()).toBeUndefined();
    directory.recordRejection('119-163');
    expect(directory.readRejection()).toMatchObject({ failures: 1 });
  });

  it('is forgotten when cleared, and clearing twice does no harm', () => {
    directory.recordRejection('119-163');
    directory.clearRejection();
    directory.clearRejection();
    expect(filesIn(path)).toEqual([]);
  });
});

describe('publication', () => {
  const { file: _, ...index } = pointer;

  it('puts the build in place, points to it, and names nothing it replaced', () => {
    writeFileSync(directory.buildPath, 'new index');
    expect(directory.publish(index)).toBeUndefined();
    expect(filesIn(path)).toEqual([POINTER, pointer.file].sort());
    expect(readFileSync(directory.indexPath(pointer), 'utf8')).toBe('new index');
    expect(directory.readPointer()).toEqual(pointer);
  });

  it('names the file it replaced and leaves it to its readers', () => {
    directory.writePointer(pointer);
    put({ [pointer.file]: 'old index' });
    writeFileSync(directory.buildPath, 'new index');
    expect(directory.publish({ ...index, releasePoint: '119-163' })).toBe(pointer.file);
    expect(filesIn(path)).toEqual([POINTER, pointer.file, indexFile('119-163')].sort());
  });

  it('names nothing when the same release point was built again', () => {
    directory.writePointer(pointer);
    put({ [pointer.file]: 'damaged index' });
    writeFileSync(directory.buildPath, 'new index');
    expect(directory.publish(index)).toBeUndefined();
    expect(readFileSync(directory.indexPath(pointer), 'utf8')).toBe('new index');
  });

  it('gives a release point of a new shape a name that stays in the directory', () => {
    writeFileSync(directory.buildPath, 'new index');
    directory.publish({ ...index, releasePoint: '119-162not155, 157\\..' });
    expect(directory.readPointer()?.releasePoint).toBe('119-162not155, 157\\..');
    expect(filesIn(path)).toEqual([POINTER, indexFile('119-162not155__157_..')].sort());
  });

  it('leaves the old index in service when the build is not there', () => {
    directory.writePointer(pointer);
    expect(() => directory.publish({ ...index, releasePoint: '119-163' })).toThrow();
    expect(directory.readPointer()).toEqual(pointer);
  });
});

describe('leftovers', () => {
  it('go, except the index in use, downloads, and files of others', () => {
    directory.writePointer(pointer);
    const kept = {
      [pointer.file]: 'index in use',
      [REJECTION]: { releasePoint: '119-163', failures: 1, at: NOW },
      [downloadFile('119-163')]: 'half a zip',
      [downloadState('119-163')]: '{}',
      [`uscode-s${SCHEMA_VERSION + 1}-119-162not155.db`]: 'index of a newer server',
      [`.build-s${SCHEMA_VERSION + 1}-7.db`]: 'build of a newer server',
      [`current-s${SCHEMA_VERSION + 1}.json`]: { checkedAt: daysAgo(100) },
      'notes.txt': 'of the user',
    };
    put({
      ...kept,
      [indexFile('119-160')]: 'replaced index',
      [`${indexFile('119-160')}-journal`]: '',
      [buildFile(99_999)]: 'build of a dead process',
      [`${buildFile(99_999)}-journal`]: '',
      [`${POINTER}.99999`]: '{',
      [`${PROGRESS}.99999`]: '{',
      [`${REJECTION}.99999`]: '{',
    });
    directory.removeLeftovers();
    expect(filesIn(path)).toEqual([POINTER, ...Object.keys(kept)].sort());
  });

  it('keeps sound indexes and removes corrupt or unrecoverable ones when no pointer can be read', () => {
    writeIndex(join(path, indexFile('119-161')), {
      releasePoint: '119-161',
      currentThrough: 'Public Law 119-161',
    });
    const invalidBuiltAt = join(path, indexFile('119-159'));
    writeIndex(invalidBuiltAt, {
      releasePoint: '119-159',
      currentThrough: 'Public Law 119-159',
    });
    const db = new DatabaseSync(invalidBuiltAt);
    db.prepare("UPDATE meta SET value = 'not-an-iso-date' WHERE key = 'built_at'").run();
    db.close();
    put({
      [POINTER]: '{',
      [indexFile('119-160')]: 'corrupt',
      [`${indexFile('119-161')}-journal`]: '',
    });
    directory.removeLeftovers();
    expect(filesIn(path)).toEqual([POINTER, indexFile('119-161')].sort());
  });

  it('of this process alone go when its build fails', () => {
    writeFileSync(directory.buildPath, 'half an index');
    writeFileSync(`${directory.buildPath}-journal`, '');
    put({ [buildFile(99_999)]: 'build of another process' });
    directory.removeBuild();
    expect(filesIn(path)).toEqual([buildFile(99_999)]);
  });
});

describe('a damaged index', () => {
  it('is marked with the time it was found, for as long as the pointer names it', () => {
    directory.writePointer({ ...pointer, repairs: 1 });
    const before = directory.pointerStamp();
    vi.setSystemTime('2026-12-22T13:00:00Z');
    const marked = { ...pointer, damagedAt: '2026-12-22T13:00:00.000Z', repairs: 1 };
    expect(directory.markDamaged({ ...pointer, repairs: 1 })).toEqual(marked);
    expect(directory.readPointer()).toEqual(marked);
    // Which is how other processes notice.
    expect(directory.pointerStamp()).not.toBe(before);

    vi.setSystemTime('2026-12-22T14:00:00Z');
    expect(directory.markDamaged(marked)).toEqual(marked);
    expect(directory.readPointer()).toEqual(marked);
  });

  it('goes with the leftovers once it is marked, and its pointer stays', () => {
    directory.writePointer(pointer);
    put({ [pointer.file]: 'damaged index', [downloadFile('119-163')]: 'half a zip' });
    directory.removeLeftovers();
    expect(filesIn(path)).toContain(pointer.file);
    directory.markDamaged(pointer);
    directory.removeLeftovers();
    expect(filesIn(path)).toEqual([POINTER, downloadFile('119-163')].sort());
  });

  it('gives way to the index that is built in its place, under the same name', () => {
    const { file: _, ...index } = pointer;
    directory.markDamaged(pointer);
    writeFileSync(directory.buildPath, 'new index');
    expect(directory.publish({ ...index, repairs: 1 })).toBeUndefined();
    expect(directory.readPointer()).toEqual({ ...pointer, repairs: 1 });
  });
});

describe('downloads', () => {
  const files = {
    [downloadFile('119-162not155')]: 'half a zip',
    [downloadState('119-162not155')]: '{}',
    [downloadFile('119-162')]: 'half a zip',
    [downloadState('119-162')]: '{}',
  };

  it('of other release points go, however alike their names', () => {
    put(files);
    directory.removeDownloads('119-162');
    expect(filesIn(path)).toEqual([downloadState('119-162'), downloadFile('119-162')].sort());
  });

  it('all go when none is wanted', () => {
    put(files);
    directory.removeDownloads();
    expect(filesIn(path)).toEqual([]);
  });

  it('are kept where they are looked for', () => {
    expect(directory.downloadPaths('119-162not155')).toEqual({
      path: join(path, downloadFile('119-162not155')),
      statePath: join(path, downloadState('119-162not155')),
    });
  });
});

describe('a replaced index', () => {
  it('goes once the pointer names another one', () => {
    directory.writePointer(pointer);
    put({ [pointer.file]: 'index', [indexFile('119-160')]: 'replaced' });
    directory.removeReplaced(indexFile('119-160'));
    expect(filesIn(path)).toEqual([POINTER, pointer.file].sort());
  });

  it('stays while the pointer names it, as after a return to that release point', () => {
    directory.writePointer(pointer);
    put({ [pointer.file]: 'index' });
    directory.removeReplaced(pointer.file);
    expect(filesIn(path)).toEqual([POINTER, pointer.file].sort());
  });
});

describe('files of an older schema', () => {
  const old = SCHEMA_VERSION - 1;
  const files = {
    [`uscode-s${old}-119-150.db`]: 'index',
    [`.build-s${old}-77.db`]: 'build',
    [`build-s${old}.lock`]: '',
    [`progress-s${old}.json`]: '{}',
    [`rejected-s${old}.json`]: '{}',
  };
  const oldPointer = `current-s${old}.json`;

  it.each([
    ['an update begins', () => directory.removeLeftovers()],
    ['a replaced index is deleted', () => directory.removeReplaced('uscode-none.db')],
  ])('stay for a week after its last check and then go, when %s', (_, run) => {
    put({ ...files, [oldPointer]: { checkedAt: daysAgo(6.99) } });
    run();
    expect(filesIn(path)).toEqual([oldPointer, ...Object.keys(files)].sort());

    put({ [oldPointer]: { checkedAt: daysAgo(7) }, 'notes.txt': 'of the user' });
    run();
    expect(filesIn(path)).toEqual(['notes.txt']);
  });
});

describe('free space', () => {
  const free = (bytes: number) =>
    vi.mocked(fs.statfsSync).mockReturnValueOnce({
      ...fs.statfsSync(path),
      bavail: bytes / 1000,
      bsize: 1000,
    } as fs.StatsFs);

  it('must be 1 GB', () => {
    free(1_000_000_000);
    expect(() => directory.requireFreeSpace()).not.toThrow();
    free(999_999_000);
    expect(() => directory.requireFreeSpace()).toThrowError(
      expect.objectContaining({
        code: 'disk_full',
        message: 'Not enough free disk space (1 GB is needed).',
      }),
    );
  });
});

describe('a directory', () => {
  it('is made with the ones above it, and may be there already', () => {
    const deep = join(path, 'a', 'b');
    new IndexDirectory(deep).create();
    new IndexDirectory(deep).create();
    expect(existsSync(deep)).toBe(true);
  });

  // Permissions do not bind the superuser.
  it.skipIf(process.getuid?.() === 0)(
    'that cannot be changed keeps a file it cannot delete',
    () => {
      directory.writeProgress({ phase: 'checking' });
      chmodSync(path, 0o555);
      try {
        expect(() => directory.clearProgress()).not.toThrow();
      } finally {
        chmodSync(path, 0o755);
      }
      expect(filesIn(path)).toEqual([PROGRESS]);
    },
  );

  it('that is gone holds no index', () => {
    rmSync(path, { recursive: true });
    expect(directory.readPointer()).toBeUndefined();
    expect(directory.pointerStamp()).toBeUndefined();
    mkdirSync(path);
  });
});
