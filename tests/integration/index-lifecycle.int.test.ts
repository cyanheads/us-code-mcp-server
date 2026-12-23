/**
 * @fileoverview The life of the index in real processes, under Node and Bun: the compiled worker
 * builds a small zip, two processes share a directory, one is killed while it builds, and one is
 * stopped. The sources are compiled for the test, so `dist/` need not be there or up to date.
 * uscode.house.gov is a server on the loopback interface.
 *
 * The small zip leaves out what only the whole Code shows: that a real build passes the least counts
 * of the publication checks, and what a build of 109 MB takes.
 * @module tests/integration/index-lifecycle.int.test
 */

import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, statSync, symlinkSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { damageRest } from '../helpers/index-damage.js';
import {
  buildFile,
  downloadFile,
  downloadState,
  filesIn,
  indexFile,
  LOCK,
  POINTER,
  REJECTION,
  readJson,
} from '../helpers/index-files.js';
import type { IndexProcessEvent } from '../helpers/index-process.js';
import { FakeOlrc, HeldZip, POINT, readPage } from '../helpers/olrc.js';
import { until } from '../helpers/real-io.js';
import { Lines, programs, RUNTIMES, type Runtime } from '../helpers/server-process.js';
import { temporaryDirectory } from '../helpers/temporary-directory.js';
import { titleFile } from '../helpers/uslm.js';
import { zip } from '../helpers/zip.js';

const repository = fileURLToPath(new URL('../..', import.meta.url));
const helper = (name: string) => join(repository, 'tests/helpers', name);

const isAnyMissing = RUNTIMES.some(({ isMissing }) => isMissing);

/** Sections of each title of the small zip. */
const SECTIONS = { '01': 2, '10': 500, '42': 500 };
/** Enough that a build is still going long after it was told to stop. */
const MANY_SECTIONS = { '01': 2, '10': 20_000, '42': 20_000 };

const root = temporaryDirectory();
const compiled = join(root, 'dist');
let made = 0;
let directory: string;
let olrc: FakeOlrc;
let server: Server;
let processes: ChildProcessWithoutNullStreams[];

function zipOf(sections: Readonly<Record<string, number>>): Uint8Array<ArrayBuffer> {
  const files = Object.entries(sections).map(([number, count]) => {
    const title = String(Number(number));
    const content = Array.from({ length: count }, (_, index) => {
      const section = index + 1;
      return `<section identifier="/us/usc/t${title}/s${section}"><num value="${section}">§ ${section}.</num><heading> Heading ${section} of title ${title}</heading><content><p>See <ref href="/us/usc/t1/s1">section 1 of title 1</ref>.</p></content></section>`;
    }).join('');
    return { name: `usc${number}.xml`, content: titleFile({ content, number: title }) };
  });
  return new Uint8Array(zip(files));
}

/** A page that lists the titles of the small zip and no others. */
function smallPage(): string {
  const link = (name: string) =>
    `<a href="download/releasepoints/us/pl/119/162not155/xml_usc${name}@${POINT}.zip">[XML]</a>`;
  return ['All', ...Object.keys(SECTIONS)].map(link).join('\n');
}

const smallZip = zipOf(SECTIONS);

function run(
  runtime: Runtime,
  script: readonly string[],
  env: Readonly<Record<string, string>> = {},
): ChildProcessWithoutNullStreams {
  const preload = runtime === 'bun' ? '--preload' : '--import';
  const child = spawn(
    programs[runtime] as string,
    [preload, helper('loopback-fetch.mjs'), ...script],
    {
      env: {
        ...process.env,
        LOGS_DIR: join(root, 'logs'),
        // Not that of the test runner, in which the server logs nothing.
        NODE_ENV: 'production',
        OLRC_ORIGIN: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        ...env,
      },
    },
  );
  processes.push(child);
  return child;
}

/** A process of `tests/helpers/index-process.ts`. */
class IndexProcess {
  readonly child: ChildProcessWithoutNullStreams;
  readonly #lines: Lines;

  constructor(runtime: Runtime, mode?: 'hold') {
    const args = [helper('index-process.ts'), compiled, directory, ...(mode ? [mode] : [])];
    this.child = run(runtime, args);
    this.#lines = new Lines(this.child.stdout);
  }

  get events(): string[] {
    return this.#lines.all.map((line) => (JSON.parse(line) as IndexProcessEvent).event);
  }

  event<Name extends IndexProcessEvent['event']>(
    name: Name,
  ): Promise<Extract<IndexProcessEvent, { event: Name }>> {
    return this.#lines.find((line) => {
      const said = JSON.parse(line) as IndexProcessEvent;
      return said.event === name
        ? (said as Extract<IndexProcessEvent, { event: Name }>)
        : undefined;
    });
  }

  /** Has the process read a section, and waits for what it says next. */
  async read(identifier: string): Promise<IndexProcessEvent> {
    const before = this.#lines.all.length;
    this.child.stdin.write(`${identifier}\n`);
    const isAnswer = (line: string) => /"event":"(?:served|failed)"/.test(line);
    await until(() => this.#lines.all.slice(before).some(isAnswer));
    return JSON.parse(this.#lines.all.slice(before).find(isAnswer) as string) as IndexProcessEvent;
  }

  /** Has the process stop its manager. Nothing else ends it. */
  async stop(): Promise<number | null> {
    const exit = once(this.child, 'exit');
    this.child.stdin.end();
    const [code] = (await exit) as [number | null];
    return code;
  }
}

beforeAll(() => {
  // What the server finds beside `dist/` once it is installed.
  for (const name of ['node_modules', 'package.json', 'skills']) {
    const original = join(repository, name);
    if (existsSync(original)) symlinkSync(original, join(root, name));
  }
  // Types are checked elsewhere. This only has to turn the sources into what ships.
  const options = ['--noCheck', '--incremental', 'false', '--outDir', compiled];
  execFileSync(
    join(repository, 'node_modules/.bin/tsc'),
    ['-p', 'tsconfig.build.json', ...options],
    {
      cwd: repository,
    },
  );
}, 60_000);

beforeEach(async () => {
  directory = join(root, String(++made));
  mkdirSync(directory);
  olrc = new FakeOlrc();
  olrc.page = smallPage();
  olrc.zip = smallZip;
  processes = [];
  server = createServer(async (request, response) => {
    const answer = await olrc.fetch(`https://uscode.house.gov${request.url}`, {
      headers: request.headers as Record<string, string>,
    });
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    try {
      for await (const piece of answer.body ?? []) {
        await new Promise<void>((resolve) => response.write(piece, () => resolve()));
      }
      response.end();
    } catch {
      response.destroy();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});
afterEach(async () => {
  for (const child of processes) child.kill('SIGKILL');
  server.closeAllConnections();
  server.close();
  await once(server, 'close');
});

describe.each(RUNTIMES)('under $runtime', ({ isMissing, runtime }) => {
  it.skipIf(isMissing)('the worker builds an index that the process serves', async () => {
    const process = new IndexProcess(runtime);
    const { result } = await process.event('built');
    expect(result).toMatchObject({
      files: ['usc01.xml', 'usc10.xml', 'usc42.xml'],
      linkedReferences: 1002,
      sections: 1002,
    });
    expect(await process.event('served')).toEqual({
      event: 'served',
      heading: 'Heading 1 of title 10',
      releasePoint: POINT,
    });
    expect(await process.stop()).toBe(0);
    expect(filesIn(directory)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });

  it.skipIf(isMissing)('a download whose connection breaks goes on from there', async () => {
    const held = new HeldZip();
    olrc.zipFaults.push(held);
    const process = new IndexProcess(runtime);
    await held.send(2000);
    // `fetch` drops what it has received and not handed on when the connection breaks.
    const partial = join(directory, downloadFile(POINT));
    await until(() => existsSync(partial) && statSync(partial).size === 2000);
    held.cut();
    await process.event('served');
    expect(olrc.zipRequests.map(({ headers }) => headers.range)).toEqual([
      undefined,
      'bytes=2000-',
    ]);
  });

  it.skipIf(isMissing)(
    'stopping during a build ends it, and the next start goes on from the zip',
    async () => {
      const process = new IndexProcess(runtime, 'hold');
      await process.event('building');
      expect(await process.stop()).toBe(0);
      expect(process.events.at(-1)).toBe('stopped');
      expect(filesIn(directory)).toEqual([LOCK, downloadFile(POINT), downloadState(POINT)].sort());

      const next = new IndexProcess(runtime);
      await next.event('served');
      expect(olrc.zipRequests).toHaveLength(1);
    },
  );

  it.skipIf(isMissing)(
    'the server answers a call with the cause while it has no index',
    async () => {
      olrc.page = readPage('download-no-link.html');
      const { ask, child } = await startServer(runtime);
      const { result } = await ask('tools/call', {
        name: 'uscode_get_section',
        arguments: { citations: ['42 U.S.C. 1983'] },
      });
      expect(result.isError).toBe(true);
      const text = JSON.stringify(result);
      expect(text).toContain(
        'The US Code index is not available: the download page no longer lists an all-titles XML file.',
      );
      expect(text).not.toContain(directory);
      const exit = once(child, 'exit');
      child.stdin.end();
      expect((await exit)[0]).toBe(0);
    },
  );

  it.skipIf(isMissing)('the server stops its build when it is told to end', async () => {
    olrc.zip = zipOf(MANY_SECTIONS);
    const { child, log } = await startServer(runtime);
    await log.find((line) => line.includes('Building the index of release point') || undefined);
    const exit = once(child, 'exit');
    child.kill('SIGTERM');
    expect((await exit)[0]).toBe(0);
    // Neither a build, nor progress, nor a rejection.
    expect(filesIn(directory)).toEqual([LOCK, downloadFile(POINT), downloadState(POINT)].sort());
  });

  it.skipIf(isMissing)(
    'the server refuses the small zip, which is not the whole Code',
    async () => {
      const { ask } = await startServer(runtime);
      const { result } = await ask('tools/call', {
        name: 'uscode_get_section',
        arguments: { citations: ['10 U.S.C. 1'] },
      });
      expect(JSON.stringify(result)).toContain(
        'The US Code index is not available: the downloaded Code failed its checks.',
      );
      expect(readJson(directory, REJECTION)).toMatchObject({ failures: 1, releasePoint: POINT });
    },
  );
});

describe.skipIf(isAnyMissing)('a Node and a Bun process on one directory', () => {
  it('build once, and both serve the index', async () => {
    const both = [new IndexProcess('node'), new IndexProcess('bun')];
    const served = await Promise.all(both.map((process) => process.event('served')));
    expect(served.map(({ releasePoint }) => releasePoint)).toEqual([POINT, POINT]);
    expect(both.flatMap(({ events }) => events).filter((event) => event === 'built')).toHaveLength(
      1,
    );
    expect(olrc.zipRequests).toHaveLength(1);
    expect(await Promise.all(both.map((process) => process.stop()))).toEqual([0, 0]);
    expect(filesIn(directory)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
  });

  it.each([
    ['Node', 'node', 'bun'],
    ['Bun', 'bun', 'node'],
  ] as const)(
    'build a damaged index again once, here when the %s one meets the damage',
    async (_, finder, other) => {
      const [first, second] = [new IndexProcess(finder), new IndexProcess(other)];
      await Promise.all([first.event('served'), second.event('served')]);
      damageRest(join(directory, indexFile(POINT)));
      expect(await first.read('/us/usc/t42/s450')).toEqual({
        event: 'failed',
        message:
          'The US Code index was damaged and is being built again: looking up the current release point.',
      });
      const answer = { event: 'served', heading: 'Heading 450 of title 42', releasePoint: POINT };
      expect(await first.read('/us/usc/t42/s450')).toEqual(answer);
      // It may meet the damage itself, lose the file that was replaced under it, or notice the
      // new pointer first. Whatever it was, the next call is answered.
      const said = await second.read('/us/usc/t42/s450');
      if (said.event === 'failed') {
        expect(said.message).toMatch(
          /^The US Code index (?:was damaged and is being built again: |is not available: the index file could not be read\.$)/,
        );
        expect(await second.read('/us/usc/t42/s450')).toEqual(answer);
      } else expect(said).toEqual(answer);
      const built = [first, second].flatMap(({ events }) => events).filter((it) => it === 'built');
      expect(built).toHaveLength(2);
      expect(olrc.zipRequests).toHaveLength(2);
      expect(readJson(directory, POINTER)).toMatchObject({ repairs: 1 });
      expect(await Promise.all([first.stop(), second.stop()])).toEqual([0, 0]);
      expect(filesIn(directory)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
    },
  );

  it.each([
    ['Node', 'node', 'bun'],
    ['Bun', 'bun', 'node'],
  ] as const)(
    'go on when the one that builds is killed, here the %s one',
    async (_, killed, survivor) => {
      const builder = new IndexProcess(killed, 'hold');
      await builder.event('building');
      const other = new IndexProcess(survivor);
      await other.event('started');
      expect(olrc.pageRequests).toHaveLength(1);
      expect(filesIn(directory)).toContain(buildFile(builder.child.pid as number));

      const exit = once(builder.child, 'exit');
      builder.child.kill('SIGKILL');
      await exit;
      expect(await other.event('served')).toMatchObject({ releasePoint: POINT });
      expect(await other.stop()).toBe(0);
      // The zip was complete, and what the dead process was building is gone.
      expect(olrc.zipRequests).toHaveLength(1);
      expect(filesIn(directory)).toEqual([LOCK, POINTER, indexFile(POINT)].sort());
    },
  );
});

interface Answer {
  readonly id?: number;
  readonly result: { readonly isError?: boolean };
}

/** Starts the server itself over stdio, as a client would, and introduces the client. */
async function startServer(runtime: Runtime) {
  const child = run(runtime, [join(compiled, 'index.js')], {
    MCP_LOG_LEVEL: 'info',
    MCP_TRANSPORT_TYPE: 'stdio',
    USCODE_INDEX_DIR: directory,
  });
  const [answers, log] = [new Lines(child.stdout), new Lines(child.stderr)];
  let asked = 0;
  const send = (message: object) =>
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const ask = (method: string, params: object): Promise<Answer> => {
    const id = ++asked;
    send({ id, method, params });
    return answers.find((line) => {
      const answer = JSON.parse(line) as Answer;
      return answer.id === id ? answer : undefined;
    });
  };
  await ask('initialize', {
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
    protocolVersion: '2025-06-18',
  });
  send({ method: 'notifications/initialized' });
  return { ask, child, log };
}
