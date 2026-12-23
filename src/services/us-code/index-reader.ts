/**
 * @fileoverview The one place where an open index file is read: its SQL runs here, the JSON in its
 * columns is parsed here, and a file that fails is noticed here.
 * @module services/us-code/index-reader
 */

import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';
import { faultOf, type IndexFault, IndexFormatError } from './index-fault.js';

/** Is told of the first read that fails because of the file. Returns the error for the caller. */
export type OnFault = (fault: IndexFault, error: unknown) => Error;

/**
 * Runs statements on an index. Each is prepared once and kept until the reader closes, so SQL that
 * differs from call to call should do so in few ways.
 */
export class IndexReader {
  readonly #db: DatabaseSync;
  #onFault: OnFault | undefined;
  /** The answer to every read once the file has failed. */
  #refusal: Error | undefined;
  readonly #statements = new Map<string, StatementSync>();

  /** @param db belongs to the reader from here on, and closes with it. */
  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  /** Closing twice does no harm. */
  close(): void {
    this.#statements.clear();
    if (this.#db.isOpen) this.#db.close();
  }

  /**
   * Ends the reader at the first fault of its file: it closes, and this read and every later one
   * throw what `onFault` returns. Without this call the error of the read itself is thrown.
   */
  watch(onFault: OnFault): void {
    this.#onFault = onFault;
  }

  /** Ends the reader because rows contradict each other, which SQLite cannot see. */
  fail(finding: string): never {
    throw this.#met(new IndexFormatError(finding));
  }

  /** The error to throw in place of one that a read has met. */
  #met(error: unknown): unknown {
    const onFault = this.#onFault;
    const fault = faultOf(error);
    if (!onFault || !fault) return error;
    this.#refusal = onFault(fault, error);
    this.close();
    return this.#refusal;
  }

  /**
   * No table holds bytes, so a value that comes as bytes is a text whose type was altered. No text
   * holds a zero byte, so one that does comes from a page that was never written or was cleared.
   */
  #checkValues(row: object | undefined): void {
    for (const value of Object.values(row ?? {})) {
      if (value instanceof Uint8Array || (typeof value === 'string' && value.includes('\0')))
        throw new IndexFormatError('A text in the index is no text.');
    }
  }

  #guard<Result>(read: () => Result): Result {
    if (this.#refusal) throw this.#refusal;
    try {
      return read();
    } catch (error) {
      throw this.#met(error);
    }
  }

  #statement(sql: string): StatementSync {
    let statement = this.#statements.get(sql);
    if (!statement) {
      statement = this.#db.prepare(sql);
      this.#statements.set(sql, statement);
    }
    return statement;
  }

  /** Rows of a query on tables this package wrote, so their shape is known. */
  all<Row>(sql: string, ...values: readonly SQLInputValue[]): Row[] {
    return this.#guard(() => {
      const rows = this.#statement(sql).all(...values);
      for (const row of rows) this.#checkValues(row);
      return rows as unknown as Row[];
    });
  }

  /** The first row. */
  get<Row>(sql: string, ...values: readonly SQLInputValue[]): Row | undefined {
    return this.#guard(() => {
      const row = this.#statement(sql).get(...values);
      this.#checkValues(row);
      return row as unknown as Row | undefined;
    });
  }

  /** The column `total` of the first row. */
  count(sql: string, ...values: readonly SQLInputValue[]): number {
    return this.get<{ total: number }>(sql, ...values)?.total ?? 0;
  }

  /** Runs a statement that gives no rows. Only tables in `temp` can be written. */
  run(sql: string, ...values: readonly SQLInputValue[]): void {
    this.#guard(() => this.#statement(sql).run(...values));
  }

  /** Runs statements that are needed once, such as those that make tables in `temp`. */
  exec(sql: string): void {
    this.#guard(() => this.#db.exec(sql));
  }

  /** Reads a JSON column that this package wrote. Empty when the column is. */
  parseList<Item>(column: string | null | undefined): readonly Item[] {
    if (!column) return [];
    return this.#guard(() => {
      try {
        return JSON.parse(column) as Item[];
      } catch (cause) {
        throw new IndexFormatError('A list in the index cannot be parsed.', { cause });
      }
    });
  }
}
