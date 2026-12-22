/**
 * @fileoverview Finds every link to a section or a law in a cut file, and where it stands, straight
 * from the XML. It shares nothing with the reader and the index builder.
 * @module tests/helpers/linked-citations
 */

export type LinkPlace = 'heading' | 'note' | 'source_credit' | 'text';

export interface LinkedCitation {
  /** Target of the link: `/us/usc/t15/s632/p/5`, or `/us/pl/117/228/s1`. */
  readonly href: string;
  /** Ordinal of the note under its unit. */
  readonly note?: number;
  readonly place: LinkPlace;
  /** Labels of the marked part around the link: `(a)(1)`. */
  readonly subdivision?: string;
  /** Identifier of the unit that holds the link, or its heading when it has none. */
  readonly unit: string;
  /** Words of the link. */
  readonly words: string;
}

interface Element {
  readonly attributes: Readonly<Record<string, string>>;
  /** Words of the first heading directly inside. */
  heading?: string;
  readonly name: string;
  /** Notes of this unit so far. */
  notes: number;
  /** Ordinal of this note under its unit. */
  number?: number;
  /** All words inside. */
  words: string;
}

const UNIT_ELEMENTS: ReadonlySet<string> = new Set([
  'appendix',
  'chapter',
  'compiledAct',
  'courtRule',
  'level',
  'reorganizationPlan',
  'section',
  'title',
]);
/** A note of each title that only names the release point. It is not one of the title's notes. */
const EDITION_NOTE = /^<p>Current\sthrough\s/;
/** Units that hold text. Any unit inside one is quoted there, and is part of its words. */
const PROVISIONS: ReadonlySet<string> = new Set(['courtRule', 'reorganizationPlan', 'section']);

/** Characters as the tools show them. OLRC prints narrow and no-break spaces after some signs. */
const decode = (text: string): string =>
  text
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .replace(/[\u{a0}\u{202f}]/gu, ' ');

function readAttributes(list: string): Record<string, string> {
  const pairs = [...list.matchAll(/([\w:-]+)="([^"]*)"/g)];
  return Object.fromEntries(pairs.map(([, name = '', value = '']) => [name, decode(value)]));
}

interface Standing {
  readonly note?: number;
  readonly place: LinkPlace;
  readonly subdivision?: string;
  readonly unit: Element;
}

/** Where a link stands, by the elements around it. A table of contents is no place. */
function standingOf(open: readonly Element[]): Standing | undefined {
  if (open.some(({ name }) => name === 'toc')) return;
  const note = open.find(({ number }) => number !== undefined);
  const inside = note ? open.slice(0, open.indexOf(note)) : open;
  const unit =
    inside.find(({ name }) => PROVISIONS.has(name)) ??
    inside.findLast(({ name }) => UNIT_ELEMENTS.has(name));
  if (!unit) return;
  if (note?.number !== undefined) return { note: note.number, place: 'note', unit };
  if (open.some(({ name }) => name === 'sourceCredit')) return { place: 'source_credit', unit };
  if (open.at(-1)?.name === 'heading' && open.at(-2) === unit) return { place: 'heading', unit };
  const base = `${unit.attributes.identifier}/`;
  const part = inside.findLast(({ attributes }) => attributes.identifier?.startsWith(base));
  const labels = part?.attributes.identifier?.slice(base.length).split('/') ?? [];
  return {
    place: 'text',
    unit,
    ...(labels.length > 0 && { subdivision: labels.map((label) => `(${label})`).join('') }),
  };
}

/** Every link whose target starts like this, in document order. */
export function linkedCitations(xml: string, prefix: RegExp): LinkedCitation[] {
  const open: Element[] = [];
  const found: { readonly link: Element; readonly standing: Standing }[] = [];
  let end = 0;
  for (const tag of xml.matchAll(/<(\/?)([\w:]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [whole, closing, name = '', list = '', isEmpty] = tag;
    const words = decode(xml.slice(end, tag.index));
    end = tag.index + whole.length;
    for (const element of open) element.words += words;
    if (closing) {
      const closed = open.pop();
      const parent = open.at(-1);
      if (closed?.name === 'heading' && parent) parent.heading ??= closed.words;
      continue;
    }
    const element: Element = { attributes: readAttributes(list), name, notes: 0, words: '' };
    const { href = '', role, topic } = element.attributes;
    const isNote = name === 'note' && topic !== undefined && role !== 'crossHeading';
    if (isNote && !EDITION_NOTE.test(xml.slice(end, end + 40))) {
      const owner = open.findLast((candidate) => UNIT_ELEMENTS.has(candidate.name));
      if (owner) element.number = ++owner.notes;
    }
    if (name === 'ref' && prefix.test(href)) {
      const standing = standingOf(open);
      if (standing) found.push({ link: element, standing });
    }
    if (!isEmpty) open.push(element);
  }
  return found.map(({ link, standing: { unit, ...rest } }) => ({
    ...rest,
    href: link.attributes.href ?? '',
    // A placeholder's heading closes the bracket that its number opens.
    unit: unit.attributes.identifier ?? (unit.heading ?? '').trim().replace(/\]$/, ''),
    words: link.words,
  }));
}
