/**
 * @fileoverview Relate OLRC's classification rows to a citation without changing the indexed text.
 * @module mcp-server/tools/shared/later-changes
 */
import { z } from '@cyanheads/mcp-ts-core';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { formatLaw, formatSection } from '../../../services/us-code/citation/format-citation.js';
import { foldDashes } from '../../../services/us-code/citation/normalize-citation.js';
import { parseCitation } from '../../../services/us-code/citation/parse-citation.js';
import type { LawCitation } from '../../../services/us-code/citation/parse-law-citation.js';
import type { ResolvedCitation } from '../../../services/us-code/citation/resolved-citation.js';
import { isSectionNumber, sortKey } from '../../../services/us-code/citation/section-number.js';
import type { ChangeRow, Classification } from '../../../services/us-code/classification-table.js';
import { outsideEdition } from '../../../services/us-code/release-point.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { provisionSections } from '../../../services/us-code/uslm/law-links.js';
import { code } from './unit-summary.js';

/** Classification entries are separate from Code references and can predate a section's text. */
export const laterChangesField = z
  .array(
    z
      .object({
        citation: z.string().describe('The Code section named in the table.'),
        key: z
          .string()
          .optional()
          .describe('Key in the indexed edition, when the section has one unambiguous key.'),
        law: z.string().describe('Public law outside the indexed edition.'),
        provision: z.string().describe('Section of that law as printed, empty when unspecified.'),
        action: z
          .string()
          .describe('OLRC description. Blank means amended, nt means a note, new means added.'),
        statutesAtLarge: z.string().describe('Volume and pages of the Statutes at Large.'),
      })
      .describe('A change recorded by OLRC outside this release point.'),
  )
  .optional()
  .describe(
    'Classification rows for laws absent from this edition. The text and reference counts do not include these rows.',
  );

type Change = NonNullable<z.infer<typeof laterChangesField>>[number];
export const TABLE_UNAVAILABLE =
  'The OLRC classification tables are unavailable. Changes outside this release point could not be checked.';

function change(index: UsCodeIndex, row: ChangeRow): Change {
  const { title, number, law, action, provision, statutesAtLarge } = row;
  const [unit, other] = index.unitsByIdentifier(`/us/usc/t${title}/s${number}`);
  return {
    citation: formatSection(title, number),
    ...(unit && !other && { key: unit.key }),
    law: formatLaw(law),
    provision,
    action,
    statutesAtLarge,
  };
}

/** Resolved identifiers cover alternative spellings and subdivisions. Missing sections have no unit. */
function address(answer: ResolvedCitation): string | undefined {
  if (answer.outcome === 'unparsed') return;
  const identifier = answer.units[0]?.unit.identifier;
  if (identifier && /^\/us\/usc\/t\d+a?\/s[^ /]+$/u.test(identifier) && !identifier.includes('...'))
    return identifier;
  const reading = parseCitation(answer.input);
  if (
    reading.kind === 'sections' &&
    reading.items.length === 1 &&
    reading.items[0]?.kind === 'section'
  ) {
    return `/us/usc/t${reading.title}/s${reading.items[0].number}`;
  }
  if (reading.kind === 'url' || reading.kind === 'key')
    return reading.kind === 'key' ? reading.key : reading.path;
  return;
}

function sectionKey(title: string, number: string): string {
  return `${title}:${sortKey(number)}`;
}

const bySection = new WeakMap<Classification, Map<string, ChangeRow[]>>();

/** Each subdivision receives its section's changes. A missing number never acquires a guessed key. */
export function changesFor(
  answer: ResolvedCitation,
  index: UsCodeIndex,
  table: Classification | undefined,
): Change[] {
  if (!table?.rows.length) return [];
  const [, title, raw] =
    /^\/us\/usc\/t(\d+a?)\/s([^ /~]+)(?:[~/]|$)/iu.exec(address(answer) ?? '') ?? [];
  const number = foldDashes(raw ?? '');
  if (!title || !isSectionNumber(number)) return [];
  let changes = bySection.get(table);
  if (!changes) {
    changes = Map.groupBy(table.rows, (row) => sectionKey(row.title, row.number));
    bySection.set(table, changes);
  }
  return (changes.get(sectionKey(title, number)) ?? []).map((row) => change(index, row));
}

/** The classification table says nothing about effective dates or individual subdivisions. */
export function describeChange({
  citation,
  law,
  action,
  provision,
  statutesAtLarge,
}: Change): string {
  const subject = /^nts?\b/i.test(action) ? `a note to ${citation}` : citation;
  const kind = action.replace(/^nts?\s*/i, '');
  const verb = kind.startsWith('new')
    ? 'added'
    : kind === 'repealed'
      ? 'repealed'
      : kind === 'omitted'
        ? 'omitted'
        : kind === 'gen amd'
          ? 'generally amended'
          : 'changed';
  return `${law}${provision ? `, § ${provision}` : ''} (${statutesAtLarge}) ${verb} ${subject}. This release point does not include that change.`;
}

/** Supplemental rows have their own scope. The Code table does not identify law divisions. */
export function changesByLaw(
  law: LawCitation,
  index: UsCodeIndex,
  table: Classification | undefined,
) {
  const rows: ChangeRow[] = [];
  const notices: string[] = [];
  if (!outsideEdition(law.law, index.release)) return { rows, notices };
  if (!table) return { rows, notices: [TABLE_UNAVAILABLE] };
  notices.push(coverageOf(table));
  if (law.scope) {
    notices.push(
      `The table does not identify divisions or titles. Ask for "${law.citation}" to see its classification rows.`,
    );
    return { rows, notices };
  }
  let missing = 0;
  for (const row of table.rows) {
    if (row.law !== law.law) continue;
    if (law.section !== undefined) {
      const parts = foldDashes(row.provision.split('"')[0] ?? '').replaceAll(/ *– */gu, '–');
      const sections = provisionSections(`§§ ${parts}`);
      if (!sections) {
        missing++;
        continue;
      }
      if (!sections.includes(`,${law.section.toLowerCase()},`)) continue;
    }
    rows.push(row);
  }
  if (missing)
    notices.push(
      `The table does not specify a readable law section for ${missing} omitted ${missing === 1 ? 'row' : 'rows'}.`,
    );
  if (rows.length)
    notices.push(
      `OLRC lists ${rows.length} classification ${rows.length === 1 ? 'row' : 'rows'} separately from references. The in, within and current_only filters apply to references alone.`,
    );
  return { rows, notices };
}

export function coverageOf(table: Classification): string {
  return `OLRC classification tables cover laws through ${formatLaw(table.through)}.`;
}

/** Page independently of references, using the same offset and limit. */
export function changePage(
  rows: ChangeRow[],
  index: UsCodeIndex,
  { limit, offset }: { limit: number; offset: number },
) {
  return rows.slice(offset, offset + limit).map((row) => change(index, row));
}

export function formatChanges(rows: Change[] | undefined): string[] {
  if (!rows?.length) return [];
  return [
    '**Changes outside this release point**',
    ...rows.map((row) => {
      const { citation, key, law, provision, action, statutesAtLarge } = row;
      return `- ${escapeMarkdownInline(citation)}${key ? ` (${code(key)})` : ''} · ${escapeMarkdownInline(action || 'amended')} · ${escapeMarkdownInline(law)}${provision ? `, § ${escapeMarkdownInline(provision)}` : ''} · ${escapeMarkdownInline(statutesAtLarge)}`;
    }),
    '',
  ];
}
