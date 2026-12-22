/**
 * @fileoverview Checks what the entry point hands to the framework, read from the real `index.ts`.
 * Only the start of the server is left out.
 * @module tests/smoke/definitions.smoke.test
 */

import { readFileSync } from 'node:fs';
import { type CreateAppOptions, createApp } from '@cyanheads/mcp-ts-core';
import { validateDefinitions } from '@cyanheads/mcp-ts-core/linter';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@cyanheads/mcp-ts-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@cyanheads/mcp-ts-core')>()),
  createApp: vi.fn(),
}));

const readJson = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8'));

let options: CreateAppOptions;
beforeAll(async () => {
  await import('@/index.js');
  options = vi.mocked(createApp).mock.calls[0]?.[0] as CreateAppOptions;
});

describe('the registered definitions', () => {
  it('are the four tools, which only read a local index', () => {
    expect(options.tools?.map(({ annotations, name }) => ({ name, annotations }))).toEqual(
      [
        'uscode_get_section',
        'uscode_search_sections',
        'uscode_browse_titles',
        'uscode_find_references',
      ].map((name) => ({
        name,
        annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      })),
    );
  });

  it('give the linter nothing to report', () => {
    const { errors, warnings } = validateDefinitions({
      packageJson: readJson('package.json'),
      serverJson: readJson('server.json'),
      tools: options.tools ?? [],
    });
    expect([...errors, ...warnings]).toEqual([]);
  });

  it('come with instructions under 2,048 characters that name every tool and no other', () => {
    const { instructions = '', tools = [] } = options;
    expect(instructions).not.toBe('');
    expect(instructions.length).toBeLessThan(2048);
    expect(new Set(instructions.match(/uscode_\w+/g))).toEqual(
      new Set(tools.map(({ name }) => name)),
    );
  });
});
