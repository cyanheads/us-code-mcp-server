/**
 * @fileoverview Writes zip archives in memory, sound ones and ones with a wrong header field.
 * @module tests/helpers/zip
 */

import { crc32, deflateRawSync } from 'node:zlib';

export const STORED = 0;
export const DEFLATED = 8;

/** A file to pack. A field of the entry's headers that is given replaces the right value. */
export interface PackedFile {
  readonly compressedBytes?: number;
  readonly content: string | Uint8Array;
  readonly crc32?: number;
  readonly flags?: number;
  /** Bytes of the extra field of the local header alone, which real archives also have. */
  readonly localExtra?: Uint8Array;
  readonly method?: number;
  readonly name: string;
  readonly offset?: number;
  readonly sizeBytes?: number;
}

/** Fields of the end record. One that is given replaces the right value. */
export interface EndRecord {
  readonly comment?: Uint8Array;
  readonly count?: number;
  readonly directoryBytes?: number;
  readonly directoryOffset?: number;
}

/** Fields shared by both headers of an entry, from the version needed to the uncompressed size. */
function commonFields(file: PackedFile, raw: Uint8Array, packed: Uint8Array): Buffer {
  const fields = Buffer.alloc(22);
  fields.writeUInt16LE(20, 0);
  fields.writeUInt16LE(file.flags ?? 0, 2);
  fields.writeUInt16LE(file.method ?? DEFLATED, 4);
  fields.writeUInt32LE(file.crc32 ?? crc32(raw), 10);
  fields.writeUInt32LE(file.compressedBytes ?? packed.length, 14);
  fields.writeUInt32LE(file.sizeBytes ?? raw.length, 18);
  return fields;
}

function uint16(...values: readonly number[]): Buffer {
  const bytes = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => {
    bytes.writeUInt16LE(value, index * 2);
  });
  return bytes;
}

function uint32(...values: readonly number[]): Buffer {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => {
    bytes.writeUInt32LE(value, index * 4);
  });
  return bytes;
}

/** Packs files in the order given. */
export function zip(files: readonly PackedFile[], end: EndRecord = {}): Buffer {
  const bodies: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const raw = typeof file.content === 'string' ? Buffer.from(file.content, 'utf8') : file.content;
    const packed = (file.method ?? DEFLATED) === DEFLATED ? deflateRawSync(raw) : raw;
    const name = Buffer.from(file.name, 'utf8');
    const extra = file.localExtra ?? new Uint8Array();
    const common = commonFields(file, raw, packed);
    const local = Buffer.concat([
      uint32(0x04034b50),
      common,
      uint16(name.length, extra.length),
      name,
      extra,
      packed,
    ]);
    bodies.push(local);
    directory.push(
      Buffer.concat([
        uint32(0x02014b50),
        uint16(20),
        common,
        uint16(name.length, 0, 0, 0, 0),
        uint32(0, file.offset ?? offset),
        name,
      ]),
    );
    offset += local.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const comment = end.comment ?? new Uint8Array();
  const count = end.count ?? files.length;
  return Buffer.concat([
    ...bodies,
    directoryBytes,
    uint32(0x06054b50),
    uint16(0, 0, count, count),
    uint32(end.directoryBytes ?? directoryBytes.length, end.directoryOffset ?? offset),
    uint16(comment.length),
    comment,
  ]);
}

/** A copy of an archive with the bits of one byte turned over. */
export function damage(archive: Uint8Array, at: number): Buffer {
  const copy = Buffer.from(archive);
  copy[at] = (copy[at] ?? 0) ^ 0xff;
  return copy;
}
