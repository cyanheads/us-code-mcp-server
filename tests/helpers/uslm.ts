/**
 * @fileoverview Reads USLM the way the index builder does: through the real reader, from the cut
 * files in `tests/fixtures/uslm/` or from a few elements written in a test.
 * @module tests/helpers/uslm
 */

import { readFileSync } from 'node:fs';
import { type RenderedText, renderText } from '@/services/us-code/uslm/render-text.js';
import {
  type UslmFileMeta,
  UslmReader,
  type UslmUnit,
} from '@/services/us-code/uslm/uslm-reader.js';

/** Release point that every cut file names. */
export const RELEASE_POINT = '119-162not155';

/** Source of a file cut from the Code. */
export function readFixture(name: string): string {
  return readFileSync(new URL(`../fixtures/uslm/${name}`, import.meta.url), 'utf8');
}

export interface ReadOptions {
  /** Characters handed to the parser at a time. The whole file when absent. */
  readonly chunkLength?: number;
  readonly lastId?: number;
}

export interface ReadFile {
  readonly lastId: number;
  readonly meta: UslmFileMeta;
  /** In the order the reader hands them over: a unit after the units inside it. */
  readonly units: readonly UslmUnit[];
}

/** Every unit of a file. */
export function readUnits(xml: string, { chunkLength, lastId = 0 }: ReadOptions = {}): ReadFile {
  const units: UslmUnit[] = [];
  const reader = new UslmReader((unit) => units.push(unit), lastId);
  const step = chunkLength ?? xml.length;
  for (let at = 0; at < xml.length; at += step) reader.write(xml.slice(at, at + step));
  const meta = reader.end();
  return { lastId: reader.lastId, meta, units };
}

/** The unit with an identifier, or the nth in document order when several share it. */
export function findUnit(units: readonly UslmUnit[], identifier: string, nth = 1): UslmUnit {
  const unit = units
    .filter((candidate) => candidate.identifier === identifier)
    .sort((a, b) => a.id - b.id)[nth - 1];
  if (!unit) throw new Error(`The file holds no unit ${nth} at ${identifier}`);
  return unit;
}

/** A unit of a cut file. */
export function fixtureUnit(name: string, identifier: string, nth?: number): UslmUnit {
  return findUnit(readUnits(readFixture(name)).units, identifier, nth);
}

/** What a title file says about itself, and its content. */
export interface TitleSource {
  readonly content: string;
  readonly number?: string;
  readonly positiveLaw?: boolean;
  readonly releasePoint?: string;
}

/** A whole title file around elements written in a test. */
export function titleFile({
  content,
  number = '10',
  positiveLaw = true,
  releasePoint = RELEASE_POINT,
}: TitleSource): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<uscDoc xmlns="http://xml.house.gov/schemas/uslm/1.0" identifier="/us/usc/t${number}">
<meta><docNumber>${number}</docNumber><docPublicationName>Online@${releasePoint}</docPublicationName><property role="is-positive-law">${positiveLaw ? 'yes' : 'no'}</property></meta>
<main><title identifier="/us/usc/t${number}"><num value="${number}">Title ${number}—</num><heading>TITLE ${number}</heading>${content}</title></main>
</uscDoc>`;
}

/** Identifier of the section that {@link writtenSection} makes. */
export const WRITTEN_SECTION = '/us/usc/t10/s1';

/** A section around elements written in a test. */
export function writtenSection(content: string): UslmUnit {
  const section = `<section identifier="${WRITTEN_SECTION}"><num value="1">§ 1.</num><heading> Heading</heading>${content}</section>`;
  return findUnit(readUnits(titleFile({ content: section })).units, WRITTEN_SECTION);
}

/** Text of a unit with everything the index builder asks for. */
export function renderUnit(unit: UslmUnit): RenderedText {
  return renderText(unit.body, {
    ...(unit.identifier && { base: unit.identifier }),
    footnotesFrom: [unit.number, unit.heading].filter((element) => element !== undefined),
  });
}

/** Text of a few elements inside a section. */
export function renderWritten(content: string): string {
  return renderUnit(writtenSection(content)).text;
}
