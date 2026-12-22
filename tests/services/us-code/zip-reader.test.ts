/**
 * @fileoverview Tests for the zip reader. The archives are written byte by byte, since a reader
 * that checks its input is only tested by input that is wrong in one known place.
 * @module tests/services/us-code/zip-reader.test
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ZipError, ZipReader } from '@/services/us-code/zip-reader.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { DEFLATED, damage, type PackedFile, STORED, zip } from '../../helpers/zip.js';

/** Size of the pieces the reader takes from the disk and from the inflater. */
const PIECE_BYTES = 262_144;
const LOCAL_HEADER_BYTES = 30;

const directory = temporaryDirectory();
let written = 0;

function onDisk(archive: Uint8Array): string {
  const path = join(directory, `${++written}.zip`);
  writeFileSync(path, archive);
  return path;
}

/** Text of every entry, by name, in the order the reader lists them. */
async function readAll(archive: Uint8Array): Promise<[name: string, text: string][]> {
  await using reader = await ZipReader.open(onDisk(archive));
  const texts: [string, string][] = [];
  for (const entry of reader.entries) {
    let text = '';
    for await (const piece of reader.readText(entry)) text += piece;
    texts.push([entry.name, text]);
  }
  return texts;
}

const packed = (...files: PackedFile[]) => readAll(zip(files));

describe('a sound archive', () => {
  it('gives the text of deflated and stored entries, in the order of its directory', async () => {
    expect(
      await packed(
        { name: 'usc42.xml', content: '<a>§ 1983. Civil action</a>' },
        { name: 'usc01.xml', content: '<b>Words</b>', method: STORED },
        { name: 'empty.xml', content: '' },
      ),
    ).toEqual([
      ['usc42.xml', '<a>§ 1983. Civil action</a>'],
      ['usc01.xml', '<b>Words</b>'],
      ['empty.xml', ''],
    ]);
  });

  it.each([
    ['stored', STORED],
    ['deflated', DEFLATED],
  ])('keeps a character whose bytes fall in two pieces, %s', async (_, method) => {
    // The two bytes of the section sign are the last of one piece and the first of the next. The
    // four bytes of the second character are split after the third.
    const text = `${'a'.repeat(PIECE_BYTES - 1)}\u{a7}${'b'.repeat(PIECE_BYTES - 4)}\u{1d400}end`;
    const [entry] = await packed({ name: 'usc01.xml', content: text, method });
    expect(entry?.[1] === text).toBe(true);
  });

  it('skips an extra field that only the local header has', async () => {
    expect(
      await packed({ name: 'usc01.xml', content: 'text', localExtra: new Uint8Array(28).fill(7) }),
    ).toEqual([['usc01.xml', 'text']]);
  });

  it('finds the end record in front of a comment, and not a copy of its mark inside one', async () => {
    const comment = Buffer.concat([
      Buffer.from('made by '),
      Buffer.from([0x50, 0x4b, 0x05, 0x06]),
      Buffer.alloc(40, 0x20),
    ]);
    expect(await readAll(zip([{ name: 'usc01.xml', content: 'text' }], { comment }))).toEqual([
      ['usc01.xml', 'text'],
    ]);
  });

  it('can be left in the middle of an entry and read again', async () => {
    const long = 'x'.repeat(PIECE_BYTES * 3);
    await using reader = await ZipReader.open(
      onDisk(
        zip([
          { name: 'usc01.xml', content: long, method: STORED },
          { name: 'usc02.xml', content: 'second' },
        ]),
      ),
    );
    const [first, second] = reader.entries;
    if (!first || !second) throw new Error('The archive has two entries');
    for await (const piece of reader.readText(first)) {
      expect(piece.length).toBe(PIECE_BYTES);
      break;
    }
    const pieces: string[] = [];
    for await (const piece of reader.readText(second)) pieces.push(piece);
    expect(pieces.join('')).toBe('second');
  });
});

describe('a damaged entry', () => {
  const text = 'No person shall be a Senator. '.repeat(40);

  it('fails when its checksum is not the recorded one', async () => {
    await expect(packed({ name: 'usc02.xml', content: text, crc32: 0x12345678 })).rejects.toThrow(
      ZipError,
    );
  });

  it('fails when a stored byte changed', async () => {
    const archive = zip([{ name: 'usc02.xml', content: text, method: STORED }]);
    // One letter for another: still text, and as long as before.
    archive[LOCAL_HEADER_BYTES + 'usc02.xml'.length + 100] = 0x7a;
    await expect(readAll(archive)).rejects.toThrow(
      new ZipError('usc02.xml does not match the size and checksum the archive records.'),
    );
  });

  it.each([
    ['larger', text.length + 1],
    ['smaller', text.length - 1],
  ])('fails when the recorded size is %s than the text', async (_, sizeBytes) => {
    await expect(packed({ name: 'usc02.xml', content: text, sizeBytes })).rejects.toThrow(ZipError);
  });

  it('gives no more text than the recorded size', async () => {
    const content = 'No person shall be a Senator. '.repeat(100_000);
    await using reader = await ZipReader.open(
      onDisk(zip([{ name: 'usc02.xml', content, sizeBytes: 1000 }])),
    );
    const [entry] = reader.entries;
    if (!entry) throw new Error('The archive has one entry');
    await expect(reader.readText(entry).next()).rejects.toThrow(
      new ZipError('usc02.xml does not match the size and checksum the archive records.'),
    );
  });

  it('fails when its compressed bytes are not a deflate stream', async () => {
    const archive = zip([{ name: 'usc02.xml', content: text }]);
    await expect(readAll(damage(archive, LOCAL_HEADER_BYTES + 'usc02.xml'.length))).rejects.toThrow(
      ZipError,
    );
  });

  it('fails when its compressed bytes stop short', async () => {
    await expect(packed({ name: 'usc02.xml', content: text, compressedBytes: 20 })).rejects.toThrow(
      ZipError,
    );
  });

  it('fails when its bytes are not UTF-8', async () => {
    const latin1 = Buffer.from('<num>\u{a7} 1.</num>', 'latin1');
    await expect(packed({ name: 'usc02.xml', content: latin1 })).rejects.toThrow(TypeError);
  });

  it('fails when it ends inside a character', async () => {
    const cut = Buffer.from('\u{a7}', 'utf8').subarray(0, 1);
    await expect(packed({ name: 'usc02.xml', content: cut })).rejects.toThrow(TypeError);
  });

  it('fails when no local header stands where the directory says', async () => {
    await expect(packed({ name: 'usc02.xml', content: text, offset: 4 })).rejects.toThrow(ZipError);
  });

  it.each([1, 9, 12, 14, 93])(
    'is refused before its text when its method is %i',
    async (method) => {
      await using reader = await ZipReader.open(
        onDisk(zip([{ name: 'usc02.xml', content: text, method }])),
      );
      const [entry] = reader.entries;
      if (!entry) throw new Error('The archive has one entry');
      await expect(reader.readText(entry).next()).rejects.toThrow(
        new ZipError(`Unknown compression method ${method} (usc02.xml).`),
      );
    },
  );
});

describe('an archive the reader does not cover', () => {
  const files: PackedFile[] = [
    { name: 'usc01.xml', content: 'first '.repeat(500), method: STORED },
    { name: 'usc02.xml', content: 'second '.repeat(500), method: STORED },
  ];
  const open = (archive: Uint8Array) => ZipReader.open(onDisk(archive));

  it.each([
    ['empty', 0],
    ['cut inside its first entry', 100],
    ['cut before its directory', 6_000],
  ])('fails to open when it is %s', async (_, length) => {
    await expect(open(zip(files).subarray(0, length))).rejects.toThrow(ZipError);
  });

  it('fails to open when only its last byte is missing', async () => {
    await expect(open(zip(files).subarray(0, -1))).rejects.toThrow(ZipError);
  });

  it('fails to open when a piece in the middle is missing', async () => {
    const whole = zip(files);
    const cut = Buffer.concat([whole.subarray(0, 1_000), whole.subarray(3_000)]);
    await expect(open(cut)).rejects.toThrow(ZipError);
  });

  it('fails to open when it is not a zip archive', async () => {
    await expect(open(Buffer.from('<!DOCTYPE html><title>404</title>'.repeat(9)))).rejects.toThrow(
      new ZipError('Not a complete zip archive: it has no end record.'),
    );
  });

  it.each([
    ['number of entries', { count: 0xffff }],
    ['size of its directory', { directoryBytes: 0xffffffff }],
    ['place of its directory', { directoryOffset: 0xffffffff }],
  ])('is refused as ZIP64 when the %s is in another record', async (_, end) => {
    await expect(open(zip(files, end))).rejects.toThrow(
      new ZipError('ZIP64 archives are not supported.'),
    );
  });

  it.each([
    ['compressed size', { compressedBytes: 0xffffffff }],
    ['size', { sizeBytes: 0xffffffff }],
    ['place', { offset: 0xffffffff }],
  ])('is refused as ZIP64 when the %s of an entry is in another record', async (_, fields) => {
    const entry: PackedFile = { name: 'usc42.xml', content: 'text', ...fields };
    await expect(open(zip([...files, entry]))).rejects.toThrow(
      new ZipError('ZIP64 is not supported (usc42.xml).'),
    );
  });

  it('is refused when an entry is encrypted', async () => {
    await expect(open(zip([{ name: 'usc01.xml', content: 'text', flags: 1 }]))).rejects.toThrow(
      ZipError,
    );
  });

  it('is refused when its directory lists more entries than it holds', async () => {
    await expect(open(zip(files, { count: 3 }))).rejects.toThrow(
      new ZipError('The central directory of the archive is damaged.'),
    );
  });
});
