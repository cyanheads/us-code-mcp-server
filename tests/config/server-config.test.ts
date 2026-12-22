/**
 * @fileoverview Tests for the server's environment variables.
 * @module tests/config/server-config.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const HOME = '/home/ada';

vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  homedir: () => HOME,
}));

/** Reads the configuration as a fresh process would, on a platform and with these variables. */
async function readConfig(
  env: Readonly<Record<string, string | undefined>> = {},
  platform: NodeJS.Platform = 'linux',
) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.spyOn(process, 'platform', 'get').mockReturnValue(platform);
  vi.resetModules();
  const { getServerConfig } = await import('@/config/server-config.js');
  return getServerConfig();
}

beforeEach(() => {
  // A `.env` in the working directory is no part of these tests.
  vi.spyOn(process, 'loadEnvFile').mockImplementation(() => {});
  for (const name of [
    'USCODE_INDEX_DIR',
    'USCODE_REFRESH_HOURS',
    'USCODE_CLAMP_LIMITS',
    'XDG_CACHE_HOME',
    'LOCALAPPDATA',
  ]) {
    vi.stubEnv(name, undefined);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('without any variable', () => {
  it('checks once a day and reduces limits', async () => {
    expect(await readConfig()).toEqual({
      indexDir: '/home/ada/.cache/us-code-mcp-server',
      refreshHours: 24,
      clampLimits: true,
    });
  });

  it.each([
    ['darwin', {}, '/home/ada/Library/Caches/us-code-mcp-server'],
    ['darwin', { XDG_CACHE_HOME: '/xdg' }, '/home/ada/Library/Caches/us-code-mcp-server'],
    ['linux', {}, '/home/ada/.cache/us-code-mcp-server'],
    ['linux', { XDG_CACHE_HOME: '/xdg' }, '/xdg/us-code-mcp-server'],
    ['linux', { XDG_CACHE_HOME: ' ' }, '/home/ada/.cache/us-code-mcp-server'],
    ['linux', { XDG_CACHE_HOME: 'relative' }, '/home/ada/.cache/us-code-mcp-server'],
    ['freebsd', {}, '/home/ada/.cache/us-code-mcp-server'],
    ['win32', { LOCALAPPDATA: '/local' }, '/local/us-code-mcp-server/Cache'],
    ['win32', {}, '/home/ada/AppData/Local/us-code-mcp-server/Cache'],
    ['win32', { LOCALAPPDATA: '' }, '/home/ada/AppData/Local/us-code-mcp-server/Cache'],
  ] as const)(
    'keeps the index in the cache directory of %s with %o',
    async (platform, env, dir) => {
      expect((await readConfig(env, platform)).indexDir).toBe(dir);
    },
  );
});

describe('a blank variable', () => {
  // The last one, a placeholder, is what a bundle host passes on for an option left empty.
  it.each(['', '   ', '\t\n', '\u0024{user_config.option}'])(
    'counts as unset: %j',
    async (blank) => {
      expect(
        await readConfig({
          USCODE_INDEX_DIR: blank,
          USCODE_REFRESH_HOURS: blank,
          USCODE_CLAMP_LIMITS: blank,
        }),
      ).toEqual({
        indexDir: '/home/ada/.cache/us-code-mcp-server',
        refreshHours: 24,
        clampLimits: true,
      });
    },
  );
});

describe('USCODE_INDEX_DIR', () => {
  it('wins over the directory of the platform', async () => {
    const env = { USCODE_INDEX_DIR: '/data/us-code', XDG_CACHE_HOME: '/xdg' };
    expect((await readConfig(env)).indexDir).toBe('/data/us-code');
    expect((await readConfig(env, 'darwin')).indexDir).toBe('/data/us-code');
  });

  it('loses the space around it and keeps the space inside it', async () => {
    const config = await readConfig({ USCODE_INDEX_DIR: ' /data/us code ' });
    expect(config.indexDir).toBe('/data/us code');
  });
});

describe('USCODE_REFRESH_HOURS', () => {
  it.each([
    ['0', 0],
    ['1', 1],
    ['24', 24],
    [' 168 ', 168],
    ['8760', 8760],
  ])('is a whole number of hours: %j', async (value, hours) => {
    expect((await readConfig({ USCODE_REFRESH_HOURS: value })).refreshHours).toBe(hours);
  });

  it.each(['-1', '0.001', '0.5', '8761', 'daily', '24h', 'NaN', 'Infinity', '1,000'])(
    'is refused by name when it is not a whole number from 0 to 8,760: %j',
    async (value) => {
      await expect(readConfig({ USCODE_REFRESH_HOURS: value })).rejects.toMatchObject({
        code: JsonRpcErrorCode.ConfigurationError,
        message: expect.stringContaining('USCODE_REFRESH_HOURS') as unknown,
      });
    },
  );
});

describe('USCODE_CLAMP_LIMITS', () => {
  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    ['on', true],
    [' true ', true],
    ['false', false],
    ['False', false],
    ['0', false],
    ['no', false],
    ['off', false],
  ])('reads %j', async (value, clampLimits) => {
    expect((await readConfig({ USCODE_CLAMP_LIMITS: value })).clampLimits).toBe(clampLimits);
  });

  it.each(['maybe', '2', 'null'])('is refused by name when it says neither: %j', async (value) => {
    await expect(readConfig({ USCODE_CLAMP_LIMITS: value })).rejects.toMatchObject({
      code: JsonRpcErrorCode.ConfigurationError,
      message: expect.stringContaining('USCODE_CLAMP_LIMITS') as unknown,
    });
  });
});

describe('several bad values', () => {
  it('are all named at once', async () => {
    const failure = readConfig({ USCODE_REFRESH_HOURS: 'daily', USCODE_CLAMP_LIMITS: 'maybe' });
    await expect(failure).rejects.toThrow(/USCODE_REFRESH_HOURS[\s\S]*USCODE_CLAMP_LIMITS/);
  });
});

describe('getServerConfig', () => {
  it('reads the environment once', async () => {
    vi.stubEnv('USCODE_REFRESH_HOURS', '12');
    vi.resetModules();
    const { getServerConfig } = await import('@/config/server-config.js');
    const first = getServerConfig();
    vi.stubEnv('USCODE_REFRESH_HOURS', '48');
    expect(getServerConfig()).toBe(first);
    expect(first.refreshHours).toBe(12);
  });
});
