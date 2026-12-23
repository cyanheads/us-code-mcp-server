/**
 * @fileoverview Tells what an error in reading an index file says about the file.
 * @module services/us-code/index-fault
 */

/** The file is not an index this version can read, or what it holds contradicts itself. */
export class IndexFormatError extends Error {
  override readonly name = 'IndexFormatError';
}

/** SQLite's extended result code. */
function resultCode(error: unknown): number | undefined {
  const { errcode } = (error ?? {}) as { errcode?: unknown };
  return typeof errcode === 'number' ? errcode : undefined;
}

/** SQLite's primary result code, which the extended one keeps in its low byte. */
export function primaryCode(error: unknown): number | undefined {
  const code = resultCode(error);
  return code === undefined ? undefined : code & 0xff;
}

export type IndexFault =
  /** The content of the file is wrong. */
  | 'damaged'
  /** The disk did not give the content. Once, that may pass. */
  | 'unreadable'
  /** The connection has lost the file, which was deleted or replaced. The content may be sound. */
  | 'disconnected';

const SQLITE_IOERR = 10;
/** SQLITE_CORRUPT, SQLITE_NOTADB */
const DAMAGE = new Set([11, 26]);
/** SQLITE_IOERR_READ, _SHORT_READ, _DATA, _CORRUPTFS, _IN_PAGE */
const FAILED_READS = new Set([266, 522, 8202, 8458, 8714]);
/**
 * SQLITE_IOERR_WRITE, _FSYNC, _TRUNCATE, _DELETE, _NOMEM, _GETTEMPPATH. An index is open for reading
 * only, so these are about the temporary file of a large sort.
 */
const TEMPORARY_FILE_ERRORS = new Set([778, 1034, 1546, 2570, 3082, 6410]);

/** What a failed read says about the file. Nothing when the cause lies elsewhere. */
export function faultOf(error: unknown): IndexFault | undefined {
  if (error instanceof IndexFormatError) return 'damaged';
  const [code = 0, primary = 0] = [resultCode(error), primaryCode(error)];
  if (DAMAGE.has(primary)) return 'damaged';
  if (primary !== SQLITE_IOERR || TEMPORARY_FILE_ERRORS.has(code)) return undefined;
  return FAILED_READS.has(code) ? 'unreadable' : 'disconnected';
}
