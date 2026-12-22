/**
 * @fileoverview Why an attempt to check, download, or build ended without a new index. Every
 * failure becomes an `IndexProblem` before it is kept or shown, since a raw one can name a
 * filesystem path.
 * @module services/us-code/index-problem
 */

/** What a caller is told. The words fit after `The US Code index is not available: `. */
const CAUSES = {
  unreachable: 'could not reach uscode.house.gov',
  download_unfinished: 'the download from uscode.house.gov did not finish',
  link_missing: 'the download page no longer lists an all-titles XML file',
  checks_failed: 'the downloaded Code failed its checks',
  build_stopped: 'the build of the index stopped early (it needs about 400 MB of memory)',
  disk_full: 'not enough free disk space (1 GB is needed)',
  directory_unwritable:
    'the index directory cannot be written; set USCODE_INDEX_DIR to a writable directory',
} as const;

type IndexProblemCode = keyof typeof CAUSES;

/** A failure in words that are safe to show. The original is its `cause`, for the log. */
export class IndexProblem extends Error {
  override readonly name = 'IndexProblem';
  readonly code: IndexProblemCode;

  /** @param message A full sentence without a filesystem path. The code's own words when absent. */
  constructor(code: IndexProblemCode, message?: string, options?: ErrorOptions) {
    const cause = CAUSES[code];
    super(message ?? `${cause.charAt(0).toUpperCase()}${cause.slice(1)}.`, options);
    this.code = code;
  }

  /** The cause as the end of a sentence, without a period. */
  get explanation(): string {
    return CAUSES[this.code];
  }
}

const DISK_FULL = new Set(['ENOSPC', 'EDQUOT']);
/** `EACCES`, `EROFS`: how the filesystem reports a failure. Node's own codes hold an underscore. */
const SYSTEM_ERROR = /^E[A-Z0-9]+$/;
const SQLITE_FULL = 13;
/** SQLITE_PERM, SQLITE_READONLY, SQLITE_IOERR, SQLITE_CANTOPEN */
const SQLITE_FILE_ERRORS = new Set([3, 8, 10, 14]);

/**
 * The problem when an error comes from the disk or the directory. A network error looks the same.
 */
export function storageProblem(error: unknown): IndexProblem | undefined {
  if (!(error instanceof Error)) return undefined;
  const { code, errcode } = error as { code?: unknown; errcode?: unknown };
  // SQLite's extended codes keep the primary one in the low byte.
  const sqliteCode = typeof errcode === 'number' ? errcode & 0xff : undefined;
  if (sqliteCode === SQLITE_FULL || (typeof code === 'string' && DISK_FULL.has(code))) {
    return new IndexProblem('disk_full', undefined, { cause: error });
  }
  if (
    (sqliteCode !== undefined && SQLITE_FILE_ERRORS.has(sqliteCode)) ||
    (typeof code === 'string' && SYSTEM_ERROR.test(code))
  ) {
    return new IndexProblem('directory_unwritable', undefined, { cause: error });
  }
  return undefined;
}

/**
 * The problem behind any error of an attempt. Network errors and the early end of the build thread
 * are turned into problems where they are met, so one that is neither a problem nor from the disk
 * came from reading the downloaded files.
 */
export function toIndexProblem(error: unknown): IndexProblem {
  if (error instanceof IndexProblem) return error;
  return storageProblem(error) ?? new IndexProblem('checks_failed', undefined, { cause: error });
}
