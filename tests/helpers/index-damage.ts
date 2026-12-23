/**
 * @fileoverview Damages real index files the way a failing disk or a stray write does.
 * @module tests/helpers/index-damage
 */

import { closeSync, copyFileSync, openSync, statSync, writeSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';

function overwrite(path: string, from: number, length: number): void {
  const file = openSync(path, 'r+');
  // An odd number, so that no page looks like one of a kind that SQLite knows.
  writeSync(file, Buffer.alloc(length, 0xab), 0, length, from);
  closeSync(file);
}

/**
 * Overwrites the first page of a table or an index. A connection that has read the page before keeps
 * its own copy of it.
 */
export function damageTable(path: string, name: string): void {
  const db = new DatabaseSync(path, { readOnly: true });
  const pageSize = Number(db.prepare('PRAGMA page_size').get()?.page_size);
  const root = db.prepare('SELECT rootpage FROM sqlite_schema WHERE name = ?').get(name)?.rootpage;
  db.close();
  overwrite(path, (Number(root) - 1) * pageSize, pageSize);
}

/** Overwrites everything but the first pages, as a write into the middle of a large file does. */
export function damageRest(path: string): void {
  const from = 64 * 1024;
  overwrite(path, from, statSync(path).size - from);
}

/** Overwrites the first 4 KB, which say what kind of file it is. */
export function damageHeader(path: string): void {
  overwrite(path, 0, 4096);
}

/** Copies an index and changes the copy with SQL, for rows that only a damaged file holds. */
export function changedCopy(from: string, to: string, sql: string): string {
  copyFileSync(from, to);
  const db = new DatabaseSync(to);
  db.exec(sql);
  db.close();
  return to;
}

/**
 * Has the next reads of SQLite end with a result code. Only for codes that no file can be made to
 * give, such as those of a disk that fails.
 */
export function failReads(errcode: number, times = 1): void {
  const failure = Object.assign(new Error('disk I/O error'), { code: 'ERR_SQLITE_ERROR', errcode });
  const { StatementSync } = process.getBuiltinModule('node:sqlite');
  const get = vi.spyOn(StatementSync.prototype, 'get');
  onTestFinished(() => get.mockRestore());
  for (let time = 0; time < times; time++) {
    get.mockImplementationOnce(() => {
      throw failure;
    });
  }
}
