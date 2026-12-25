/**
 * @fileoverview What every list says about a unit of the Code, and how units and source text are
 * written in Markdown.
 * @module mcp-server/tools/shared/unit-summary
 */

import { z } from '@cyanheads/mcp-ts-core';
import { escapeMarkdownInline, markdown, markdownLink } from '@cyanheads/mcp-ts-core/utils';
import type { UnitSummary } from '../../../services/us-code/types.js';

/** Fields of a unit that rows and single provisions share. */
export const unitFields = {
  key: z
    .string()
    .describe(
      'Unique address of the unit. Every tool takes it, uscode_find_references only that of a section or subdivision.',
    ),
  kind: z
    .string()
    .describe(
      'OLRC’s element name: section, courtRule, reorganizationPlan, title, chapter, part, and others.',
    ),
  citation: z
    .string()
    .optional()
    .describe(
      'Citation form, for example 42 U.S.C. § 1983. Absent on hierarchy units other than titles and chapters.',
    ),
  heading: z.string().describe('Heading as printed.'),
  status: z
    .string()
    .describe(
      'current, or OLRC’s own value for a unit without live text: repealed, omitted, transferred, renumbered, vacant, reserved, unknown. current does not rule out a repeal, an end, an amendment, or an adjusted amount that the text does not show: OLRC tells of those in notes, mostly with topic prospectiveAmendment, and guidance of uscode_get_section names the ones it can tell by topic and heading.',
    ),
  sourceUrl: z
    .string()
    .optional()
    .describe('Official page on uscode.house.gov, which may show a newer release point.'),
};

/** Fields of a row in a list of units. */
export const unitRowFields = {
  ...unitFields,
  location: z.string().describe('Enclosing units joined with ›, title first. Empty for a title.'),
};

type UnitRow = z.infer<z.ZodObject<typeof unitRowFields>>;

export const labelField = () =>
  z
    .string()
    .optional()
    .describe('Printed number, for example CHAPTER 21 or § 1983. Absent on a unit without one.');

export const AncestorSchema = z
  .object({
    key: z.string().describe('Key of the enclosing unit.'),
    label: labelField(),
    heading: z.string().describe('Heading as printed.'),
  })
  .describe('An enclosing unit');

type Ancestor = z.infer<typeof AncestorSchema>;

export const NoteReferenceSchema = z.object({
  number: z
    .number()
    .int()
    .describe('Number of the note under its unit. Pass it in notes to uscode_get_section.'),
  topic: z.string().optional().describe('OLRC’s topic, for example amendments.'),
  heading: z.string().optional().describe('Heading as printed.'),
});

/** The shared fields of a unit, without what only the services use. */
export function toUnitRow({
  citation,
  heading,
  key,
  kind,
  location,
  sourceUrl,
  status,
}: UnitSummary): UnitRow {
  return {
    key,
    kind,
    ...(citation !== undefined && { citation }),
    heading,
    status,
    location,
    ...(sourceUrl !== undefined && { sourceUrl }),
  };
}

/* ------------------------------------ Markdown ------------------------------------ */

/** Source text byte for byte, in a block it cannot close. */
export function fenced(text: string): string {
  return markdown().codeBlock(text).build();
}

/**
 * A value to copy into another call. Escaping one would put a backslash before the `~` of a key. Words
 * of a caller can hold a line break, which a code span cannot, so those are escaped after all.
 */
export function code(value: string): string {
  return /[\r\n]/.test(value) ? escapeMarkdownInline(value) : markdown().inlineCode(value).build();
}

/** Guidance and notices hold calls to copy, so they are shown byte for byte as well. */
export function formatNotice(notice: string): string {
  return `**Notice**\n${fenced(notice)}`;
}

/** Name of a unit in a sentence: `42 U.S.C. ch. 21 (CIVIL RIGHTS)`. */
export function nameUnit({
  citation,
  heading,
  key,
}: Pick<UnitSummary, 'citation' | 'heading' | 'key'>): string {
  return `${citation ?? key} (${heading})`;
}

/** Units to choose among, by the keys to pass: `key (heading); key (heading)`. */
export function listKeys(units: readonly Pick<UnitSummary, 'heading' | 'key'>[]): string {
  return units.map(({ heading, key }) => `${key} (${heading})`).join('; ');
}

/** Key, kind, status, and link of a unit, in one line. */
export function formatUnitFacts({
  key,
  kind,
  sourceUrl,
  status,
}: Pick<UnitRow, 'key' | 'kind' | 'sourceUrl' | 'status'>): string {
  return [
    `Key ${code(key)}`,
    escapeMarkdownInline(kind),
    escapeMarkdownInline(status),
    ...(sourceUrl === undefined ? [] : [markdownLink('Official page', sourceUrl)]),
  ].join(' · ');
}

/** `42 U.S.C. § 1983: Civil action for deprivation of rights` */
export function formatUnitName({ citation, heading }: Pick<UnitRow, 'citation' | 'heading'>) {
  const name = escapeMarkdownInline(heading);
  return citation === undefined ? name : `${escapeMarkdownInline(citation)}: ${name}`;
}

/** Opening lines of a unit's row: name, facts, and place. */
export function formatUnitRow(unit: UnitRow): string[] {
  return [
    `### ${formatUnitName(unit)}`,
    formatUnitFacts(unit),
    ...(unit.location === '' ? [] : [`In ${escapeMarkdownInline(unit.location)}`]),
  ];
}

export function formatAncestor({ heading, key, label }: Ancestor): string {
  const name = label === undefined ? heading : `${label}: ${heading}`;
  return `${escapeMarkdownInline(name)} (${code(key)})`;
}

/** `note 3 · amendments · Amendments` */
export function formatNoteReference({
  heading,
  number,
  topic,
}: z.infer<typeof NoteReferenceSchema>): string {
  return [
    `note ${number}`,
    ...[topic, heading].flatMap((part) => (part === undefined ? [] : [escapeMarkdownInline(part)])),
  ].join(' · ');
}
