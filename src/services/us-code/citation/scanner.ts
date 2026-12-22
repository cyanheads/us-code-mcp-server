/**
 * @fileoverview Left-to-right reader over a citation.
 * @module services/us-code/citation/scanner
 */

/**
 * Reads a string from left to right with sticky patterns. Each pattern is tried at the current
 * position only and either moves past what it matched or leaves the position alone, so reading a
 * citation takes time in proportion to its length.
 */
export class Scanner {
  position = 0;
  readonly text: string;

  constructor(text: string) {
    this.text = text;
  }

  get done(): boolean {
    return this.position >= this.text.length;
  }

  /** What is left to read. */
  get rest(): string {
    return this.text.slice(this.position);
  }

  /** Reads one match of a sticky pattern, or nothing. */
  take(pattern: RegExp): RegExpExecArray | undefined {
    pattern.lastIndex = this.position;
    const match = pattern.exec(this.text);
    if (!match) return;
    this.position = pattern.lastIndex;
    return match;
  }
}
