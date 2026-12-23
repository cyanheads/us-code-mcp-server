/**
 * @fileoverview Tests for how a reader ends when its file fails, and what it goes on after. The files
 * are real ones that were damaged on disk.
 * @module tests/services/us-code/index-reader.test
 */

import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type IndexFault, IndexFormatError } from '@/services/us-code/index-fault.js';
import { IndexReader } from '@/services/us-code/index-reader.js';
import { changedCopy, damageHeader, damageTable, failReads } from '../../helpers/index-damage.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { buildFrom, packFixtures } from '../../helpers/uslm-index.js';

const directory = temporaryDirectory();
const refusal = new Error('What the listener returned.');
let sound: string;
let made = 0;
let path: string;
let reader: IndexReader;
let faults: { readonly error: unknown; readonly fault: IndexFault }[];

const firstKey = () =>
  reader.get<{ key: string }>('SELECT key FROM units ORDER BY id LIMIT 1')?.key;
const countTitles = () => reader.count('SELECT count(*) AS total FROM titles');

function open(watched = true): void {
  reader = new IndexReader(new DatabaseSync(path, { readOnly: true }));
  if (!watched) return;
  reader.watch((fault, error) => {
    faults.push({ error, fault });
    return refusal;
  });
}

beforeAll(async () => {
  const { index, path: built } = await buildFrom(
    directory,
    packFixtures(['usc01-title-notes.xml']),
  );
  index.close();
  sound = built;
});
beforeEach(() => {
  path = join(directory, `copy-${++made}.db`);
  copyFileSync(sound, path);
  faults = [];
});
afterEach(() => reader.close());

describe('a file that fails', () => {
  it('ends the reader: this read and every later one get what the listener returned', () => {
    open();
    expect(countTitles()).toBe(1);
    damageTable(path, 'units');
    expect(firstKey).toThrow(refusal);
    expect(faults).toMatchObject([{ error: { errcode: 11 }, fault: 'damaged' }]);
    // The page of the titles is sound, and was read before.
    expect(countTitles).toThrow(refusal);
    expect(() => reader.exec('SELECT 1')).toThrow(refusal);
    expect(() => reader.run('SELECT 1')).toThrow(refusal);
    expect(() => reader.parseList('[]')).toThrow(refusal);
    expect(faults).toHaveLength(1);
  });

  it('is noticed by its first bytes too', () => {
    damageHeader(path);
    open();
    expect(firstKey).toThrow(refusal);
    expect(faults).toMatchObject([{ error: { errcode: 26 }, fault: 'damaged' }]);
  });

  it('is noticed by a list that cannot be parsed, or that is no text', () => {
    open();
    expect(() => reader.parseList('[["a",')).toThrow(refusal);
    expect(faults[0]).toMatchObject({ fault: 'damaged', error: { name: 'IndexFormatError' } });
    reader.close();

    changedCopy(sound, path, 'UPDATE titles SET name = CAST(name AS BLOB)');
    open();
    expect(() => reader.all('SELECT name FROM titles')).toThrow(refusal);
    reader.close();
    open();
    expect(() => reader.get('SELECT name FROM titles')).toThrow(refusal);
  });

  it('is noticed by a text with zero bytes, which a page that was never written leaves', () => {
    changedCopy(sound, path, "UPDATE titles SET name = CAST(x'47656E6572616C0000' AS TEXT)");
    for (const read of [
      () => reader.all('SELECT number, name FROM titles'),
      () => reader.get('SELECT number, name FROM titles'),
    ]) {
      open();
      expect(read).toThrow(refusal);
      expect(faults.at(-1)).toMatchObject({
        error: { name: 'IndexFormatError' },
        fault: 'damaged',
      });
      reader.close();
    }
  });

  it('is told of by the caller when rows contradict each other', () => {
    open();
    expect(() => reader.fail('The index refers to unit 7, which it does not hold.')).toThrow(
      refusal,
    );
    expect(faults[0]?.error).toEqual(
      new IndexFormatError('The index refers to unit 7, which it does not hold.'),
    );
    expect(countTitles).toThrow(refusal);
  });

  it('gives the error of the read itself when nobody listens, and the reader goes on', () => {
    open(false);
    damageTable(path, 'units');
    expect(firstKey).toThrow(expect.objectContaining({ errcode: 11 }));
    expect(countTitles()).toBe(1);
    expect(() => reader.fail('Something.')).toThrow(IndexFormatError);
    expect(() => reader.parseList('[')).toThrow(IndexFormatError);
  });

  it('may be closed twice', () => {
    open();
    damageTable(path, 'units');
    expect(firstKey).toThrow(refusal);
    expect(() => {
      reader.close();
      reader.close();
    }).not.toThrow();
  });
});

describe('an error that is not about the file', () => {
  it('passes as it is, and the reader goes on', () => {
    open();
    const search = (match: string) =>
      reader.count('SELECT count(*) AS total FROM text_fts WHERE text_fts MATCH ?', match);
    expect(() => search('"marriage')).toThrow(expect.objectContaining({ errcode: 1 }));
    expect(() => search('AND')).toThrow(expect.objectContaining({ errcode: 1 }));
    expect(search('marriage')).toBe(1);
    expect(faults).toEqual([]);
  });

  it('passes while another program has the file locked', () => {
    open();
    const other = new DatabaseSync(path);
    other.exec('BEGIN EXCLUSIVE');
    try {
      expect(firstKey).toThrow(expect.objectContaining({ errcode: 5 }));
    } finally {
      other.close();
    }
    expect(firstKey()).toBe('/us/usc/t1');
    expect(faults).toEqual([]);
  });

  it('passes when it is about a temporary file', () => {
    open();
    failReads(6410);
    expect(firstKey).toThrow(expect.objectContaining({ errcode: 6410 }));
    expect(firstKey()).toBe('/us/usc/t1');
    expect(faults).toEqual([]);
  });
});
