/**
 * @fileoverview Tests for the build in a worker thread. The thread is a real one that runs the real
 * worker over small zips. It only gets a loader, since nothing is compiled here.
 * @module tests/services/us-code/build-in-worker.test
 */

import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { WorkerOptions } from 'node:worker_threads';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildInWorker } from '@/services/us-code/build-in-worker.js';
import type { BuildOptions } from '@/services/us-code/index-builder.js';
import { toIndexProblem } from '@/services/us-code/index-problem.js';
import type { BuildProgress } from '@/services/us-code/types.js';
import { UsCodeIndex } from '@/services/us-code/us-code-index.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { RELEASE_POINT, titleFile } from '../../helpers/uslm.js';
import { damage, zip } from '../../helpers/zip.js';

/** Threads that the code under test started, and whether each has ended. */
const threads = vi.hoisted(() => [] as { hasEnded: boolean }[]);
/** What a thread runs in place of the worker, when a test needs one that breaks. */
const replacement = vi.hoisted(() => ({ file: undefined as URL | undefined }));

vi.mock('node:worker_threads', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:worker_threads')>();
  const loader = new URL('../../helpers/typescript-worker.mjs', import.meta.url).href;
  class Worker extends original.Worker {
    constructor(file: URL, options: WorkerOptions) {
      super(replacement.file ?? file, { ...options, execArgv: ['--import', loader] });
      const thread = { hasEnded: false };
      threads.push(thread);
      this.on('exit', () => {
        thread.hasEnded = true;
      });
    }
  }
  return { ...original, Worker };
});

const root = temporaryDirectory();
let made = 0;
let path: string;
const release = {
  releasePoint: RELEASE_POINT,
  currentThrough: 'Public Law 119-162, except for Public Law 119-155',
};
const never = new AbortController().signal;

const sections = (title: string, count: number, text = 'Text.'): string =>
  Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return `<section identifier="/us/usc/t${title}/s${number}"><num value="${number}">§ ${number}.</num><heading> Heading ${number}</heading><content><p>${text}</p></content></section>`;
  }).join('');

function writeZip(titles: Readonly<Record<string, string>>): Buffer {
  const archive = zip(
    Object.entries(titles).map(([number, content]) => ({
      name: `usc${number.padStart(2, '0')}.xml`,
      content: titleFile({ content, number }),
    })),
  );
  writeFileSync(join(path, 'all.zip'), archive);
  return archive;
}

const optionsFor = (outPath = join(path, 'index.db')): BuildOptions => ({
  outPath,
  release,
  zipPath: join(path, 'all.zip'),
});

/** The error of a build that must fail. */
async function failureOf(options: BuildOptions): Promise<unknown> {
  try {
    await buildInWorker(options, never);
  } catch (error) {
    return error;
  }
  throw new Error('The build did not fail.');
}

beforeEach(() => {
  threads.length = 0;
  replacement.file = undefined;
  path = join(root, String(++made));
  mkdirSync(path);
});

describe('a build that succeeds', () => {
  it('reports each file, returns the counts, and leaves an index that can be read', async () => {
    writeZip({
      '10': sections('10', 3),
      '1': sections('1', 2, 'See <ref href="/us/usc/t10/s3">section 3 of title 10</ref>.'),
    });
    const progress: BuildProgress[] = [];
    const result = await buildInWorker(
      { ...optionsFor(), onProgress: (step) => progress.push(step) },
      never,
    );
    expect(progress).toEqual([
      { done: 0, total: 2 },
      { done: 1, total: 2 },
      { done: 2, total: 2 },
    ]);
    expect(result).toMatchObject({
      files: ['usc01.xml', 'usc10.xml'],
      linkedReferences: 2,
      sections: 5,
    });
    // Published right after this, so nothing may be writing to it any more.
    const index = UsCodeIndex.open(join(path, 'index.db'));
    expect(index.release).toEqual(release);
    expect(index.unitsByIdentifier('/us/usc/t10/s3')).toHaveLength(1);
    index.close();
    expect(readdirSync(path).sort()).toEqual(['all.zip', 'index.db']);
  });

  it('works without anyone listening to its progress', async () => {
    writeZip({ '1': sections('1', 1) });
    await expect(buildInWorker(optionsFor(), never)).resolves.toMatchObject({ sections: 1 });
  });
});

describe('a build that fails', () => {
  it('for a missing zip keeps the code of the system', async () => {
    const error = await failureOf(optionsFor());
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: 'ENOENT' });
    expect((error as Error).stack).toContain('zip-reader');
  });

  it('for a file that cannot be made keeps the code of SQLite, which names the cause', async () => {
    writeZip({ '1': sections('1', 1) });
    const error = await failureOf(optionsFor(join(path, 'missing', 'index.db')));
    // SQLITE_CANTOPEN
    expect((error as { errcode: number }).errcode & 0xff).toBe(14);
    expect(toIndexProblem(error)).toMatchObject({ code: 'directory_unwritable', cause: error });
  });

  it('for a damaged zip keeps the name and the words of the error', async () => {
    const archive = writeZip({ '1': sections('1', 1) });
    writeFileSync(join(path, 'all.zip'), archive.subarray(0, archive.length - 30));
    const error = await failureOf(optionsFor());
    expect(error).toMatchObject({
      name: 'ZipError',
      message: 'Not a complete zip archive: it has no end record.',
    });
    expect(toIndexProblem(error)).toMatchObject({ code: 'checks_failed' });
  });

  it('for a file whose content does not match its checksum is a failed check', async () => {
    const archive = writeZip({ '1': sections('1', 50) });
    writeFileSync(join(path, 'all.zip'), damage(archive, 200));
    expect(toIndexProblem(await failureOf(optionsFor()))).toMatchObject({ code: 'checks_failed' });
  });

  it('for another release point than the one asked for is a failed check', async () => {
    writeZip({ '1': sections('1', 1) });
    const options = { ...optionsFor(), release: { ...release, releasePoint: '119-163' } };
    const error = await failureOf(options);
    expect(error).toMatchObject({ name: 'IndexBuildError' });
    expect(toIndexProblem(error)).toMatchObject({ code: 'checks_failed' });
  });
});

describe('a build whose thread ends early', () => {
  it.each([
    ['ends without a word', 'process.exit(3);'],
    ['meets an error outside the build', 'setImmediate(() => { throw new Error("lost"); });'],
    ['cannot be loaded', 'import "./missing-module.js";'],
  ])('because it %s says nothing against the files it read', async (_, script) => {
    const file = join(path, 'thread.mjs');
    writeFileSync(file, script);
    replacement.file = pathToFileURL(file);
    const error = await failureOf(optionsFor());
    expect(error).toMatchObject({
      name: 'IndexProblem',
      code: 'build_stopped',
      message: 'The build of the index stopped early (it needs about 400 MB of memory).',
    });
    expect((error as Error).cause).toBeInstanceOf(Error);
  });
});

describe('a build that is stopped', () => {
  it('ends its thread before it says so, with the reason of the caller', async () => {
    writeZip(
      Object.fromEntries(
        Array.from({ length: 40 }, (_, index) => [`${index + 1}`, sections(`${index + 1}`, 200)]),
      ),
    );
    const caller = new AbortController();
    const reason = new Error('The server is stopping.');
    const building = buildInWorker(
      { ...optionsFor(), onProgress: () => caller.abort(reason) },
      caller.signal,
    );
    await expect(building).rejects.toBe(reason);
    expect(threads).toEqual([{ hasEnded: true }]);
  });

  it('starts no thread when the caller had stopped before', async () => {
    writeZip({ '1': sections('1', 1) });
    const reason = new Error('The server is stopping.');
    await expect(buildInWorker(optionsFor(), AbortSignal.abort(reason))).rejects.toBe(reason);
    expect(threads).toEqual([]);
    expect(readdirSync(path)).toEqual(['all.zip']);
  });
});
