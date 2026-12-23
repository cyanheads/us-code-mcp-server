/**
 * @fileoverview Renders the content of a provision, note, or source credit as plain text, and
 * records where its subdivisions, links, and dates stand in it.
 * @module services/us-code/uslm/render-text
 */

import type { OutlineEntry } from '../citation/subdivision.js';
import { renderTable } from './render-table.js';
import { type Anchor, TextWriter } from './text-writer.js';
import {
  findChild,
  HIERARCHY_KINDS,
  isFootnote,
  isFootnoteCall,
  plainText,
  type UslmElement,
  type UslmNode,
} from './uslm-node.js';

/** A stretch of the text that OLRC links. */
export interface TextLink {
  readonly end: number;
  /** Position in the outline of the innermost subdivision around it. */
  readonly entry?: number;
  readonly href: string;
  readonly start: number;
}

/** A stretch of the text that OLRC marks as a date. */
interface TextDate {
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly start: number;
}

/** An editorial footnote. `[^1]` in the text calls the one with marker `1`. */
export interface Footnote {
  readonly marker: string;
  readonly text: string;
}

export interface RenderedText {
  readonly dates: readonly TextDate[];
  readonly footnotes: readonly Footnote[];
  readonly links: readonly TextLink[];
  readonly outline: readonly OutlineEntry[];
  readonly text: string;
}

interface RenderOptions {
  /** Identifier of the unit. Subdivisions whose identifiers start with it enter the outline. */
  readonly base?: string;
  /**
   * Elements printed apart from the text, such as the unit's number and heading. Their footnotes
   * are listed first, without a call in the text.
   */
  readonly footnotesFrom?: readonly UslmElement[];
}

/**
 * Elements that open a line of their own, indented by depth. Notes quote whole acts, hence the
 * rest.
 */
const SUBDIVISIONS: ReadonlySet<string> = new Set([
  ...HIERARCHY_KINDS,
  'section',
  'subsection',
  'paragraph',
  'subparagraph',
  'clause',
  'subclause',
  'item',
  'subitem',
  'subsubitem',
  'proviso',
]);

const BLOCKS: ReadonlySet<string> = new Set([
  'chapeau',
  'content',
  'continuation',
  'heading',
  'name',
  'note',
  'p',
  'role',
  'signature',
  'subheading',
]);

const SKIPPED: ReadonlySet<string> = new Set(['col', 'colgroup', 'toc']);

const FRACTION_SLASH = '\u{2044}';

/** A label such as `“(a)` belongs to an act that the text quotes. */
const QUOTED_LABEL = /^["'\u{2018}\u{201c}]/u;

type OutlineDraft = [
  path: string,
  heading: string | null,
  start: number,
  childStart: number,
  end: number,
];

const TO_CODE = '/us/usc/';
/**
 * The last character of a link that ends inside a number, and what follows it: OLRC links
 * `5701\u{2013}570` of `5701\u{2013}5707`, `17` of `17o`, and `1395i` of `1395i-3`. Such a link names another
 * section, or less than the range that is printed, and the citation is read from its words instead.
 */
const NUMBER_GOES_ON = /^(?:[\s\S][\p{L}\p{N}]|[\p{L}\p{N}][\u{2013}-]\p{N})/u;

/** Markers of one text's footnotes: the printed number, with a letter when it was used before. */
class FootnoteMarkers {
  readonly #byId = new Map<string, string>();
  readonly #uses = new Map<string, number>();

  markerFor(id: string | undefined, label: string): string {
    const known = id === undefined ? undefined : this.#byId.get(id);
    if (known !== undefined) return known;
    const uses = this.#uses.get(label) ?? 0;
    this.#uses.set(label, uses + 1);
    const marker = uses === 0 ? label : `${label}${String.fromCharCode(0x61 + uses)}`;
    if (id !== undefined) this.#byId.set(id, marker);
    return marker;
  }
}

class TextRenderer {
  readonly dates: { readonly date: string; readonly start: Anchor }[] = [];
  readonly footnotes: Footnote[] = [];
  readonly links: {
    readonly end: number;
    readonly entry: number | undefined;
    readonly href: string;
    readonly start: Anchor;
  }[] = [];
  readonly outline: OutlineDraft[] = [];
  readonly writer = new TextWriter();
  readonly #base: string | undefined;
  #depth = 0;
  #entry: number | undefined;
  readonly #markers = new FootnoteMarkers();

  constructor(base: string | undefined) {
    this.#base = base === undefined ? undefined : `${base}/`;
  }

  children(nodes: readonly UslmNode[]): void {
    nodes.forEach((node, index) => {
      if (typeof node === 'string') this.writer.write(node);
      else this.#element(node, nodes[index + 1]);
    });
  }

  /** Lists the footnotes inside an element that is printed apart from the text. */
  collectFootnotes(element: UslmElement): void {
    for (const child of element.children) {
      if (typeof child === 'string') continue;
      if (isFootnote(child)) this.#footnote(child);
      else this.collectFootnotes(child);
    }
  }

  #element(element: UslmElement, next: UslmNode | undefined): void {
    const { attributes, children, name } = element;
    const { writer } = this;
    if (SKIPPED.has(name)) return;
    if (isFootnote(element)) {
      this.#footnote(element);
      return;
    }
    if (SUBDIVISIONS.has(name)) {
      this.#subdivision(element);
      return;
    }
    if (BLOCKS.has(name)) {
      writer.breakLine();
      this.children(children);
      writer.breakLine();
      return;
    }
    switch (name) {
      // OLRC links with `ref`, and in the tables of its notes with the `a` of XHTML.
      case 'a':
      case 'ref':
        this.#reference(element);
        break;
      case 'date': {
        const start = writer.anchor();
        this.children(children);
        if (attributes.date) this.dates.push({ date: attributes.date, start });
        break;
      }
      case 'br':
        writer.breakLine();
        break;
      case 'sup':
        this.#superscript(element, next);
        break;
      case 'img':
        writer.space();
        writer.mark(`[image: ${(attributes.src ?? '').trim().replace(/^file:\/+/, '')}]`);
        writer.space();
        break;
      case 'table':
        // A table inside a cell has no room for its own rows.
        if (writer.inBlock) {
          writer.newLine();
          renderTable(element, writer, (cell) => this.children(cell.children));
        } else this.children(children);
        break;
      default:
        this.children(children);
    }
  }

  #reference(element: UslmElement): void {
    if (isFootnoteCall(element)) {
      const marker = this.#markers.markerFor(element.attributes.idref, plainText(element));
      this.writer.mark(`[^${marker}]`);
      return;
    }
    const start = this.writer.anchor();
    this.children(element.children);
    const { href } = element.attributes;
    // An `a` can also lead to a footnote of its table: `#TAB_1_0`.
    if (href?.startsWith('/us/'))
      this.links.push({ href, start, end: this.writer.length, entry: this.#entry });
  }

  #footnote(note: UslmElement): void {
    const number = findChild(note, 'num');
    const marker = this.#markers.markerFor(note.attributes.id, number ? plainText(number) : '*');
    const renderer = new TextRenderer(undefined);
    renderer.children(note.children.filter((child) => child !== number));
    this.footnotes.push({ marker, text: renderer.writer.text });
  }

  /** `^2`, and bare digits before a fraction slash, set apart from a whole number: `1 3⁄32`. */
  #superscript(element: UslmElement, next: UslmNode | undefined): void {
    const text = plainText(element);
    if (text === '') return;
    if (typeof next === 'string' && next.startsWith(FRACTION_SLASH)) {
      if (this.writer.touchesDigit) this.writer.space();
      this.writer.write(text);
    } else this.writer.write(`^${text}`);
  }

  #subdivision(element: UslmElement): void {
    const { writer } = this;
    const outerEntry = this.#entry;
    const outerIndent = writer.indent;
    const number = findChild(element, 'num');
    const heading = findChild(element, 'heading');
    writer.newLine();
    if (this.#depth > 0) writer.indent++;
    const draft = this.#openEntry(element, number, heading);
    if (number) {
      this.children(number.children);
      writer.runIn();
    }
    const childIndent = writer.indent;
    if (heading) {
      this.children(heading.children);
      writer.newLine();
      writer.indent++;
    }
    const textIndent = writer.indent;
    this.#depth++;
    const rest = element.children.filter((child) => child !== number && child !== heading);
    for (const [index, child] of rest.entries()) {
      if (typeof child === 'string') {
        writer.write(child);
        continue;
      }
      writer.indent = SUBDIVISIONS.has(child.name) ? childIndent : textIndent;
      this.#element(child, rest[index + 1]);
    }
    this.#depth--;
    if (draft) draft[4] = Math.max(writer.length, draft[2]);
    writer.newLine();
    writer.indent = outerIndent;
    this.#entry = outerEntry;
  }

  /** Adds a subdivision to the outline when it is one of the unit's own. */
  #openEntry(
    element: UslmElement,
    number: UslmElement | undefined,
    heading: UslmElement | undefined,
  ): OutlineDraft | undefined {
    const { identifier } = element.attributes;
    if (this.#base === undefined || !identifier?.startsWith(this.#base)) return;
    if (!this.writer.inBlock || (number && QUOTED_LABEL.test(plainText(number)))) return;
    const start = this.writer.nextLineStart;
    const draft: OutlineDraft = [
      identifier.slice(this.#base.length),
      (heading && plainText(heading)) || null,
      start,
      start,
      start,
    ];
    this.#entry = this.outline.push(draft) - 1;
    return draft;
  }
}

/** Renders nodes in order. Offsets are into the returned text, in UTF-16 units. */
export function renderText(nodes: readonly UslmNode[], options: RenderOptions = {}): RenderedText {
  const renderer = new TextRenderer(options.base);
  for (const element of options.footnotesFrom ?? []) renderer.collectFootnotes(element);
  renderer.children(nodes);
  const { dates, footnotes, links, outline, writer } = renderer;
  outline.forEach((entry, index) => {
    const next = outline[index + 1];
    entry[3] = next && next[2] < entry[4] ? next[2] : entry[4];
  });
  const { text } = writer;
  return {
    text,
    footnotes,
    outline,
    dates: dates.map(({ date, start }) => ({ date, start: start.at })),
    links: links
      .filter(
        ({ end, href }) =>
          !(href.startsWith(TO_CODE) && NUMBER_GOES_ON.test(text.slice(end - 1, end + 2))),
      )
      .map(({ end, entry, href, start }) => ({
        href,
        start: start.at,
        end,
        ...(entry !== undefined && { entry }),
      })),
  };
}
