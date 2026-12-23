/**
 * @fileoverview A stand-in for the build: writes a small file that opens as an index, and says that
 * it holds the whole Code.
 * @module tests/helpers/index-build
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { RunBuild } from '@/services/us-code/build-in-worker.js';
import { SCHEMA_VERSION, TABLES } from '@/services/us-code/schema.js';
import type { BuildResult, ReleaseInfo } from '@/services/us-code/types.js';

/** Title files of the published zip: 1 to 52, 54, and five appendices, spelled as OLRC does. */
const TITLE_FILES = [
  ...Array.from({ length: 52 }, (_, index) => `usc${String(index + 1).padStart(2, '0')}.xml`),
  'usc54.xml',
  'usc05A.xml',
  'usc11a.xml',
  'usc18a.xml',
  'usc28a.xml',
  'usc50A.xml',
];

/** Counts near those of a real build. */
export const WHOLE_CODE: BuildResult = {
  files: TITLE_FILES,
  linkedReferences: 300_000,
  names: 7000,
  notes: 200_000,
  sections: 60_000,
  units: 70_000,
  wordingReferences: 50_000,
};

/** Writes a file that `UsCodeIndex.open` accepts, with the real tables and no units. */
export function writeIndex(path: string, { currentThrough, releasePoint }: ReleaseInfo): void {
  using db = new DatabaseSync(path);
  db.exec(TABLES);
  const insert = db.prepare('INSERT INTO meta VALUES (?, ?)');
  insert.run('schema_version', String(SCHEMA_VERSION));
  insert.run('release_point', releasePoint);
  insert.run('current_through', currentThrough);
  insert.run('built_at', new Date().toISOString());
  insert.run('note_topics', '[]');
}

/** Builds that a test watches, stops halfway, or lets fail. */
export class FakeBuild {
  /** Thrown once a file is there, as a failure in the middle of a build is. */
  failure: unknown;
  /** What the build says it holds, where that is not the whole Code. */
  result: Partial<BuildResult> = {};
  /** Writes the index file. */
  write: typeof writeIndex = writeIndex;
  readonly releases: ReleaseInfo[] = [];
  /** The zip that each build was given. */
  readonly zips: Uint8Array[] = [];
  #held: PromiseWithResolvers<void> | undefined;
  #report: ((done: number, total: number) => void) | undefined;

  /** Whether a build has begun that `hold()` keeps from ending. */
  get isHolding(): boolean {
    return this.#report !== undefined;
  }

  /** Keeps the coming builds from ending until `finish()`. */
  hold(): void {
    this.#held = Promise.withResolvers<void>();
  }

  finish(): void {
    this.#held?.resolve();
    this.#held = undefined;
  }

  /** Makes the held build say how far it is. */
  report(done: number, total: number): void {
    this.#report?.(done, total);
  }

  readonly run: RunBuild = async ({ onProgress, outPath, release, zipPath }, signal) => {
    this.releases.push(release);
    this.zips.push(new Uint8Array(readFileSync(zipPath)));
    writeFileSync(`${outPath}-journal`, '');
    this.write(outPath, release);
    if (this.#held) {
      this.#report = (done, total) => onProgress?.({ done, total });
      const { promise, reject } = Promise.withResolvers<void>();
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      try {
        await Promise.race([this.#held.promise, promise]);
      } finally {
        this.#report = undefined;
      }
    }
    if (this.failure !== undefined) throw this.failure;
    return { ...WHOLE_CODE, ...this.result };
  };
}
