/**
 * @fileoverview The small tree one provision or note block is held in while it is rendered, the
 * kinds of unit, and the helpers that read the tree and its strings.
 * @module services/us-code/uslm/uslm-node
 */

/** An element of the USLM source. */
export interface UslmElement {
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: UslmNode[];
  readonly name: string;
}

export type UslmNode = UslmElement | string;

/**
 * Kinds that hold other units. An element is a unit only when all its ancestors are among these.
 */
export const HIERARCHY_KINDS: ReadonlySet<string> = new Set([
  'title',
  'appendix',
  'subtitle',
  'chapter',
  'subchapter',
  'part',
  'subpart',
  'division',
  'subdivision',
  'article',
  'level',
  'courtRules',
  'reorganizationPlans',
  'compiledAct',
]);

/** Kinds that hold statutory text: the units a citation names. */
export const PROVISION_KINDS: ReadonlySet<string> = new Set([
  'section',
  'courtRule',
  'reorganizationPlan',
]);

/** First child element with this name. */
export function findChild(element: UslmElement, name: string): UslmElement | undefined {
  for (const child of element.children) {
    if (typeof child !== 'string' && child.name === name) return child;
  }
  return;
}

export function isFootnote(element: UslmElement): boolean {
  return element.name === 'note' && element.attributes.type === 'footnote';
}

export function isFootnoteCall(element: UslmElement): boolean {
  return element.name === 'ref' && element.attributes.class === 'footnoteRef';
}

/** Turns each run of white space into one space and drops soft hyphens. */
export function collapseSpaces(text: string): string {
  return text.replace(/\u{ad}/gu, '').replace(/\s+/g, ' ');
}

/** Words of an element on one line, without footnotes and their calls. */
export function plainText(element: UslmElement): string {
  let text = '';
  const add = (nodes: readonly UslmNode[]): void => {
    for (const node of nodes) {
      if (typeof node === 'string') text += node;
      else if (node.name === 'br') text += ' ';
      else if (!isFootnote(node) && !isFootnoteCall(node)) add(node.children);
    }
  };
  add(element.children);
  return collapseSpaces(text).trim();
}

/**
 * Copies a string out of the input it was cut from. A slice can keep the whole input alive, which
 * for anything held longer than one unit adds up to the size of the file.
 */
export function detach(text: string): string {
  return Buffer.from(text, 'utf8').toString('utf8');
}
