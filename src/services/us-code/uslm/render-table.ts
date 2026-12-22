/**
 * @fileoverview Renders a table as a Markdown pipe table.
 * @module services/us-code/uslm/render-table
 */

import type { TextWriter } from './text-writer.js';
import type { UslmElement } from './uslm-node.js';

/** A cell, or nothing where a wider or taller cell reaches. */
type Slot = UslmElement | undefined;

/** Spans past this are a mistake in the source, and would only add empty columns. */
const MAX_SPAN = 200;

function span(cell: UslmElement, attribute: 'colspan' | 'rowspan'): number {
  const value = Number.parseInt(cell.attributes[attribute] ?? '1', 10);
  return Number.isNaN(value) ? 1 : Math.min(Math.max(value, 1), MAX_SPAN);
}

/** Lays the rows of one group out in columns. A tall cell does not reach past its group. */
function layOut(group: readonly UslmElement[]): Slot[][] {
  /** Rows each column is still covered for. */
  const covered: number[] = [];
  return group.map((row) => {
    const slots: Slot[] = [];
    const skipCovered = (): void => {
      while ((covered[slots.length] ?? 0) > 0) {
        covered[slots.length] = (covered[slots.length] ?? 0) - 1;
        slots.push(undefined);
      }
    };
    for (const cell of row.children) {
      if (typeof cell === 'string') continue;
      skipCovered();
      const rows = span(cell, 'rowspan');
      for (let column = 0; column < span(cell, 'colspan'); column++) {
        covered[slots.length] = rows - 1;
        slots.push(column === 0 ? cell : undefined);
      }
    }
    skipCovered();
    return slots;
  });
}

/** Rows of a table by group. Rows outside any group belong to the body. */
function collectRows(table: UslmElement): Record<'body' | 'foot' | 'head', UslmElement[]> {
  const rows = { body: [], foot: [], head: [] } as Record<'body' | 'foot' | 'head', UslmElement[]>;
  const visit = (element: UslmElement, group: 'body' | 'foot' | 'head'): void => {
    for (const child of element.children) {
      if (typeof child === 'string') continue;
      if (child.name === 'tr') rows[group].push(child);
      else if (child.name === 'thead') visit(child, 'head');
      else if (child.name === 'tfoot') visit(child, 'foot');
      else visit(child, group);
    }
  };
  visit(table, 'body');
  return rows;
}

/**
 * Writes a table: header rows but the last as lines, the pipe table, then the footer rows as lines.
 * The source puts the footer, which holds the table's footnotes, before the body.
 */
export function renderTable(
  table: UslmElement,
  writer: TextWriter,
  renderContent: (cell: UslmElement) => void,
): void {
  const { body, foot, head } = collectRows(table);
  const header = layOut(head);
  const rows = layOut(body);

  const writeLine = (slots: readonly Slot[]): void => {
    writer.line(() => {
      for (const cell of slots) {
        if (!cell) continue;
        writer.columnBreak();
        renderContent(cell);
      }
    });
  };
  for (const slots of header.slice(0, -1)) writeLine(slots);

  const width = Math.max(0, ...[...header.slice(-1), ...rows].map((slots) => slots.length));
  const writeRow = (slots: readonly Slot[]): void => {
    writer.newLine();
    writer.mark('| ');
    for (let column = 0; column < width; column++) {
      if (column > 0) writer.mark(' | ');
      const cell = slots[column];
      if (cell) writer.cell(() => renderContent(cell));
    }
    writer.mark(' |');
  };
  if (width > 0) {
    writeRow(header.at(-1) ?? []);
    writer.newLine();
    writer.mark(`|${' --- |'.repeat(width)}`);
    for (const slots of rows) writeRow(slots);
    writer.newLine();
  }

  for (const slots of layOut(foot)) writeLine(slots);
}
