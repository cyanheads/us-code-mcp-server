/**
 * @fileoverview An in-memory `CitationLookup`. It stands in for the SQLite index and nothing else:
 * citations, addresses, and sort keys come from the same functions the index builder calls.
 * @module tests/helpers/citation-lookup
 */

import type { CitationLookup, CitationUnit } from '@/services/us-code/citation/citation-lookup.js';
import { formatCitation } from '@/services/us-code/citation/format-citation.js';
import { sectionNumbers, sortKey } from '@/services/us-code/citation/section-number.js';
import type { SectionRecord } from '@/services/us-code/citation/section-table.js';
import { sourceUrlPath } from '@/services/us-code/citation/source-url.js';
import type { OutlineEntry } from '@/services/us-code/citation/subdivision.js';
import { firstIdentifier, type UnitAddress } from '@/services/us-code/citation/unit-address.js';

/** The words of a provision and the parts inside it. */
export interface FixtureBody {
  /** Words after the parts, back at the level that holds them. */
  readonly closing?: string;
  readonly parts?: readonly FixturePart[];
  readonly text?: string;
}

/** A marked subdivision. A bare label is one whose words are left out. */
export type FixturePart =
  string | (FixtureBody & { readonly heading?: string; readonly label: string });

/** A note under a unit. Notes are numbered from 1 in the order given. */
export interface FixtureNote {
  readonly heading?: string;
  readonly text: string;
  readonly topic?: string;
}

export interface FixtureUnit {
  readonly body?: FixtureBody;
  readonly heading: string;
  readonly identifier?: string;
  /** Given where it differs from the identifier: the address is shared, or there is none. */
  readonly key?: string;
  readonly kind: string;
  readonly notes?: readonly FixtureNote[];
  readonly num?: string;
  /** Citations that a placeholder's codification note links. */
  readonly pointsTo?: readonly string[];
  readonly status?: string;
  readonly units?: readonly FixtureUnit[];
}

/** Lays a body out as the index stores it: a line per part, two spaces deeper at each level. */
export function layOut(body: FixtureBody): {
  readonly outline: readonly OutlineEntry[];
  readonly text: string;
} {
  const outline: OutlineEntry[] = [];
  let text = '';
  const print = (words: string | undefined, indent: number): void => {
    for (const line of words?.split('\n') ?? []) text += `${' '.repeat(indent)}${line}\n`;
  };
  const visit = (part: FixturePart, parent: string, indent: number): void => {
    const {
      closing,
      heading,
      label,
      parts = [],
      text: own,
    } = typeof part === 'string' ? { label: part } : part;
    const path = parent + label;
    const start = text.length;
    const position = outline.push([path, heading, start, start, start]) - 1;
    print([`(${label})`, heading ?? own].filter(Boolean).join(' '), indent);
    if (heading) print(own, indent + 2);
    const childStart = text.length;
    for (const child of parts) visit(child, `${path}/`, indent + 2);
    print(closing, indent);
    outline[position] = [path, heading, start, childStart, text.length];
  };
  print(body.text, 0);
  for (const part of body.parts ?? []) visit(part, '', 0);
  print(body.closing, 0);
  return { outline, text: text.trimEnd() };
}

/** What the index takes from its reference, note, and name tables, counts by `<title>:<number>`. */
export interface FixtureCounts {
  /** Laws by name. An empty string stands for a name that OLRC gives without a law. */
  readonly names?: Readonly<Record<string, string>>;
  readonly references?: Readonly<Record<string, number>>;
  /** Citations of the sections that had a number before, by `<title>:<number>`. */
  readonly renumbered?: Readonly<Record<string, readonly string[]>>;
  readonly revisionNotes?: Readonly<Record<string, number>>;
}

export interface FixtureIndex {
  /** What the index builder knows of each unit when it names it. */
  readonly addresses: ReadonlyMap<CitationUnit, UnitAddress>;
  readonly lookup: CitationLookup;
  readonly units: readonly CitationUnit[];
  readonly urlPaths: ReadonlyMap<CitationUnit, string>;
}

/** Builds a lookup over whole titles, in document order. */
export function buildIndex(
  titles: readonly FixtureUnit[],
  { names = {}, references = {}, renumbered = {}, revisionNotes = {} }: FixtureCounts = {},
): FixtureIndex {
  const units: CitationUnit[] = [];
  const addresses = new Map<CitationUnit, UnitAddress>();
  const urlPaths = new Map<CitationUnit, string>();
  const sources = new Map<number, FixtureUnit>();
  const occurrences = new Map<string, number>();
  const records = new Map<string, SectionRecord[]>();

  const add = (source: FixtureUnit, title: string, ancestors: readonly CitationUnit[]): void => {
    const { heading, identifier, kind, num, status = 'current' } = source;
    const key = source.key ?? identifier;
    if (key === undefined) throw new Error(`${kind} "${heading}" needs a key`);
    const shared = identifier === undefined ? key : firstIdentifier(identifier);
    const occurrence = (occurrences.get(shared) ?? 0) + 1;
    occurrences.set(shared, occurrence);

    const optional = {
      ...(identifier !== undefined && { identifier }),
      ...(num !== undefined && { num }),
    };
    const address: UnitAddress = { ancestors, heading, kind, occurrence, title, ...optional };
    const citation = formatCitation(address);
    const parent = ancestors.at(-1)?.id;
    const unit: CitationUnit = {
      heading,
      id: units.length + 1,
      key,
      kind,
      status,
      title,
      ...optional,
      ...(citation !== undefined && { citation }),
      ...(parent !== undefined && { parent }),
    };
    units.push(unit);
    addresses.set(unit, address);
    sources.set(unit.id, source);
    const urlPath = sourceUrlPath(address);
    if (urlPath !== undefined) urlPaths.set(unit, urlPath);

    const named = kind === 'section' && identifier ? sectionNumbers(identifier) : undefined;
    if (named) {
      const keys = named.numbers.map(sortKey);
      const rows: SectionRecord[] = named.range
        ? [{ hi: keys[1] as string, lo: keys[0] as string, tier: 2, unit: unit.id }]
        : keys.map((each) => ({ hi: each, lo: each, tier: 1, unit: unit.id }));
      records.set(title, [...(records.get(title) ?? []), ...rows]);
    }
    for (const child of source.units ?? []) add(child, title, [...ancestors, unit]);
  };
  for (const title of titles) {
    add(title, (title.key ?? title.identifier ?? '').replace('/us/usc/t', ''), []);
  }

  const byKey = new Map(units.map((unit) => [unit.key, unit]));
  const byUrlPath = new Map([...urlPaths].map(([unit, path]) => [path, unit]));
  const byIdentifier = Map.groupBy(units, (unit) => unit.identifier);
  const byParent = Map.groupBy(units, (unit) => unit.parent);
  const bodies = new Map([...sources].map(([id, { body }]) => [id, layOut(body ?? {})] as const));
  const noRecords: readonly SectionRecord[] = [];
  const notes = [...sources].flatMap(([unit, source]) =>
    (source.notes ?? []).map((note, index) => ({ ...note, number: index + 1, unit })),
  );
  const notesByUnit = Map.groupBy(
    notes.map(({ heading, number, topic, unit }, index) => ({
      id: index + 1,
      number,
      unit,
      ...(heading !== undefined && { heading }),
      ...(topic !== undefined && { topic }),
    })),
    ({ unit }) => unit,
  );

  return {
    addresses,
    units,
    urlPaths,
    lookup: {
      children: (id) => byParent.get(id) ?? [],
      names: {
        find: (readings) => {
          const law = readings.map(({ name }) => names[name]).find((each) => each !== undefined);
          return law === undefined ? undefined : { rows: [law ? { law } : {}], namesakes: [] };
        },
      },
      noteContent: (id) => notes[id - 1],
      notes: (id) => notesByUnit.get(id) ?? [],
      outline: (id) => bodies.get(id)?.outline ?? [],
      pointsTo: (id) =>
        (sources.get(id)?.pointsTo ?? []).map((citation) => ({
          citation,
          from: 'codification_note',
        })),
      references: { countByNumber: (title, number) => references[`${title}:${number}`] ?? 0 },
      renumberedSections: (title, number) => renumbered[`${title}:${number}`] ?? [],
      revisionNoteCount: (title, number) => revisionNotes[`${title}:${number}`] ?? 0,
      sectionRecords: (title) => records.get(title) ?? noRecords,
      text: (id) => bodies.get(id)?.text ?? '',
      unitById: (id) => units[id - 1],
      unitByKey: (key) => byKey.get(key),
      unitByUrlPath: (path) => byUrlPath.get(path),
      unitsByIdentifier: (identifier) => byIdentifier.get(identifier) ?? [],
    },
  };
}
