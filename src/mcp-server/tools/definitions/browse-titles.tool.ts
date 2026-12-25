/**
 * @fileoverview Lists the titles of the Code, or what stands directly under one unit.
 * @module mcp-server/tools/definitions/browse-titles.tool
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { getIndexManager } from '../../../services/us-code/index-manager.js';
import type { UnitSummary } from '../../../services/us-code/types.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';
import { PROVISION_KINDS } from '../../../services/us-code/uslm/uslm-node.js';
import {
  clampLimit,
  endPage,
  formatNextOffset,
  limitField,
  nextOffsetField,
  offsetField,
} from '../shared/limits.js';
import { formatRelease, ReleaseSchema, releaseOf, staleNotices } from '../shared/release.js';
import { findUnits, given, type NamedUnit } from '../shared/scope.js';
import {
  AncestorSchema,
  formatAncestor,
  formatNotice,
  formatUnitFacts,
  formatUnitName,
  labelField,
  listKeys,
  toUnitRow,
  unitRowFields,
} from '../shared/unit-summary.js';

const DEFAULT_ROWS = 100;
const MAX_ROWS = 500;

const browsedFields = {
  ...unitRowFields,
  label: labelField(),
  noteCount: z
    .number()
    .int()
    .describe('Notes directly under the unit, which uscode_get_section returns by its key.'),
  positiveLaw: z
    .boolean()
    .optional()
    .describe(
      'On titles and appendices: whether the title has been enacted as law. False on a numbered title means the text is prima facie evidence of the law (1 U.S.C. 204). Always false on an appendix, whose court rules and plans have their own authority.',
    ),
};

type Browsed = z.infer<z.ZodObject<typeof browsedFields>>;

function toBrowsed(unit: UnitSummary): Browsed {
  return {
    ...toUnitRow(unit),
    ...(unit.label !== undefined && { label: unit.label }),
    noteCount: unit.noteCount,
    ...(unit.ancestors.length === 0 && { positiveLaw: unit.positiveLaw }),
  };
}

/** What `unit` leads to: the unit to list, and what to say about the choice. */
interface Choice {
  readonly notices: readonly string[];
  readonly unit: NamedUnit;
}

/** Of units that share a number or a name, the first that is current. */
function choose(input: string, units: readonly NamedUnit[]): Choice | undefined {
  const unit = units.find((candidate) => candidate.unit.status === 'current') ?? units[0];
  if (!unit) return;
  const others = units
    .filter((other) => other !== unit)
    .map(({ subdivision, unit }) => ({
      heading: unit.heading,
      key: subdivision?.key ?? unit.key,
    }));
  const notices =
    others.length > 0
      ? [
          `"${input}" names ${units.length} units. This is ${unit.unit.key} (${unit.unit.heading}). Pass a key for another: ${listKeys(others)}.`,
        ]
      : [];
  return { notices, unit };
}

/** What to do with a unit that holds no others. */
function leafNotice(index: UsCodeIndex, { subdivision, unit }: NamedUnit): string {
  const key = subdivision?.key ?? unit.key;
  if (PROVISION_KINDS.has(unit.kind) || index.text(unit.id) !== '') {
    return `This is a single provision. Call uscode_get_section with ${key} to read it.`;
  }
  return index.notes(unit.id).length > 0
    ? `Nothing is printed under this unit but notes. Call uscode_get_section with ${key} to list them.`
    : 'Nothing is printed under this unit.';
}

/** Name, facts, and counts of a unit. */
function formatBrowsed(unit: Browsed): readonly [name: string, facts: string] {
  const name = formatUnitName(unit);
  return [
    unit.label === undefined ? name : `${escapeMarkdownInline(unit.label)} · ${name}`,
    [
      formatUnitFacts(unit),
      ...(unit.positiveLaw === undefined ? [] : [`positive law: ${unit.positiveLaw}`]),
      `notes: ${unit.noteCount}`,
    ].join(' · '),
  ];
}

export const browseTitlesTool = tool('uscode_browse_titles', {
  title: 'uscode_browse_titles',
  description:
    'List the titles and appendices of the United States Code, or the next level down inside one: subtitles, chapters, subchapters, parts, and sections, with headings and status. With no unit, returns every title with its positive-law status and section count, plus the state of the index. unit takes "Title 42", "42 U.S.C. ch. 21", "Fed. R. Evid.", or a key from an earlier answer.',
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },

  input: z.object({
    unit: z
      .string()
      .optional()
      .describe(
        'Unit to look into: a title ("Title 42", "42", "18a" for the title 18 appendix), a chapter or a unit below it ("42 U.S.C. ch. 21", "42 U.S.C. ch. 21, subch. VI"), a set of court rules ("Fed. R. Evid."), or a key. A chapter needs its title. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy. Omit to list the titles.',
      ),
    limit: limitField(DEFAULT_ROWS, MAX_ROWS),
    offset: offsetField(),
  }),

  output: z.object({
    release: ReleaseSchema,
    unit: z
      .object(browsedFields)
      .optional()
      .describe('Unit looked into. Absent in the list of titles.'),
    ancestors: z
      .array(AncestorSchema)
      .describe('Units that enclose it, title first. Empty for a title.'),
    children: z
      .array(
        z
          .object({
            ...browsedFields,
            sectionCount: z
              .number()
              .int()
              .describe(
                'Sections, rules, and plans beneath, placeholders included. 0 for one of those itself.',
              ),
          })
          .describe('A unit directly under it'),
      )
      .describe('Titles, or units directly under the unit, in the order of the Code.'),
    nextOffset: nextOffsetField(),
    index: z
      .object({
        builtAt: z.string().describe('When the index was built, ISO 8601.'),
        lastCheckedAt: z
          .string()
          .describe('When OLRC was last seen to offer nothing newer, ISO 8601.'),
        lastProblem: z
          .string()
          .optional()
          .describe('Why the last check for a newer release point failed. Absent when it did not.'),
      })
      .optional()
      .describe('State of the local index. Only in the list of titles.'),
  }),

  enrichment: {
    totalCount: z.number().int().describe('Units at this level, on all pages.'),
    notice: z.string().optional().describe('What the list leaves out, or what to call next.'),
  },
  enrichmentTrailer: { notice: { render: (notice) => formatNotice(notice ?? '') } },

  errors: [
    {
      reason: 'unit_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'unit names nothing in the Code',
      recovery:
        'Name the title with a chapter ("42 U.S.C. ch. 21"), or call uscode_browse_titles with no unit to list titles and their keys. Court rules are in appendix titles: 28a civil, appellate, and evidence, 18a criminal, 11a bankruptcy.',
    },
    {
      reason: 'limit_too_large',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Above the cap with clamping off',
      recovery: 'Ask for 500 rows or fewer and continue with offset.',
      thrownBy: 'service',
    },
    {
      reason: 'index_building',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'The index is being downloaded or built, for the first time or because the one before was damaged or lost',
      retryable: true,
      recovery:
        'Call the same tool again with the same arguments. Each call waits up to 25 seconds for the index to finish.',
      thrownBy: 'service',
    },
    {
      reason: 'index_unavailable',
      code: JsonRpcErrorCode.ServiceUnavailable,
      when: 'No index can be read: the last attempt to build one failed, or the file could not be read',
      retryable: true,
      recovery:
        'Call the same tool again in one minute to start another attempt. If it repeats, report the message to whoever runs the server.',
      thrownBy: 'service',
    },
  ],

  async handler({ limit, offset, unit: unitInput }, ctx) {
    const page = { cap: MAX_ROWS, limit, offset };
    const rows = clampLimit(page, 'uscode_browse_titles', ctx);
    const manager = getIndexManager();
    const index = await manager.acquire(ctx.signal);
    const input = given(unitInput);

    let choice: Choice | undefined;
    if (input !== undefined) {
      const { guidance, units } = findUnits(input, index);
      choice = choose(input, units);
      if (!choice) {
        const why = guidance === undefined ? '' : ` ${guidance}`;
        throw ctx.fail('unit_not_found', `"${input}" names no single unit of the Code.${why}`);
      }
    }

    const parent = choice && index.summary(choice.unit.unit.id);
    const titles = parent ? [] : index.titles();
    const total = parent ? index.childCount(parent.id) : titles.length;
    const children = parent
      ? index.childPage(parent.id, { limit: rows, offset })
      : titles.slice(offset, offset + rows);

    const { nextOffset, notices } = endPage(page, children.length, total);
    const all = [
      ...staleNotices(),
      ...notices,
      ...(choice?.notices ?? ['Title 53 is reserved and is not listed.']),
      ...(choice && total === 0 ? [leafNotice(index, choice.unit)] : []),
    ];
    ctx.enrich.total(total);
    if (all.length > 0) ctx.enrich.notice(all.join(' '));

    const { builtAt, lastCheckedAt, lastProblem } = manager.status();
    return {
      release: releaseOf(index.release),
      ...(parent && { unit: toBrowsed(parent) }),
      ancestors: (parent?.ancestors ?? []).map((ancestor) => ({ ...ancestor })),
      children: children.map((child) => ({
        ...toBrowsed(child),
        sectionCount: child.sectionCount,
      })),
      ...(nextOffset !== undefined && { nextOffset }),
      ...(!parent && {
        index: { builtAt, lastCheckedAt, ...(lastProblem !== undefined && { lastProblem }) },
      }),
    };
  },

  format: ({ ancestors, children, index, nextOffset, release, unit }) => {
    const lines: string[] = [];
    if (unit) {
      const [name, facts] = formatBrowsed(unit);
      lines.push(`## ${name}`, facts);
      if (unit.location !== '') lines.push(`In ${escapeMarkdownInline(unit.location)}`);
      lines.push('');
    }
    if (ancestors.length > 0) {
      lines.push('Enclosing units:', ...ancestors.map((unit) => `- ${formatAncestor(unit)}`), '');
    }
    for (const child of children) {
      const [name, facts] = formatBrowsed(child);
      const place = child.location === '' ? '' : ` · in ${escapeMarkdownInline(child.location)}`;
      lines.push(`- ${name}`, `  ${facts} · sections: ${child.sectionCount}${place}`);
    }
    if (children.length > 0) lines.push('');
    lines.push(...formatNextOffset(nextOffset));
    if (index) {
      const problem =
        index.lastProblem === undefined
          ? ''
          : ` Last problem: ${escapeMarkdownInline(index.lastProblem)}`;
      lines.push(
        `Index built ${escapeMarkdownInline(index.builtAt)}, last checked ${escapeMarkdownInline(index.lastCheckedAt)}.${problem}`,
        '',
      );
    }
    lines.push(formatRelease(release));
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
