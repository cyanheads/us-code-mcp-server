/**
 * @fileoverview Builds plain text out of pieces, keeps its spacing and lines, and tells where the
 * pieces ended up.
 * @module services/us-code/uslm/text-writer
 */

import { collapseSpaces } from './uslm-node.js';

const INDENT = '  ';

/** Stands for a line break where only one line fits. */
const INLINE_BREAK = ' / ';

const COLUMN_BREAK = ' | ';

/** A place in the text that is known once something is written there. */
export interface Anchor {
  at: number;
}

/** `block` writes lines. `line` and `cell` write on one, and `cell` escapes for a pipe table. */
type Mode = 'block' | 'cell' | 'line';

/**
 * Line breaks and spaces are held back until something follows them, so the text never ends in
 * either, and its length after a piece is the end of that piece.
 */
export class TextWriter {
  /** Depth of the next line, two spaces a step. */
  indent = 0;

  readonly #anchors: Anchor[] = [];
  #lastCharacter = '';
  #mode: Mode = 'block';
  #pendingBreak = false;
  #pendingColumn = false;
  #pendingSpace = false;
  #runsIn = false;
  /** Whether the current cell or line is still empty. */
  #segmentEmpty = false;
  #text = '';

  get text(): string {
    return this.#text;
  }

  get length(): number {
    return this.#text.length;
  }

  /** Whether lines are being written, and not one line or cell. */
  get inBlock(): boolean {
    return this.#mode === 'block';
  }

  /** Offset at which the next line starts, indentation included. Read it right after `newLine`. */
  get nextLineStart(): number {
    return this.#text === '' ? 0 : this.#text.length + 1;
  }

  /** Whether the next piece would touch a digit. */
  get touchesDigit(): boolean {
    return !this.#pendingBreak && !this.#pendingSpace && /\d/.test(this.#lastCharacter);
  }

  /** Marks the place where the next visible character goes. */
  anchor(): Anchor {
    const anchor = { at: this.#text.length };
    this.#anchors.push(anchor);
    return anchor;
  }

  /** Adds source text with its white space collapsed. */
  write(source: string): void {
    const text = collapseSpaces(source);
    const visible = text.trim();
    if (text.startsWith(' ')) this.#pendingSpace = true;
    if (visible === '') return;
    this.mark(
      this.#mode === 'cell' ? visible.replaceAll('\\', '\\\\').replaceAll('|', '\\|') : visible,
    );
    this.#pendingSpace = text.endsWith(' ');
  }

  /** Adds a piece as it is. */
  mark(piece: string): void {
    const opensLine =
      this.#mode === 'block'
        ? this.#text === '' || this.#pendingBreak
        : this.#mode === 'line' && this.#segmentEmpty;
    if (opensLine) this.#text += (this.#text === '' ? '' : '\n') + INDENT.repeat(this.indent);
    else if (!this.#segmentEmpty) {
      if (this.#pendingColumn) this.#text += COLUMN_BREAK;
      else if (this.#pendingBreak) this.#text += INLINE_BREAK;
      else if (this.#pendingSpace) this.#text += ' ';
    }
    this.#pendingBreak = false;
    this.#pendingColumn = false;
    this.#pendingSpace = false;
    this.#runsIn = false;
    this.#segmentEmpty = false;
    for (const anchor of this.#anchors) anchor.at = this.#text.length;
    this.#anchors.length = 0;
    this.#text += piece;
    this.#lastCharacter = piece.at(-1) ?? '';
  }

  space(): void {
    this.#pendingSpace = true;
  }

  /** Lets the next block follow on the same line, as text does after a label. */
  runIn(): void {
    this.#pendingSpace = true;
    this.#runsIn = true;
  }

  /** Starts a new line for a block, unless the block runs in after a label. */
  breakLine(): void {
    if (!this.#runsIn) this.newLine();
  }

  /** Starts a new line. Does nothing at the start of one. */
  newLine(): void {
    this.#pendingBreak = true;
    this.#pendingSpace = false;
    this.#runsIn = false;
  }

  /** Separates two table cells that share a line outside the table. */
  columnBreak(): void {
    this.#pendingColumn = true;
  }

  /** Writes what `render` adds as one table cell. Call it between two `mark`s. */
  cell(render: () => void): void {
    this.#segment('cell', render);
    this.#pendingBreak = false;
  }

  /** Writes what `render` adds on a line of its own, whatever breaks it holds. */
  line(render: () => void): void {
    this.#segment('line', render);
    this.newLine();
  }

  #segment(mode: Mode, render: () => void): void {
    const outer = this.#mode;
    this.#mode = mode;
    this.#segmentEmpty = true;
    this.#pendingBreak = false;
    this.#pendingSpace = false;
    render();
    this.#mode = outer;
    this.#segmentEmpty = false;
    this.#pendingColumn = false;
    this.#pendingSpace = false;
  }
}
