/**
 * @fileoverview Reads one USLM file as a stream and hands over its units one at a time. Only the
 * enclosing units and one provision or note block are held at once, so memory follows the largest
 * provision and not the file.
 * @module services/us-code/uslm/uslm-reader
 */

import { SAXParser } from 'sax';
import {
  detach,
  HIERARCHY_KINDS,
  PROVISION_KINDS,
  plainText,
  type UslmElement,
  type UslmNode,
} from './uslm-node.js';

/** The deepest nesting seen is under 40. A file past this is not a title of the Code. */
const MAX_TAG_DEPTH = 256;

/** The file is not a complete USLM title. */
export class UslmError extends Error {
  override readonly name = 'UslmError';
}

/** What a file says about itself before its text starts. */
export interface UslmFileMeta {
  /** `docNumber`: `42`, `18a`. */
  readonly number: string;
  readonly positiveLaw: boolean;
  /** `docPublicationName` without its `Online@`: `119-162not155`. */
  readonly releasePoint: string;
}

/**
 * A title, chapter, section, rule, or any other unit. It is handed over when it closes, after the
 * units inside it. `parent` is still open then, with its number and heading already read.
 */
export interface UslmUnit {
  /** Everything but the number, heading, credit, and notes. */
  readonly body: UslmNode[];
  credit?: UslmElement;
  readonly depth: number;
  heading?: UslmElement;
  /** Position in document order, counted on across files. */
  readonly id: number;
  readonly identifier?: string;
  readonly kind: string;
  /** Id of the last unit inside, or its own. */
  last: number;
  /** `notes` blocks and single notes outside one. */
  readonly notes: UslmElement[];
  number?: UslmElement;
  readonly parent?: UslmUnit;
  /** 1 for the first unit inside the parent. */
  readonly position: number;
  /** OLRC's value for a placeholder: `repealed`, `transferred`, … */
  readonly status?: string;
  /** Units directly inside. */
  unitCount: number;
}

/** Receives a unit when it closes. */
export type UnitHandler = (unit: UslmUnit, meta: UslmFileMeta) => void;

export class UslmReader {
  readonly #handler: UnitHandler;
  #inMeta = false;
  #lastId: number;
  #meta: UslmFileMeta | undefined;
  readonly #metaFields = new Map<string, string>();
  readonly #parser: SAXParser;
  /** The provision whose element is the root of `#tree`. */
  #provision: UslmUnit | undefined;
  /** Elements open inside the block that is being collected, outermost first. */
  readonly #tree: UslmElement[] = [];
  /** Units open around the current position, outermost first. */
  readonly #units: UslmUnit[] = [];

  /** @param lastId Id of the last unit read before this file. */
  constructor(handler: UnitHandler, lastId: number) {
    this.#handler = handler;
    this.#lastId = lastId;
    const parser = new SAXParser(true, {
      maxTagDepth: MAX_TAG_DEPTH,
      position: false,
      strictEntities: true,
    });
    parser.onerror = (error) => {
      throw new UslmError('The file is not well-formed XML.', { cause: error });
    };
    parser.onopentag = ({ attributes, name }) => this.#open(name, attributes);
    parser.onclosetag = (name) => this.#close(name);
    // Long text arrives in several events, so each one is added to what is already there.
    parser.ontext = (text) => this.#tree.at(-1)?.children.push(text);
    parser.oncdata = (text) => this.#tree.at(-1)?.children.push(text);
    this.#parser = parser;
  }

  /** Id of the last unit read so far. */
  get lastId(): number {
    return this.#lastId;
  }

  write(chunk: string): void {
    this.#parser.write(chunk);
  }

  /** @throws {UslmError} when the root element was never closed. */
  end(): UslmFileMeta {
    // `close()` resets the parser, so what it saw is read first.
    const complete = this.#parser.closedRoot;
    this.#parser.close();
    if (!complete || !this.#meta) throw new UslmError('The file ends before its contents do.');
    return this.#meta;
  }

  #open(name: string, attributes: Record<string, string>): void {
    const container = this.#tree.at(-1);
    if (container || this.#inMeta) {
      const element: UslmElement = { name, attributes, children: [] };
      container?.children.push(element);
      this.#tree.push(element);
      return;
    }
    if (name === 'meta') {
      this.#inMeta = true;
      return;
    }
    const parent = this.#units.at(-1);
    if (HIERARCHY_KINDS.has(name)) {
      this.#units.push(this.#newUnit(name, attributes, parent));
      return;
    }
    if (!parent) return; // `uscDoc` and `main`
    if (PROVISION_KINDS.has(name)) this.#provision = this.#newUnit(name, attributes, parent);
    this.#tree.push({ name, attributes, children: [] });
  }

  #newUnit(
    kind: string,
    { identifier, status }: Record<string, string>,
    parent: UslmUnit | undefined,
  ): UslmUnit {
    const id = ++this.#lastId;
    if (parent) parent.unitCount++;
    return {
      id,
      kind,
      body: [],
      depth: parent ? parent.depth + 1 : 0,
      last: id,
      notes: [],
      position: parent?.unitCount ?? 1,
      unitCount: 0,
      ...(identifier && { identifier: detach(identifier) }),
      ...(status && { status: detach(status) }),
      ...(parent && { parent }),
    };
  }

  #close(name: string): void {
    const element = this.#tree.pop();
    if (element) {
      if (this.#tree.length === 0) this.#collect(element);
      return;
    }
    if (name === 'meta') {
      this.#inMeta = false;
      this.#meta = this.#readMeta();
    } else if (HIERARCHY_KINDS.has(name)) {
      const unit = this.#units.pop();
      if (unit) this.#finish(unit);
    }
  }

  /** Files a complete block under the unit it belongs to. */
  #collect(element: UslmElement): void {
    if (this.#inMeta) {
      this.#metaFields.set(element.attributes.role ?? element.name, plainText(element));
      return;
    }
    const provision = this.#provision;
    if (provision) {
      this.#provision = undefined;
      for (const child of element.children) fileUnder(provision, child);
      this.#finish(provision);
      return;
    }
    const parent = this.#units.at(-1);
    if (parent) fileUnder(parent, element);
  }

  #finish(unit: UslmUnit): void {
    unit.last = this.#lastId;
    if (!this.#meta) throw new UslmError('The file has no description before its text.');
    this.#handler(unit, this.#meta);
  }

  #readMeta(): UslmFileMeta {
    const number = this.#metaFields.get('docNumber')?.toLowerCase();
    const publication = this.#metaFields.get('docPublicationName');
    if (!number || !/^\d+a?$/.test(number) || !publication) {
      throw new UslmError('The file does not say which title or release point it holds.');
    }
    return {
      number: detach(number),
      positiveLaw: this.#metaFields.get('is-positive-law') === 'yes',
      releasePoint: detach(publication.slice(publication.indexOf('@') + 1)),
    };
  }
}

function fileUnder(unit: UslmUnit, node: UslmNode): void {
  if (typeof node === 'string') {
    if (node.trim()) unit.body.push(node);
    return;
  }
  switch (node.name) {
    case 'num':
      unit.number = node;
      return;
    case 'heading':
      unit.heading = node;
      return;
    case 'sourceCredit':
      unit.credit = node;
      return;
    case 'notes':
      unit.notes.push(node);
      return;
    case 'note':
      if (node.attributes.type === 'footnote') unit.body.push(node);
      else unit.notes.push(node);
      return;
    case 'toc':
      return;
    default:
      unit.body.push(node);
  }
}
