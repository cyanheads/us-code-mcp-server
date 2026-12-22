/**
 * @fileoverview A directory of its own for the files one test file writes.
 * @module tests/helpers/temporary-directory
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';

/** Makes an empty directory that is removed after the last test of the file or block. */
export function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'us-code-test-'));
  afterAll(() => rmSync(directory, { force: true, recursive: true }));
  return directory;
}
