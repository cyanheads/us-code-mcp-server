/**
 * @fileoverview The server that ships, `dist/index.js`, as a client meets it: a process under Node or
 * Bun that is started away from the repository, over stdio and over HTTP, with an index of a few
 * titles or with none. Needs `bun run rebuild` first. Nothing here reaches the network.
 * @module tests/integration/server.int.test
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { requireFromFramework } from '../helpers/framework-require.js';
import { filesIn } from '../helpers/index-files.js';
import { readMarkdown } from '../helpers/markdown.js';
import { publishIndex } from '../helpers/served-index.js';
import {
  INITIALIZE,
  RUNTIMES,
  type Runtime,
  resultOf,
  ServerProcess,
} from '../helpers/server-process.js';
import { temporaryDirectory } from '../helpers/temporary-directory.js';
import { missingFrom } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

/** What a client built on the TypeScript SDK checks an answer with. */
const { AjvJsonSchemaValidator } = requireFromFramework(
  '@modelcontextprotocol/server/validators/ajv',
) as {
  readonly AjvJsonSchemaValidator: new () => {
    getValidator(schema: object): (value: unknown) => { readonly valid: boolean };
  };
};

const repository = fileURLToPath(new URL('../..', import.meta.url));
const dist = join(repository, 'dist');
const root = temporaryDirectory();
const indexDirectory = join(root, 'index');

interface Introduction {
  readonly instructions: string;
  readonly serverInfo: { readonly name: string; readonly title: string; readonly version: string };
}
interface ListedTool {
  readonly name: string;
  readonly outputSchema: object;
}
interface CallResult {
  readonly content: readonly { readonly text: string; readonly type: string }[];
  readonly isError?: boolean;
  readonly structuredContent: Readonly<Record<string, unknown>>;
}

/** Text of each compiled file of a build. */
function compiledFiles(directory: string): Record<string, string> {
  const names = readdirSync(directory, { encoding: 'utf8', recursive: true });
  return Object.fromEntries(
    names
      .filter((name) => name.endsWith('.js'))
      .sort()
      .map((name) => [name, readFileSync(join(directory, name), 'utf8')]),
  );
}

/** Refuses a build that is not of the sources beside it, whose tests would say nothing about them. */
function checkBuild(): void {
  const fresh = join(root, 'fresh');
  const options = ['--noCheck', '--incremental', 'false', '--outDir', fresh];
  execFileSync(
    join(repository, 'node_modules/.bin/tsc'),
    ['-p', 'tsconfig.build.json', ...options],
    { cwd: repository },
  );
  const expected = compiledFiles(fresh);
  const found = existsSync(dist) ? compiledFiles(dist) : {};
  const names = new Set([...Object.keys(expected), ...Object.keys(found)]);
  const differing = [...names].filter((name) => expected[name] !== found[name]);
  if (differing.length > 0) {
    throw new Error(
      `dist/ is not a build of src/. Run \`bun run rebuild\`. Differs in: ${differing.join(', ')}`,
    );
  }
}

beforeAll(async () => {
  checkBuild();
  mkdirSync(indexDirectory);
  await publishIndex(indexDirectory, packFixtures());
}, 60_000);

const start = (runtime: Runtime, env: Readonly<Record<string, string>>) =>
  new ServerProcess({ entry: join(dist, 'index.js'), env, runtime, scratch: root });

const startStdio = (runtime: Runtime, directory: string) =>
  start(runtime, { MCP_TRANSPORT_TYPE: 'stdio', USCODE_INDEX_DIR: directory });

const callTool = (server: ServerProcess, name: string, args: object) =>
  server.ask<CallResult>('tools/call', { name, arguments: args });

const textOf = ({ content }: CallResult) => content.map(({ text }) => text).join('\n\n');

/** One call for each tool, and part of its answer. */
const CALLS: readonly [name: string, args: object, answer: object][] = [
  [
    'uscode_get_section',
    { citations: ['42 U.S.C. § 1983'] },
    {
      results: [
        {
          outcome: 'found',
          units: [
            {
              key: '/us/usc/t42/s1983',
              heading: 'Civil action for deprivation of rights',
              characters: 887,
            },
          ],
        },
      ],
    },
  ],
  [
    'uscode_search_sections',
    { query: '"deprivation of any rights"' },
    { totalCount: 1, hits: [{ key: '/us/usc/t42/s1983' }] },
  ],
  [
    'uscode_browse_titles',
    { unit: '42 U.S.C. ch. 21' },
    { unit: { heading: 'CIVIL RIGHTS' }, children: [{ key: '/us/usc/t42/ch21/schI' }] },
  ],
  [
    'uscode_find_references',
    { target: 'Pub. L. 96-170' },
    { totalCount: 1, references: [{ key: '/us/usc/t42/s1983', foundIn: 'source_credit' }] },
  ],
];

describe.each(RUNTIMES)('under $runtime', ({ isMissing, runtime }) => {
  it.skipIf(isMissing)('introduces itself, lists its tools, and answers each', async () => {
    const server = startStdio(runtime, indexDirectory);
    const introduction = await server.initialize<Introduction>();
    const { version } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));
    expect(introduction.serverInfo).toMatchObject({
      name: 'us-code-mcp-server',
      title: 'us-code-mcp-server',
      version,
    });
    expect(introduction.instructions).toMatch(/^United States Code from the Office of the Law/);

    const { tools } = await server.ask<{ readonly tools: readonly ListedTool[] }>('tools/list');
    expect(tools.map(({ name }) => name).sort()).toEqual(CALLS.map(([name]) => name).sort());
    for (const [name, args, answer] of CALLS) {
      const result = await callTool(server, name, args);
      expect(result.isError, textOf(result)).toBeFalsy();
      expect(result.structuredContent).toMatchObject(answer);
      expect(missingFrom(readMarkdown(textOf(result)), result.structuredContent)).toEqual([]);
      const { outputSchema } = tools.find((tool) => tool.name === name) as ListedTool;
      const validate = new AjvJsonSchemaValidator().getValidator(outputSchema);
      expect(validate(result.structuredContent)).toMatchObject({ valid: true });
    }
  });

  it.skipIf(isMissing)('refuses a call with a result that says why, and goes on', async () => {
    const server = startStdio(runtime, indexDirectory);
    await server.initialize();
    const result = await callTool(server, 'uscode_browse_titles', { unit: 'Title 99' });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: -32001, data: { reason: 'unit_not_found' } } },
    });
    expect(textOf(result)).toMatch(/^Error: "Title 99" names no single unit of the Code\./);
    expect(textOf(result)).toMatch(/\n\nRecovery: .+\n\n\(reason unit_not_found · request \S+\)$/s);

    const invalid = await callTool(server, 'uscode_browse_titles', { limit: 0 });
    expect(invalid).toMatchObject({
      isError: true,
      structuredContent: { error: { code: -32602 } },
    });
    expect((await callTool(server, 'uscode_browse_titles', {})).isError).toBeFalsy();
  });

  it.skipIf(isMissing)('publishes its skill, found from any working directory', async () => {
    const server = startStdio(runtime, indexDirectory);
    await server.initialize();
    const { resources } = await server.ask<{ readonly resources: readonly object[] }>(
      'resources/list',
    );
    const uri = 'skill://us-code-guide/SKILL.md';
    expect(resources).toEqual([
      expect.objectContaining({ uri, name: 'us-code-guide', mimeType: 'text/markdown' }),
    ]);
    const { contents } = await server.ask<{ readonly contents: readonly object[] }>(
      'resources/read',
      { uri },
    );
    const text = readFileSync(join(repository, 'skills/us-code-guide/SKILL.md'), 'utf8');
    expect(contents).toEqual([expect.objectContaining({ uri, text })]);
  });

  it.skipIf(isMissing)('ends with 0 on SIGTERM, having printed nothing but replies', async () => {
    const server = startStdio(runtime, indexDirectory);
    await server.initialize();
    await callTool(server, 'uscode_browse_titles', {});
    server.child.kill('SIGTERM');
    expect(await server.exit).toEqual([0, null]);
    await server.output.end;
    // Anything else on standard output breaks the connection of a client.
    expect(server.output.all.map((line) => JSON.parse(line))).toEqual([
      expect.objectContaining({ jsonrpc: '2.0', id: 1 }),
      expect.objectContaining({ jsonrpc: '2.0', id: 2 }),
    ]);
  });

  it.skipIf(isMissing)('stays up without an index or a network, and says so', async () => {
    const empty = join(root, `empty-${runtime}`);
    mkdirSync(empty);
    const server = startStdio(runtime, empty);
    await server.initialize();
    const ask = () => callTool(server, 'uscode_get_section', { citations: ['42 U.S.C. § 1983'] });
    for (const result of [await ask(), await ask()]) {
      expect(result).toMatchObject({
        isError: true,
        structuredContent: {
          error: {
            code: -32000,
            message: 'The US Code index is not available: could not reach uscode.house.gov.',
            data: { reason: 'index_unavailable', retryable: true },
          },
        },
      });
      expect(textOf(result)).toContain('Call the same tool again in one minute');
      expect(JSON.stringify(result)).not.toContain(root);
    }
    server.child.kill('SIGTERM');
    expect(await server.exit).toEqual([0, null]);
    expect(filesIn(empty).filter((name) => name.endsWith('.db'))).toEqual([]);
  });

  it.skipIf(isMissing)('answers over HTTP on a port of the loopback interface', async () => {
    const server = start(runtime, {
      MCP_HTTP_HOST: '127.0.0.1',
      // Any free port. The log names it.
      MCP_HTTP_PORT: '0',
      MCP_TRANSPORT_TYPE: 'http',
      USCODE_INDEX_DIR: indexDirectory,
    });
    const url = await server.log.find(
      (line) => /listening at (http:\/\/127\.0\.0\.1:\d+\/mcp)/.exec(line)?.[1],
    );
    let session: string | null = null;
    const post = async (method: string, params: object, id?: number) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
          'mcp-protocol-version': INITIALIZE.protocolVersion,
          ...(session !== null && { 'mcp-session-id': session }),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      session ??= response.headers.get('mcp-session-id');
      const body = await response.text();
      expect(response.ok, body).toBe(true);
      const isStream = response.headers.get('content-type')?.startsWith('text/event-stream');
      const json = isStream ? /^data: (\{.*)$/m.exec(body)?.[1] : body;
      return json ?? '';
    };
    const introduction = resultOf<Introduction>(await post('initialize', INITIALIZE, 1));
    expect(introduction.serverInfo.name).toBe('us-code-mcp-server');
    await post('notifications/initialized', {});
    for (const [at, [name, args, answer]] of CALLS.entries()) {
      const reply = await post('tools/call', { name, arguments: args }, at + 2);
      expect(resultOf<CallResult>(reply).structuredContent).toMatchObject(answer);
    }
    server.child.kill('SIGTERM');
    expect(await server.exit).toEqual([0, null]);
  });
});
