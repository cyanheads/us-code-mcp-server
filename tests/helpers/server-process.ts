/**
 * @fileoverview Runs the compiled server in a process of its own, under Node or Bun, and talks to it
 * as a client does. The process gets no variable of the test runner's and no way to the network.
 * Tests that start processes of their own take the runtimes and the line reader from here.
 * @module tests/helpers/server-process
 */

import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { onTestFinished } from 'vitest';

export type Runtime = 'bun' | 'node';

/**
 * Where a runtime is installed. `bun run` puts a `node` that is Bun in front of the real one, so each
 * candidate is asked what it is.
 */
function findRuntime(runtime: Runtime): string | undefined {
  const question = 'console.log(process.versions.bun ? "bun" : "node")';
  return (process.env.PATH ?? '')
    .split(delimiter)
    .map((folder) => join(folder, runtime))
    .filter((program) => existsSync(program))
    .find((program) => spawnSync(program, ['-e', question]).stdout.toString().trim() === runtime);
}
export const programs: Readonly<Record<Runtime, string | undefined>> = {
  bun: findRuntime('bun'),
  node: findRuntime('node'),
};
export const RUNTIMES = (['node', 'bun'] as const).map((runtime) => ({
  isMissing: programs[runtime] === undefined,
  runtime,
}));

/** Lines a process has written, and those it will write. */
export class Lines {
  readonly all: string[] = [];
  /** Settles once the stream has ended and every line is there. */
  readonly end: Promise<unknown>;
  readonly #waiting = new Set<() => void>();

  constructor(stream: NodeJS.ReadableStream) {
    const lines = createInterface({ input: stream });
    lines.on('line', (line) => {
      this.all.push(line);
      for (const look of this.#waiting) look();
    });
    this.end = once(lines, 'close');
  }

  /** The first line that something can be made of. Rejects when the stream ends without one. */
  find<Found>(read: (line: string) => Found | undefined): Promise<Found> {
    const { promise, reject, resolve } = Promise.withResolvers<Found>();
    const look = () => {
      for (const line of this.all) {
        const found = read(line);
        if (found === undefined) continue;
        this.#waiting.delete(look);
        return resolve(found);
      }
    };
    this.#waiting.add(look);
    look();
    this.end.then(() => reject(new Error(`The process ended after:\n${this.all.join('\n')}`)));
    return promise;
  }
}

/** A reply of JSON-RPC, which has either a result or an error. */
interface Reply<Result> {
  readonly error?: { readonly code: number; readonly message: string };
  readonly id: number;
  readonly result?: Result;
}

/** The result in a reply. A refused tool call is one too. */
export function resultOf<Result>(json: string): Result {
  const { error, result } = JSON.parse(json) as Reply<Result>;
  if (result === undefined) throw new Error(`The server replied with ${JSON.stringify(error)}`);
  return result;
}

export const INITIALIZE = {
  capabilities: {},
  clientInfo: { name: 'test', version: '1.0.0' },
  protocolVersion: '2025-06-18',
};

export interface ServerOptions {
  /** Path of the compiled `index.js`. */
  readonly entry: string;
  readonly env: Readonly<Record<string, string>>;
  readonly runtime: Runtime;
  /** An existing directory for what the process writes besides the index. */
  readonly scratch: string;
}

/** The server in a process that is killed at the end of the test if it still runs. */
export class ServerProcess {
  readonly child: ChildProcessWithoutNullStreams;
  /** Exit code and signal. */
  readonly exit: Promise<unknown[]>;
  readonly log: Lines;
  readonly output: Lines;
  #asked = 0;

  constructor({ entry, env, runtime, scratch }: ServerOptions) {
    // Away from the repository, whose `.env` and `skills/` an installed server does not find.
    const cwd = join(scratch, 'elsewhere');
    mkdirSync(cwd, { recursive: true });
    const refuseNetwork = fileURLToPath(new URL('loopback-fetch.mjs', import.meta.url));
    this.child = spawn(
      programs[runtime] as string,
      [runtime === 'bun' ? '--preload' : '--import', refuseNetwork, entry],
      {
        cwd,
        env: {
          HOME: cwd,
          LOGS_DIR: join(scratch, 'logs'),
          MCP_LOG_LEVEL: 'info',
          // Nothing listens on port 1.
          OLRC_ORIGIN: 'http://127.0.0.1:1',
          PATH: process.env.PATH ?? '',
          ...env,
        },
      },
    );
    this.exit = once(this.child, 'exit');
    this.log = new Lines(this.child.stderr);
    this.output = new Lines(this.child.stdout);
    onTestFinished(() => {
      this.child.kill('SIGKILL');
    });
  }

  /** Sends a request over standard input and waits for its result. */
  async ask<Result>(method: string, params: object = {}): Promise<Result> {
    const id = ++this.#asked;
    this.#send({ id, method, params });
    const reply = await this.output.find((line) =>
      (JSON.parse(line) as Reply<Result>).id === id ? line : undefined,
    );
    return resultOf(reply);
  }

  /** Introduces a client over standard input. */
  async initialize<Result>(): Promise<Result> {
    const result = await this.ask<Result>('initialize', INITIALIZE);
    this.#send({ method: 'notifications/initialized' });
    return result;
  }

  #send(message: object): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }
}
