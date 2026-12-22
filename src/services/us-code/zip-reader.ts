/**
 * @fileoverview Reads entries of a zip archive from disk, one at a time and as a stream, so memory
 * does not grow with the archive or with an entry. Covers the one shape OLRC publishes: a single
 * file with stored or deflated entries. Anything else throws.
 * @module services/us-code/zip-reader
 */

import { type FileHandle, open } from 'node:fs/promises';
import { pipeline } from 'node:stream';
import { crc32, createInflateRaw } from 'node:zlib';

const END_SIGNATURE = 0x06054b50;
const END_LENGTH = 22;
const MAX_COMMENT_LENGTH = 0xffff;
const CENTRAL_SIGNATURE = 0x02014b50;
const CENTRAL_LENGTH = 46;
const LOCAL_SIGNATURE = 0x04034b50;
const LOCAL_LENGTH = 30;
/** A size or offset of this value means the real one is in a ZIP64 record. */
const ZIP64_MARK = 0xffffffff;
const ENCRYPTED_FLAG = 1;
const STORED = 0;
const DEFLATED = 8;
const CHUNK_BYTES = 1 << 18;

/** The archive is damaged, cut short, or of a kind this reader does not cover. */
export class ZipError extends Error {
  override readonly name = 'ZipError';
}

/** Whether zlib refused the compressed bytes: `Z_DATA_ERROR`, `Z_BUF_ERROR`. */
function isInflateError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && String(error.code).startsWith('Z_');
}

/** One file in an archive. */
export interface ZipEntry {
  readonly compressedBytes: number;
  readonly crc32: number;
  readonly method: number;
  readonly name: string;
  /** Where the entry's local header starts in the archive. */
  readonly offset: number;
  readonly sizeBytes: number;
}

async function readExactly(file: FileHandle, position: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let filled = 0;
  while (filled < length) {
    const { bytesRead } = await file.read(buffer, filled, length - filled, position + filled);
    if (bytesRead === 0) throw new ZipError('The archive ends before its contents do.');
    filled += bytesRead;
  }
  return buffer;
}

/** Position of the end record within the archive's last bytes, searched from the back. */
function findEndRecord(tail: Buffer): number {
  for (let at = tail.length - END_LENGTH; at >= 0; at--) {
    if (
      tail.readUInt32LE(at) === END_SIGNATURE &&
      at + END_LENGTH + tail.readUInt16LE(at + 20) === tail.length
    ) {
      return at;
    }
  }
  throw new ZipError('Not a complete zip archive: it has no end record.');
}

function readCentralDirectory(directory: Buffer, count: number): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (
      at + CENTRAL_LENGTH > directory.length ||
      directory.readUInt32LE(at) !== CENTRAL_SIGNATURE
    ) {
      throw new ZipError('The central directory of the archive is damaged.');
    }
    const nameEnd = at + CENTRAL_LENGTH + directory.readUInt16LE(at + 28);
    const entry: ZipEntry = {
      name: directory.toString('utf8', at + CENTRAL_LENGTH, nameEnd),
      method: directory.readUInt16LE(at + 10),
      crc32: directory.readUInt32LE(at + 16),
      compressedBytes: directory.readUInt32LE(at + 20),
      sizeBytes: directory.readUInt32LE(at + 24),
      offset: directory.readUInt32LE(at + 42),
    };
    if ([entry.compressedBytes, entry.sizeBytes, entry.offset].includes(ZIP64_MARK)) {
      throw new ZipError(`ZIP64 is not supported (${entry.name}).`);
    }
    if (directory.readUInt16LE(at + 8) & ENCRYPTED_FLAG) {
      throw new ZipError(`Encrypted entries are not supported (${entry.name}).`);
    }
    entries.push(entry);
    at = nameEnd + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
  }
  return entries;
}

/** An open archive. Dispose of it with `await using` or `close()`. */
export class ZipReader implements AsyncDisposable {
  /** In the order of the central directory. */
  readonly entries: readonly ZipEntry[];
  readonly #file: FileHandle;

  private constructor(file: FileHandle, entries: readonly ZipEntry[]) {
    this.#file = file;
    this.entries = entries;
  }

  /** @throws {ZipError} when the file is not a complete archive of the supported kind. */
  static async open(path: string): Promise<ZipReader> {
    const file = await open(path, 'r');
    try {
      const { size } = await file.stat();
      const tailLength = Math.min(size, END_LENGTH + MAX_COMMENT_LENGTH);
      const tail = await readExactly(file, size - tailLength, tailLength);
      const end = findEndRecord(tail);
      const count = tail.readUInt16LE(end + 10);
      const directoryBytes = tail.readUInt32LE(end + 12);
      const directoryOffset = tail.readUInt32LE(end + 16);
      if (count === 0xffff || directoryBytes === ZIP64_MARK || directoryOffset === ZIP64_MARK) {
        throw new ZipError('ZIP64 archives are not supported.');
      }
      const directory = await readExactly(file, directoryOffset, directoryBytes);
      return new ZipReader(file, readCentralDirectory(directory, count));
    } catch (error) {
      await file.close();
      throw error;
    }
  }

  /**
   * Text of an entry, piece by piece.
   *
   * @throws {ZipError} once the text is longer than recorded, after the last piece when it is shorter
   *   or the CRC-32 is not the recorded one, at the damage when the compressed bytes cannot be read,
   *   and at once for an unknown method.
   * @throws {TypeError} when the bytes are not UTF-8.
   */
  async *readText(entry: ZipEntry): AsyncGenerator<string, void, undefined> {
    if (entry.method !== STORED && entry.method !== DEFLATED) {
      throw new ZipError(`Unknown compression method ${entry.method} (${entry.name}).`);
    }
    const header = await readExactly(this.#file, entry.offset, LOCAL_LENGTH);
    if (header.readUInt32LE(0) !== LOCAL_SIGNATURE) {
      throw new ZipError(`The archive is damaged at ${entry.name}.`);
    }
    const start = entry.offset + LOCAL_LENGTH + header.readUInt16LE(26) + header.readUInt16LE(28);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const mismatch = () =>
      new ZipError(`${entry.name} does not match the size and checksum the archive records.`);
    let checksum = 0;
    let size = 0;
    try {
      for await (const chunk of this.#bytes(entry, start)) {
        checksum = crc32(chunk, checksum);
        size += chunk.length;
        if (size > entry.sizeBytes) throw mismatch();
        yield decoder.decode(chunk, { stream: true });
      }
    } catch (error) {
      if (!isInflateError(error)) throw error;
      throw new ZipError(`The compressed data of ${entry.name} is damaged.`, { cause: error });
    }
    const rest = decoder.decode();
    if (rest) yield rest;
    if (size !== entry.sizeBytes || checksum !== entry.crc32) throw mismatch();
  }

  #bytes(entry: ZipEntry, start: number): AsyncIterable<Buffer> {
    const stored = this.#read(start, entry.compressedBytes);
    if (entry.method === STORED) return stored;
    // The callback form leaves the error to the reader of `inflate`, which it destroys with it.
    return pipeline(stored, createInflateRaw({ chunkSize: CHUNK_BYTES }), () => {});
  }

  async *#read(start: number, length: number): AsyncGenerator<Buffer, void, undefined> {
    for (let done = 0; done < length; done += CHUNK_BYTES) {
      yield await readExactly(this.#file, start + done, Math.min(CHUNK_BYTES, length - done));
    }
  }

  async close(): Promise<void> {
    await this.#file.close();
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }
}
