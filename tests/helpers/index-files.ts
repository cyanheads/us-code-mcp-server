/**
 * @fileoverview The files of an index directory as another process sees them, by name.
 * @module tests/helpers/index-files
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_VERSION } from '@/services/us-code/schema.js';

export const POINTER = `current-s${SCHEMA_VERSION}.json`;
export const LOCK = `build-s${SCHEMA_VERSION}.lock`;
export const PROGRESS = `progress-s${SCHEMA_VERSION}.json`;
export const REJECTION = `rejected-s${SCHEMA_VERSION}.json`;

export const indexFile = (releasePoint: string): string =>
  `uscode-s${SCHEMA_VERSION}-${releasePoint}.db`;
export const buildFile = (pid: number): string => `.build-s${SCHEMA_VERSION}-${pid}.db`;
export const downloadFile = (releasePoint: string): string => `download-${releasePoint}.zip.part`;
export const downloadState = (releasePoint: string): string => `download-${releasePoint}.zip.json`;

/** Names of the files in a directory, in order. */
export const filesIn = (directory: string): string[] => readdirSync(directory).sort();

export function readJson(directory: string, name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(directory, name), 'utf8')) as Record<string, unknown>;
}

/** Replaces fields of a JSON file. */
export function change(
  directory: string,
  name: string,
  fields: Readonly<Record<string, unknown>>,
): void {
  const value = { ...readJson(directory, name), ...fields };
  writeFileSync(join(directory, name), JSON.stringify(value));
}
