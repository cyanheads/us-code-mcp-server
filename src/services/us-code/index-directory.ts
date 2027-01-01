/**
 * @fileoverview The files of the index directory: the finished index, the pointer that names it,
 * and what an update leaves on the way. Processes share the directory, so each file is replaced by
 * a rename and only the holder of the build lock writes. Every name carries the schema version,
 * which keeps servers of two versions out of each other's files.
 * @module services/us-code/index-directory
 */

import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from '@cyanheads/mcp-ts-core';
import { logger, requestContextService, withExtra } from '@cyanheads/mcp-ts-core/utils';
import { primaryCode } from './index-fault.js';
import { IndexProblem } from './index-problem.js';
import { type OlrcTables, TablesSchema } from './olrc-tables.js';
import { SCHEMA_VERSION } from './schema.js';
import { UsCodeIndex } from './us-code-index.js';

const POINTER = `current-s${SCHEMA_VERSION}.json`;
const TABLES = `tables-s${SCHEMA_VERSION}.json`;
const LOCK = `build-s${SCHEMA_VERSION}.lock`;
const PROGRESS = `progress-s${SCHEMA_VERSION}.json`;
const REJECTION = `rejected-s${SCHEMA_VERSION}.json`;
const INDEX_PREFIX = `uscode-s${SCHEMA_VERSION}-`;
const BUILD_PREFIX = `.build-s${SCHEMA_VERSION}-`;
const DOWNLOAD_PREFIX = 'download-';
const INDEX_FILE = /^uscode-[\w.-]+\.db$/;

const NEEDED_BYTES = 1_000_000_000;
const OLD_SCHEMA_LIMIT_MS = 7 * 24 * 60 * 60_000;
const SQLITE_BUSY = 5;

const IndexPointerSchema = z.object({
  file: z.string().regex(INDEX_FILE),
  releasePoint: z.string(),
  currentThrough: z.string(),
  builtAt: z.iso.datetime(),
  /** Last time OLRC was seen to offer nothing newer. */
  checkedAt: z.iso.datetime(),
  /** `Last-Modified` of the download page at that time. */
  pageLastModified: z.string().optional(),
  sections: z.number().int(),
  linkedRefs: z.number().int(),
  /** The last check that failed since then, in a sentence that is safe to show. */
  lastProblem: z.string().optional(),
  /** When the file was found damaged. It is no index from then on, and is deleted. */
  damagedAt: z.iso.datetime().optional(),
  /**
   * Which repair in a row this build is. The row goes on when a file is found damaged within a day
   * of its build.
   */
  repairs: z.number().int().optional(),
});

/** The published index: which file it is, and what is known about it. */
export type IndexPointer = Readonly<z.infer<typeof IndexPointerSchema>>;

/** The pointer of a file that was found damaged. */
export type DamagedPointer = IndexPointer & { readonly damagedAt: string };

/** Whether two pointers mean the same file. One that was lost and built again keeps its name. */
export function isSameBuild(a: IndexPointer, b: IndexPointer): boolean {
  return a.file === b.file && a.builtAt === b.builtAt;
}

/** Whether a candidate pointer satisfies the schema written to disk. */
export function isValidPointer(value: unknown): value is IndexPointer {
  return IndexPointerSchema.safeParse(value).success;
}

const IndexProgressSchema = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('checking') }),
  z.object({
    phase: z.literal('downloading'),
    done: z.number(),
    total: z.number(),
    unit: z.literal('bytes'),
    /** Absent until enough has arrived for an estimate. */
    secondsLeft: z.number().optional(),
  }),
  z.object({
    phase: z.literal('indexing'),
    done: z.number(),
    total: z.number(),
    unit: z.literal('files'),
  }),
]);

/** How far an update is. */
export type IndexProgress = Readonly<z.infer<typeof IndexProgressSchema>>;

const RejectionSchema = z.object({
  releasePoint: z.string(),
  /** Times in a row that its build failed the checks. */
  failures: z.number().int(),
  /** The last time. */
  at: z.iso.datetime(),
});

/** A release point whose build failed its checks. */
type Rejection = Readonly<z.infer<typeof RejectionSchema>>;

/** A release point as part of a file name. */
const fileSafe = (releasePoint: string): string => releasePoint.replace(/[^\w.-]/g, '_');

/** The right to update the index. The system takes it back when the process dies. */
export class BuildLock implements Disposable {
  readonly #db: DatabaseSync;

  private constructor(db: DatabaseSync) {
    this.#db = db;
  }

  /**
   * Takes the lock, or returns nothing while another holder has it. The lock is SQLite's write lock
   * on an empty database. Nothing else may open the file: closing any descriptor of it would
   * release the lock on POSIX systems.
   *
   * @throws {Error} from SQLite when the file cannot be opened or created.
   */
  static tryTake(path: string): BuildLock | undefined {
    const db = new DatabaseSync(path);
    try {
      db.exec('PRAGMA busy_timeout = 0; BEGIN IMMEDIATE');
      return new BuildLock(db);
    } catch (error) {
      db.close();
      if (primaryCode(error) === SQLITE_BUSY) return undefined;
      throw error;
    }
  }

  [Symbol.dispose](): void {
    this.#db.close();
  }
}

export class IndexDirectory {
  readonly #context = requestContextService.createRequestContext({ operation: 'IndexDirectory' });
  readonly #path: string;

  constructor(path: string) {
    this.#path = path;
  }

  /** @throws {Error} from the filesystem when it cannot be made. */
  create(): void {
    mkdirSync(this.#path, { recursive: true });
  }

  tryLock(): BuildLock | undefined {
    return BuildLock.tryTake(join(this.#path, LOCK));
  }

  /* ------------------------------------ JSON files ------------------------------------ */

  /** A value that is absent, damaged, or of another shape counts as absent. */
  #read<Schema extends z.ZodType>(name: string, schema: Schema): z.output<Schema> | undefined {
    try {
      return schema.parse(JSON.parse(readFileSync(join(this.#path, name), 'utf8')));
    } catch {
      return undefined;
    }
  }

  /**
   * Writes a file next to the one it will replace, and returns the step that puts it in place.
   * Durable writes flush the file descriptor before renaming and best-effort sync the directory.
   */
  #prepare(name: string, value: unknown, durable = false): () => void {
    const temporary = join(this.#path, `${name}.${process.pid}`);
    const data = JSON.stringify(value);
    if (durable) {
      const fd = openSync(temporary, 'w');
      try {
        writeFileSync(fd, data);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    } else {
      writeFileSync(temporary, data);
    }
    return () => {
      renameSync(temporary, join(this.#path, name));
      if (durable) this.#syncDirectory();
    };
  }

  /** Flushes directory metadata on POSIX; ignored where directory fsync is unsupported. */
  #syncDirectory(): void {
    let fd: number | undefined;
    try {
      fd = openSync(this.#path, 'r');
      fsyncSync(fd);
    } catch {
      // Directory fsync fails with EINVAL/EPERM/EBADF/EISDIR on some filesystems and Windows.
    } finally {
      if (fd !== undefined) {
        try {
          closeSync(fd);
        } catch {
          // Descriptor could not be closed after failing.
        }
      }
    }
  }

  readPointer(): IndexPointer | undefined {
    return this.#read(POINTER, IndexPointerSchema);
  }

  /** An earlier publication may still be on disk while the tables are downloaded. */
  readTables(pointer: IndexPointer): OlrcTables | undefined {
    const tables = this.#read(TABLES, TablesSchema);
    return tables?.releasePoint === pointer.releasePoint && tables.checkedAt === pointer.checkedAt
      ? tables
      : undefined;
  }

  writeTables(tables: OlrcTables): void {
    this.#prepare(TABLES, tables)();
  }

  /**
   * Changes whenever the pointer is replaced. Cheaper than reading it, and absent when that fails.
   */
  pointerStamp(): string | undefined {
    try {
      const { ino, mtimeMs } = statSync(join(this.#path, POINTER));
      const tables = statSync(join(this.#path, TABLES), { throwIfNoEntry: false });
      return `${ino} ${mtimeMs} ${tables?.ino} ${tables?.mtimeMs}`;
    } catch {
      return undefined;
    }
  }

  writePointer(pointer: IndexPointer): void {
    this.#prepare(POINTER, pointer, true)();
  }

  /**
   * Has every process stop using a file, which `removeLeftovers()` then deletes. The pointer stays
   * for what a repair needs to know of the file. Only for the holder of the lock.
   */
  markDamaged(pointer: IndexPointer): DamagedPointer {
    const { damagedAt = new Date().toISOString() } = pointer;
    const damaged = { ...pointer, damagedAt };
    if (!pointer.damagedAt) this.writePointer(damaged);
    return damaged;
  }

  readProgress(): IndexProgress | undefined {
    return this.#read(PROGRESS, IndexProgressSchema);
  }

  writeProgress(progress: IndexProgress): void {
    this.#prepare(PROGRESS, progress)();
  }

  clearProgress(): void {
    this.#remove(PROGRESS);
  }

  readRejection(): Rejection | undefined {
    return this.#read(REJECTION, RejectionSchema);
  }

  /** Counts one more failed build of a release point. */
  recordRejection(releasePoint: string): void {
    const before = this.readRejection();
    const failures = before?.releasePoint === releasePoint ? before.failures + 1 : 1;
    const at = new Date().toISOString();
    this.#prepare(REJECTION, { releasePoint, failures, at } satisfies Rejection, true)();
  }

  clearRejection(): void {
    this.#remove(REJECTION);
  }

  /* ------------------------------------ Paths ------------------------------------ */

  indexPath({ file }: Pick<IndexPointer, 'file'>): string {
    return join(this.#path, file);
  }

  hasIndex(pointer: IndexPointer): boolean {
    return existsSync(this.indexPath(pointer));
  }

  /** Index files of this schema version in the directory. Empty when it cannot be read. */
  indexFiles(): string[] {
    try {
      return readdirSync(this.#path)
        .filter((name) => name.startsWith(INDEX_PREFIX) && INDEX_FILE.test(name))
        .sort();
    } catch {
      return [];
    }
  }

  /** Where this process builds. */
  get buildPath(): string {
    return join(this.#path, `${BUILD_PREFIX}${process.pid}.db`);
  }

  downloadPaths(releasePoint: string): { path: string; statePath: string } {
    const path = join(this.#path, `${DOWNLOAD_PREFIX}${fileSafe(releasePoint)}.zip`);
    return { path: `${path}.part`, statePath: `${path}.json` };
  }

  /* ------------------------------------ Changes ------------------------------------ */

  /** @throws {IndexProblem} `disk_full` when a build would not fit. */
  requireFreeSpace(): void {
    const { bavail, bsize } = statfsSync(this.#path);
    if (bavail * bsize < NEEDED_BYTES) throw new IndexProblem('disk_full');
  }

  /**
   * Makes the finished build the index that every process serves.
   *
   * @returns The file it replaces, which others may still be reading.
   */
  publish(index: Omit<IndexPointer, 'file'>): string | undefined {
    const replaced = this.readPointer()?.file;
    const file = `${INDEX_PREFIX}${fileSafe(index.releasePoint)}.db`;
    // Whatever needs disk space comes before the first rename.
    const replacePointer = this.#prepare(POINTER, { file, ...index } satisfies IndexPointer, true);
    renameSync(this.buildPath, join(this.#path, file));
    replacePointer();
    return replaced === file ? undefined : replaced;
  }

  /** Deletes a file that is left where it is when that fails, as an open one does on Windows. */
  #remove(name: string): void {
    try {
      rmSync(join(this.#path, name), { force: true });
    } catch (error) {
      logger.warning(
        'Could not delete a file of the US Code index.',
        withExtra(this.#context, { error, file: name }),
      );
    }
  }

  /** @throws {Error} from the filesystem when the directory cannot be listed. */
  #removeWhere(isLeftover: (name: string) => boolean): void {
    for (const name of readdirSync(this.#path)) if (isLeftover(name)) this.#remove(name);
  }

  /** Deletes the unfinished build of this process. */
  removeBuild(): void {
    this.#removeWhere((name) => name.startsWith(`${BUILD_PREFIX}${process.pid}.db`));
  }

  /** Whether a candidate index file opens cleanly and yields a valid recovered pointer. */
  #canOpenIndex(name: string): boolean {
    let index: UsCodeIndex | undefined;
    try {
      index = UsCodeIndex.open(join(this.#path, name));
      const { linkedRefs, sections } = index.counts();
      return isValidPointer({
        file: name,
        releasePoint: index.release.releasePoint,
        currentThrough: index.release.currentThrough,
        builtAt: index.builtAt,
        checkedAt: index.builtAt,
        sections,
        linkedRefs,
      });
    } catch {
      return false;
    } finally {
      index?.close();
    }
  }

  /**
   * Deletes what stopped processes left, and a damaged index. Only for the holder of the lock, and
   * only when the pointer was not replaced within the last minute, unless its file is damaged: a
   * process may still be reading the file it named before. When no pointer can be read, sound
   * index files of the current schema stay intact so recovery can adopt them.
   */
  removeLeftovers(): void {
    const pointer = this.readPointer();
    const inUse = pointer?.damagedAt === undefined ? pointer?.file : undefined;
    this.#removeWhere(
      (name) =>
        name.startsWith(BUILD_PREFIX) ||
        name.startsWith(`${POINTER}.`) ||
        name.startsWith(`${TABLES}.`) ||
        name.startsWith(`${PROGRESS}.`) ||
        name.startsWith(`${REJECTION}.`) ||
        (name.startsWith(INDEX_PREFIX) &&
          name !== inUse &&
          (pointer !== undefined || !INDEX_FILE.test(name) || !this.#canOpenIndex(name))),
    );
    this.#removeOldSchemas();
  }

  /** Deletes partial and finished downloads, except those of one release point. */
  removeDownloads(except?: string): void {
    const kept = except === undefined ? undefined : `${DOWNLOAD_PREFIX}${fileSafe(except)}.zip.`;
    this.#removeWhere(
      (name) => name.startsWith(DOWNLOAD_PREFIX) && !(kept && name.startsWith(kept)),
    );
  }

  /** Deletes an index file that a newer one has replaced. */
  removeReplaced(file: string): void {
    if (this.readPointer()?.file !== file) this.#remove(file);
    this.#removeOldSchemas();
  }

  /** Deletes the index of each earlier schema version that no server has checked for a week. */
  #removeOldSchemas(): void {
    for (const pointer of readdirSync(this.#path)) {
      const version = /^current-s(\d+)\.json$/.exec(pointer)?.[1];
      if (!version || Number(version) >= SCHEMA_VERSION) continue;
      const checkedAt = this.#read(pointer, z.object({ checkedAt: z.iso.datetime() }))?.checkedAt;
      if (checkedAt && Date.now() - Date.parse(checkedAt) < OLD_SCHEMA_LIMIT_MS) continue;
      const names = [
        `uscode-s${version}-`,
        `.build-s${version}-`,
        `progress-s${version}.`,
        `rejected-s${version}.`,
      ];
      this.#removeWhere((name) => names.some((prefix) => name.startsWith(prefix)));
      this.#remove(`build-s${version}.lock`);
      this.#remove(`tables-s${version}.json`);
      this.#remove(pointer);
    }
  }
}
