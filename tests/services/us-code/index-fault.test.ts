/**
 * @fileoverview Tests for what an error of a read says about the index file. A sound file that is
 * taken for a damaged one is deleted, so each code that only looks alike has its row.
 * @module tests/services/us-code/index-fault.test
 */

import { describe, expect, it } from 'vitest';
import { faultOf, IndexFormatError, primaryCode } from '@/services/us-code/index-fault.js';

const sqlite = (errcode: number) =>
  Object.assign(new Error('from SQLite'), { code: 'ERR_SQLITE_ERROR', errcode });

describe('faultOf', () => {
  it.each([
    ['SQLITE_CORRUPT', 11],
    ['SQLITE_CORRUPT_VTAB, of a search index', 267],
    ['SQLITE_CORRUPT_INDEX', 779],
    ['SQLITE_NOTADB', 26],
  ])('takes %s as damage', (_, code) => {
    expect(faultOf(sqlite(code))).toBe('damaged');
  });

  it('takes rows that contradict each other as damage', () => {
    expect(faultOf(new IndexFormatError('A list in the index cannot be parsed.'))).toBe('damaged');
  });

  it.each([
    ['SQLITE_IOERR_READ', 266],
    ['SQLITE_IOERR_SHORT_READ', 522],
    ['SQLITE_IOERR_DATA', 8202],
    ['SQLITE_IOERR_CORRUPTFS', 8458],
    ['SQLITE_IOERR_IN_PAGE', 8714],
  ])('takes %s as a read that the disk refused', (_, code) => {
    expect(faultOf(sqlite(code))).toBe('unreadable');
  });

  it.each([
    ['SQLITE_IOERR', 10],
    ['SQLITE_IOERR_VNODE, of a deleted file on macOS', 6922],
    ['SQLITE_IOERR_RDLOCK', 2314],
  ])('takes %s as a lost connection', (_, code) => {
    expect(faultOf(sqlite(code))).toBe('disconnected');
  });

  it.each([
    ['SQLITE_ERROR, as for a query that cannot be parsed', 1],
    ['SQLITE_BUSY', 5],
    ['SQLITE_BUSY_RECOVERY', 261],
    ['SQLITE_NOMEM', 7],
    ['SQLITE_FULL', 13],
    ['SQLITE_CANTOPEN', 14],
    ['SQLITE_CONSTRAINT', 19],
    ['SQLITE_IOERR_WRITE, of a temporary file', 778],
    ['SQLITE_IOERR_TRUNCATE, of a temporary file', 1546],
    ['SQLITE_IOERR_NOMEM', 3082],
    ['SQLITE_IOERR_GETTEMPPATH, where no temporary file can be made', 6410],
  ])('blames the file for nothing at %s', (_, code) => {
    expect(faultOf(sqlite(code))).toBeUndefined();
  });

  it.each([
    ['a cancelled call', new DOMException('The operation was aborted.', 'AbortError')],
    ['a defect of this server', new TypeError('undefined is not a function')],
    ['a closed connection', Object.assign(new Error('closed'), { code: 'ERR_INVALID_STATE' })],
    ['no error at all', undefined],
    ['a code that is no number', { errcode: '11' }],
  ])('blames the file for nothing at %s', (_, error) => {
    expect(faultOf(error)).toBeUndefined();
  });
});

describe('primaryCode', () => {
  it('takes the low byte, and nothing where there is no code', () => {
    expect(primaryCode(sqlite(6922))).toBe(10);
    expect(primaryCode(sqlite(5))).toBe(5);
    expect(primaryCode(new Error('no code'))).toBeUndefined();
  });
});
