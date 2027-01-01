/**
 * @fileoverview Puts an index of a few titles where the tools find it: the real builder writes it,
 * and a real manager serves it from a directory of its own. Its requests are never answered.
 * @module tests/helpers/served-index
 */

import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll } from 'vitest';
import { IndexDirectory, type IndexPointer } from '@/services/us-code/index-directory.js';
import { initIndexManager } from '@/services/us-code/index-manager.js';
import type { OlrcTables } from '@/services/us-code/olrc-tables.js';
import { indexFile, POINTER } from './index-files.js';
import { temporaryDirectory } from './temporary-directory.js';
import { buildFrom, RELEASE } from './uslm-index.js';
import type { PackedFile } from './zip.js';

/** An answer that never comes. It ends as a real request does once its signal aborts. */
export const neverAnswers: typeof globalThis.fetch = (_input, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
  });

/** Builds an index and makes it the published one of a directory. */
export async function publishIndex(
  directory: string,
  files: readonly PackedFile[],
  fields: Partial<IndexPointer> = {},
): Promise<IndexPointer> {
  const { index, path, result } = await buildFrom(directory, files);
  const { builtAt } = index;
  index.close();
  const file = indexFile(RELEASE.releasePoint);
  renameSync(path, join(directory, file));
  const pointer: IndexPointer = {
    file,
    ...RELEASE,
    builtAt,
    checkedAt: new Date().toISOString(),
    linkedRefs: result.linkedReferences,
    sections: result.sections,
    ...fields,
  };
  writeFileSync(join(directory, POINTER), JSON.stringify(pointer));
  return pointer;
}

/** Serves an index to every tool during the tests of a file or a block. */
export function serveIndex(
  files: () => readonly PackedFile[],
  fields: Partial<IndexPointer> = {},
  tables: Pick<OlrcTables, 'popular' | 'classification'> = {},
): void {
  const directory = temporaryDirectory();
  beforeAll(async () => {
    const { releasePoint, checkedAt } = await publishIndex(directory, files(), fields);
    new IndexDirectory(directory).writeTables({
      releasePoint,
      checkedAt,
      classification: { through: '119-162', rows: [] },
      popular: { releasePoint, entries: [] },
      ...tables,
    });
    const manager = initIndexManager({
      directory,
      fetch: neverAnswers,
      refreshHours: 0,
      version: '0.0.0',
    });
    manager.start();
    return () => manager.stop();
  });
}
