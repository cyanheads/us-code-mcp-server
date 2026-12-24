/**
 * @fileoverview Builds small index files with the real builder, out of the cut files or of titles
 * written in a test.
 * @module tests/helpers/uslm-index
 */

import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildIndex } from '@/services/us-code/index-builder.js';
import type { BuildResult, ReleaseInfo } from '@/services/us-code/types.js';
import { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { RELEASE_POINT, readFixture, type TitleSource, titleFile } from './uslm.js';
import { type PackedFile, zip } from './zip.js';

export const RELEASE: ReleaseInfo = {
  currentThrough: 'Public Law 119-162, except for Public Law 119-155',
  releasePoint: RELEASE_POINT,
};

/**
 * Names of the cut files: one for each title they are from. Folders hold other cuts of the same
 * titles, for tests that name them.
 */
export const FIXTURES: readonly string[] = readdirSync(
  new URL('../fixtures/uslm/', import.meta.url),
).filter((name) => name.endsWith('.xml'));

/** Name of a title file in OLRC's zip: `usc05A.xml` for `usc05a-acts-without-identifiers.xml`. */
function publishedName(fixture: string): string {
  const [, number = '', appendix = ''] = /(?:^|\/)usc(\d+)(a?)-/.exec(fixture) ?? [];
  return `usc${number}${appendix.toUpperCase()}.xml`;
}

/** The cut files as entries of a zip, last title first. */
export function packFixtures(names: readonly string[] = FIXTURES): PackedFile[] {
  return names
    .map((name) => ({ name: publishedName(name), content: readFixture(name) }))
    .toSorted((a, b) => (a.name < b.name ? 1 : -1));
}

/** Titles written in a test as entries of a zip. */
export function packTitles(titles: readonly TitleSource[]): PackedFile[] {
  return titles.map((title) => ({
    name: `usc${(title.number ?? '10').padStart(2, '0')}.xml`,
    content: titleFile(title),
  }));
}

export interface BuiltIndex {
  readonly index: UsCodeIndex;
  readonly path: string;
  readonly result: BuildResult;
}

let built = 0;

/** Paths for one build in a directory: where the archive is, and where the index goes. */
export function buildPaths(directory: string): {
  readonly outPath: string;
  readonly zipPath: string;
} {
  const name = join(directory, `index-${++built}`);
  return { outPath: `${name}.db`, zipPath: `${name}.zip` };
}

/** Builds an index and opens it. The caller closes it. */
export async function buildFrom(
  directory: string,
  files: readonly PackedFile[],
): Promise<BuiltIndex> {
  const { outPath, zipPath } = buildPaths(directory);
  writeFileSync(zipPath, zip(files));
  const result = await buildIndex({ outPath, release: RELEASE, zipPath });
  return { index: UsCodeIndex.open(outPath), path: outPath, result };
}

/** A section with a number and words, for a title written in a test. */
export function section(
  title: string,
  number: string,
  words: string,
  { heading = 'Heading', rest = '' }: { readonly heading?: string; readonly rest?: string } = {},
): string {
  return `<section identifier="/us/usc/t${title}/s${number}"><num value="${number}">\u{a7} ${number}.</num><heading> ${heading}</heading><content>${words}</content>${rest}</section>`;
}

/** A repealed placeholder section, for a title written in a test. */
export function placeholder(identifier: string): string {
  return `<section status="repealed" identifier="${identifier}"><num value="x">[\u{a7}\u{a7} x.</num><heading> Repealed]</heading></section>`;
}
