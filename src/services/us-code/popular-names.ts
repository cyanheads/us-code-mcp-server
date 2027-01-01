/**
 * @fileoverview Reads OLRC's Popular Name Table with its independent release point.
 * @module services/us-code/popular-names
 */
import { SAXParser } from 'sax';
import { z } from 'zod';
import { keyOf, type NamedLaws, NameSpellings } from './named-laws.js';

const Entry = z.object({
  name: z.string().min(1),
  law: z
    .string()
    .regex(/^(?:\d+-\d+|\d{4}-\d{2}-\d{2}\/\d+)$/)
    .optional(),
  citation: z.string().min(1).optional(),
  part: z.string().min(1).optional(),
  redirect: z.string().min(1).optional(),
  aliases: z.array(z.string().min(1)).optional(),
});

/** Parsed supplement stored separately from the SQLite release. */
export const PopularNamesSchema = z.object({
  releasePoint: z.string().min(1),
  entries: z.array(Entry),
});

/** The same table is shared by names searches and law lookups. */
export type PopularNames = z.infer<typeof PopularNamesSchema>;
type PopularEntry = z.infer<typeof Entry>;

/** A date alone or a resolution number does not identify an act by chapter. */
function lawOf(attributes: Record<string, string>, citation: string): string | undefined {
  const key = attributes.t3searchkey;
  const date = attributes.datekey;
  if (!key) {
    const chapter = /^[A-Za-z]+\.? \d+, \d{4}, (?:\d+:\d+ [ap]\.m\., E\.S\.T\., )?ch\. (\d+)/.exec(
      citation,
    )?.[1];
    return date && chapter ? `${date}/${chapter}` : undefined;
  }
  if (/^\d+-\d+$/.test(key)) return key;
  const [year, chapter] = key.split(':');
  return date && date.slice(0, 4) === year && chapter ? `${date}/${chapter}` : undefined;
}

/** Throws on a missing or incomplete table, so the Code can still be served on its own. */
export function parsePopularNames(html: string): PopularNames {
  const parser = new SAXParser(false, { lowercase: true, position: false, maxTagDepth: 128 });
  const entries: PopularEntry[] = [];
  let releasePoint: string | undefined;
  let row: PopularEntry | undefined;
  let citations: Partial<PopularEntry>[] = [];
  let paragraph: Record<string, string> | undefined;
  let text = '';
  parser.onopentag = ({ name, attributes }) => {
    if (name === 'div' && attributes.class === 'popular-name-table-entry') {
      releasePoint ??= attributes['release-point'];
      if (row || attributes['release-point'] !== releasePoint)
        throw new Error('Inconsistent Popular Name Table.');
      row = { name: '' };
    }
    if (row && name === 'p') {
      paragraph = attributes;
      text = '';
    }
  };
  parser.ontext = (chunk) => {
    if (paragraph) text += chunk;
  };
  parser.onclosetag = (name) => {
    if (!row) return;
    if (name === 'div') {
      if (!citations.length && !row.redirect)
        throw new Error('Missing Popular Name Table citation.');
      if (row.redirect) entries.push(row);
      for (const citation of citations) entries.push({ ...row, ...citation });
      citations = [];
      row = undefined;
    } else if (name === 'p' && paragraph) {
      const value = text.trim();
      if (paragraph.class === 'popular-name') row.name = value;
      switch (paragraph['content-type']) {
        case 'cite': {
          const law = lawOf(paragraph, value);
          const part = law && printedPart(value);
          citations.push({ citation: value, ...(law && { law }), ...(part && { part }) });
          break;
        }
        case 'also-known-as':
          row.aliases ??= [];
          row.aliases.push(value.replace(/^Also known as (?:the )?/i, ''));
          break;
        case 'renamed':
        case 'see':
          row.redirect = value.replace(/^(?:Renamed|See) /i, '');
          break;
      }
      paragraph = undefined;
    }
  };
  // The published page has one root. Cut copies can hold several adjacent entries.
  parser.write('<root>').write(html).close();
  if (row || entries.length === 0) throw new Error('Incomplete Popular Name Table.');
  return PopularNamesSchema.parse({ releasePoint, entries });
}

/** The part follows the law and precedes the enactment date or Statutes at Large citation. */
function printedPart(citation: string): string | undefined {
  const bracket = /ch\. \d+ *(\[[^\]]+\])/.exec(citation)?.[1];
  if (bracket) return bracket;
  const rest = citation.replace(/^(?:Pub\. L\. \d+-\d+|[^,]+, \d{4}, ch\. \d+),\s*/, '');
  if (rest === citation) return;
  const [part] = rest.split(/(?:^|,\s*)(?:[A-Z][a-z]+\.? \d+, \d{4}|\d+ Stat\.)/, 1);
  return part || undefined;
}

interface Heading {
  entry: PopularEntry;
  key: string;
  qualified: boolean;
  year: string | undefined;
}

const tables = new WeakMap<PopularNames, NameSpellings<Heading>>();

function headings(table: PopularNames): NameSpellings<Heading> {
  const cached = tables.get(table);
  if (cached) return cached;
  const rows: Heading[] = [];
  for (const entry of table.entries) {
    for (const name of [entry.name, ...(entry.aliases ?? [])]) {
      const { words: key, year } = keyOf(name);
      rows.push({ key, year, qualified: false, entry });
      const qualifier = key.lastIndexOf(' (');
      if (qualifier > 0 && key.endsWith(')')) {
        const bare = keyOf(key.slice(0, qualifier));
        rows.push({ key: bare.words, year: year ?? bare.year, qualified: true, entry });
      }
    }
  }
  const indexed = new NameSpellings(rows);
  tables.set(table, indexed);
  return indexed;
}

/** One table answer with its original name, including qualifiers, and where redirects lead. */
export interface PopularChoice {
  readonly destination?: string | undefined;
  readonly law?: string | undefined;
  readonly name: string;
  readonly part?: string | undefined;
}

function lookup(index: NameSpellings<Heading>, name: string) {
  const { words, year } = keyOf(name);
  const exact: Heading[] = [];
  const others: Heading[] = [];
  for (const row of index.get(words)) {
    if (year !== undefined && row.year !== year) continue;
    if (row.year === year && !row.qualified) exact.push(row);
    else others.push(row);
  }
  return exact.length ? { primary: exact, others } : { primary: others, others: [] };
}

/** Walk redirects through both sources. An unresolved destination is still a choice to show. */
function follow(
  { entry }: Heading,
  index: NameSpellings<Heading>,
  names: NamedLaws,
): PopularChoice[] {
  const queue = [entry];
  const seen = new Set<PopularEntry>();
  const choices: PopularChoice[] = [];
  for (const row of queue) {
    if (seen.has(row)) continue;
    seen.add(row);
    if (!row.redirect) {
      choices.push({
        name: entry.name,
        law: row.law,
        part: row.part,
        destination: row.law ? (row === entry ? undefined : row.name) : row.citation,
      });
      continue;
    }
    for (const name of destinations(row.redirect)) {
      const found = lookup(index, name).primary;
      const code = names.find([{ name, setAside: [] }])?.rows ?? [];
      const laws = new Set(code.flatMap((item) => item.law ?? []));
      for (const law of laws) {
        if (!found.some((item) => item.entry.law === law))
          choices.push({ name: entry.name, law, destination: name });
      }
      if (!found.length && !laws.size) choices.push({ name: entry.name, destination: name });
      for (const item of found) queue.push(item.entry);
    }
  }
  return choices.length ? choices : [{ name: entry.name, destination: entry.redirect }];
}

/** OLRC also groups redirects under a plural title or two different names for one law. */
function destinations(redirect: string): string[] {
  const pair = /^(.+) Acts of (\d{4}) and (\d{4})$/.exec(redirect);
  if (pair) return [`${pair[1]} Act of ${pair[2]}`, `${pair[1]} Act of ${pair[3]}`];
  return redirect.split(/; |(?<=Act of \d{4}) and the |(?<=Act) or (?=[A-Z])/);
}

/** Prefer a bare heading to its dated and qualified alternatives. */
export function popularChoices(table: PopularNames, name: string, names: NamedLaws) {
  const index = headings(table);
  const { primary, others } = lookup(index, name);
  const resolve = (heading: Heading) => follow(heading, index, names);
  return {
    primary: primary.flatMap(resolve),
    others: others.flatMap(resolve),
    missingQualifier: primary.every((heading) => heading.qualified),
  };
}
