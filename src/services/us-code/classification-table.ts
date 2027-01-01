/**
 * @fileoverview Code-order tables. The last law covered need not change any provision.
 * @module services/us-code/classification-table
 */
import { z } from '@cyanheads/mcp-ts-core';
import { foldDashes } from './citation/normalize-citation.js';
import { isSectionNumber } from './citation/section-number.js';
import { outsideEdition } from './release-point.js';
import type { ReleaseInfo } from './types.js';

const publicLaw = z.string().regex(/^\d+-\d+$/);
const rowSchema = z.object({
  title: z.string().regex(/^\d+a?$/),
  number: z.string().refine(isSectionNumber),
  law: publicLaw,
  action: z.string(),
  provision: z.string(),
  statutesAtLarge: z.string().min(1),
});

/** Only rows for laws not incorporated in this edition. */
export const ClassificationSchema = z.object({ through: publicLaw, rows: z.array(rowSchema) });
export type Classification = z.infer<typeof ClassificationSchema>;
export type ChangeRow = z.infer<typeof rowSchema>;

/** OLRC aligns six columns in a preformatted block. Some page ranges have no links. */
function readSession(html: string, congress: number, release: ReleaseInfo): Classification {
  const start = html.search(/<pre\b/i);
  const end = html.search(/<\/pre>/i);
  const coverage = /\(Public Laws? ([^()]+)\)/i.exec(html.slice(0, start))?.[1] ?? '';
  const through = coverage.match(/\d+-\d+/g)?.at(-1);
  if (start < 0 || end < start || !through?.startsWith(`${congress}-`))
    throw new Error('Missing classification table or law coverage.');
  const lines = html.slice(start, end).split(/\r?\n/);
  const header = lines.findIndex((line) => /^Title +Section +Description +Pub\. L\./i.test(line));
  const volume = /(\d+) Stat\./.exec(lines[header] ?? '')?.[1];
  if (!volume || !lines[header + 1]?.startsWith('---'))
    throw new Error('Unknown classification columns.');
  const rows: ChangeRow[] = [];
  let found = false;
  for (const line of lines.slice(header + 2)) {
    if (!line.trim() || /^\s*<\/font>\s*$/i.test(line)) continue;
    const law = line.slice(36, 45).trim();
    const action = line.slice(19, 36).trim();
    if (!/^\d+-\d+$/.test(law) || !law.startsWith(`${congress}-`))
      throw new Error('Unreadable classification law.');
    found = true;
    if (/\bprec\b/i.test(action) || !outsideEdition(law, release)) continue;
    const linked = line.search(/<a\s/i);
    const at = linked < 0 ? 70 : linked;
    const pages = line
      .slice(at)
      .replace(/<[^>]*>/g, '')
      .trim();
    if (!/^\d+(?:[ ,–-]+\d+)*$/u.test(pages)) throw new Error('Unreadable classification page.');
    rows.push({
      title: line.slice(0, 6).trim().toLowerCase(),
      number: foldDashes(line.slice(6, 19).trim()),
      law,
      action,
      provision: line.slice(45, at).trim(),
      statutesAtLarge: `${volume} Stat. ${pages}`,
    });
  }
  if (!found) throw new Error('Empty classification table.');
  return ClassificationSchema.parse({ through, rows });
}

/** Extract only Code-order filenames. No address from the page becomes a request URL. */
function sessions(html: string): Map<number, Set<string>> {
  const byCongress = new Map<number, Set<string>>();
  for (const [, file, number] of html.matchAll(
    /\bhref\s*=\s*["'](?:[^"'<>]*\/)?(tbl(\d{1,3})cd_(?:1st|2nd)\.html)["']/gi,
  )) {
    if (!file) continue;
    const congress = Number(number);
    const files = byCongress.get(congress) ?? new Set<string>();
    files.add(file);
    byCongress.set(congress, files);
  }
  return byCongress;
}

/** Read every intervening session or report unavailable coverage, including across Congresses. */
export async function readClassifications(
  release: ReleaseInfo,
  read: (path: string) => Promise<string>,
): Promise<Classification> {
  const first = Number(release.releasePoint.split('-')[0]);
  const current = sessions(await read('/classification/tables.html'));
  const last = Math.max(...current.keys());
  if (!Number.isInteger(first) || first < 1 || last < first)
    throw new Error('No current classification coverage.');
  const prior =
    first < last
      ? sessions(await read('/classification/priortables.html'))
      : new Map<number, Set<string>>();
  const rows: ChangeRow[] = [];
  let through = '';
  for (let congress = first; congress <= last; congress++) {
    const files = current.get(congress) ?? prior.get(congress);
    if (!files?.has(`tbl${congress}cd_1st.html`) || (congress < last && files.size < 2))
      throw new Error('Missing classification session.');
    for (const file of [...files].sort()) {
      const table = readSession(await read(`/classification/${file}`), congress, release);
      through = table.through;
      rows.push(...table.rows);
    }
  }
  return { through, rows };
}
