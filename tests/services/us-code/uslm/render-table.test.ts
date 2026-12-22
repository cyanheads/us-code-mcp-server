/**
 * @fileoverview Tests for tables, printed as Markdown pipe tables with every cell in its column.
 * @module tests/services/us-code/uslm/render-table.test
 */

import { describe, expect, it } from 'vitest';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import { fixtureUnit, renderUnit, renderWritten } from '../../../helpers/uslm.js';

const table = (rows: string) => renderWritten(`<content><table>${rows}</table></content>`);

/** Cells of a printed row, as a reader of Markdown splits it. */
const cellsOf = (row: string) =>
  row
    .slice(2, -2)
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

describe('a published table', () => {
  it('has its title above it and its footnotes below it', () => {
    const { text } = renderUnit(fixtureUnit('usc07-table-footnotes.xml', '/us/usc/t7/s136w–8'));
    const lines = text.split('\n').map((line) => line.trim());
    const from = lines.findIndex((line) => line.startsWith('TABLE 16.'));
    expect(lines.slice(from)).toEqual([
      'TABLE 16. \u{2014} BIOPESTICIDES AND POLLUTION PREVENTION DIVISION (BPPD) \u{2014} OTHER ACTIONS',
      '| EPA / No. | New / CR / No. | Action | Decision / Review Time / (Months)(1) | Registration / Service Fee / ($) |',
      '| --- | --- | --- | --- | --- |',
      '| B614 | 155 | Pre-application; Conditional Ruling on rationales for addressing a data requirement in lieu of data; applicant-initiated; applies to one (1) rationale at a time. | 3 | 3,627 |',
      '| B682 | 156 | Protocol review; applicant initiated; excludes time for Human Studies Review Board review (Includes rebuttal of protocol review). | 3 | 3,487 |',
      '| B616 | 157 / (new) | Pre-application; Conditional Ruling on a non-food use determination. | 5 | 4,715 |',
      '| B617 | 158 / (new) | Pre-application; biochemical classification determination. | 5 | 4,715 |',
      '(1) A decision review time that would otherwise end on a Saturday, Sunday, or Federal holiday, will be extended to end on the next business day.',
    ]);
  });

  it('keeps its columns under a header with wide and tall cells', () => {
    const [note] = renderNotes(fixtureUnit('usc29-spanned-table.xml', '/us/usc/t29/s1306').notes);
    const lines = note?.text.split('\n').map((line) => line.trim()) ?? [];
    const from = lines.findIndex((line) => line.startsWith('For the plan year beginning:'));
    expect(lines.slice(from, from + 5)).toEqual([
      'For the plan year beginning: | The applicable percentage is:',
      '| on or after | but before |  |',
      '| --- | --- | --- |',
      '| July 1, 1994 | July 1, 1995 | 20 percent |',
      '| July 1, 1995 | July 1, 1996 | 60 percent.\u{201d} |',
    ]);
  });

  it('starts on a line of its own after the words that introduce it', () => {
    const [note] = renderNotes(fixtureUnit('usc37-fraction.xml', '/us/usc/t37/s1004').notes);
    expect(note?.text).toBe(`Historical and Revision Notes
| Revised section | Source (U.S. Code) | Source (Statutes at Large) |
| --- | --- | --- |
| 1004 | 37:310. | Oct. 12, 1949, ch. 681, \u{a7} 510, 63 Stat. 828. |`);
  });
});

describe('cells', () => {
  it('of several columns leave empty cells beside them', () => {
    expect(
      table(
        '<tbody><tr><td>a</td><td colspan="2">b</td><td>c</td></tr><tr><td>1</td><td>2</td><td>3</td><td>4</td></tr></tbody>',
      ),
    ).toBe(`|  |  |  |  |
| --- | --- | --- | --- |
| a | b |  | c |
| 1 | 2 | 3 | 4 |`);
  });

  it('of several rows leave empty cells below them, in their own column', () => {
    expect(
      table(
        '<thead><tr><th>A</th><th>B</th><th>C</th></tr></thead><tbody><tr><td rowspan="3">a</td><td>b</td><td rowspan="2">c</td></tr><tr><td>d</td></tr><tr><td>e</td><td>f</td></tr><tr><td>g</td><td>h</td><td>i</td></tr></tbody>',
      ),
    ).toBe(`| A | B | C |
| --- | --- | --- |
| a | b | c |
|  | d |  |
|  | e | f |
| g | h | i |`);
  });

  it('of several rows and columns leave the whole block empty', () => {
    expect(
      table(
        '<thead><tr><th>A</th><th>B</th><th>C</th></tr></thead><tbody><tr><td rowspan="2" colspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></tbody>',
      ),
    ).toBe(`| A | B | C |
| --- | --- | --- |
| a |  | b |
|  |  | c |`);
  });

  it('are as many in each row as in the longest one', () => {
    const rows = table(
      '<thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td><td>2</td><td>3</td></tr><tr/></tbody>',
    ).split('\n');
    expect(rows.map((row) => cellsOf(row).length)).toEqual([3, 3, 3, 3]);
    expect(rows[3]?.replace(/[| ]/g, '')).toBe('');
  });

  it('escape a pipe and a backslash, so that neither ends a cell', () => {
    const [, , row = ''] = table(
      '<thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x | y</td><td>C:\\|</td></tr></tbody>',
    ).split('\n');
    expect(row).toBe(String.raw`| x \| y | C:\\\| |`);
  });

  it('print their line breaks as slashes', () => {
    expect(
      table('<tbody><tr><td><p>one</p><p>two</p></td><td>three<br/>four</td></tr></tbody>').split(
        '\n',
      )[2],
    ).toBe('| one / two | three / four |');
  });

  it('hold the words of a table inside them on one line', () => {
    expect(
      table(
        '<tbody><tr><td>before <table><tr><td>in</td><td>side</td></tr></table></td><td>next</td></tr></tbody>',
      ).split('\n'),
    ).toHaveLength(3);
  });

  it('keep footnote calls', () => {
    expect(
      table(
        '<tbody><tr><td>5<ref class="footnoteRef" idref="f1">1</ref><note type="footnote" id="f1"><num>1</num> So in original.</note></td></tr></tbody>',
      ).split('\n')[2],
    ).toBe('| 5[^1] |');
  });
});

describe('rows', () => {
  it('outside a header or body belong to the body', () => {
    expect(table('<tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr>')).toBe(`|  |  |
| --- | --- |
| 1 | 2 |
| 3 | 4 |`);
  });

  it('of the header but the last print above the table, one line each', () => {
    expect(
      table(
        '<thead><tr><th colspan="2">TABLE 1</th></tr><tr><th>Left<br/>side</th><th>Right</th></tr><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody>',
      ),
    ).toBe(`TABLE 1
Left / side | Right
| A | B |
| --- | --- |
| 1 | 2 |`);
  });

  it('of the footer print below the table, one line each', () => {
    expect(
      table(
        '<thead><tr><th>A</th><th>B</th></tr></thead><tfoot><tr><td colspan="2">1 First.</td></tr><tr><td>2</td><td>Second.</td></tr></tfoot><tbody><tr><td>1</td><td>2</td></tr></tbody>',
      ),
    ).toBe(`| A | B |
| --- | --- |
| 1 | 2 |
1 First.
2 | Second.`);
  });

  it('stand between the text before and after the table', () => {
    expect(
      renderWritten(
        '<subsection><num value="a">(a)</num><content><p>Before:<table><tbody><tr><td>1</td></tr></tbody></table>after</p></content></subsection>',
      ),
    ).toBe(`(a) Before:
|  |
| --- |
| 1 |
after`);
  });
});
