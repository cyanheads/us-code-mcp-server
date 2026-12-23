/**
 * @fileoverview Environment variables of this server, all optional. Framework variables are read by
 * the framework.
 * @module config/server-config
 */

import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { z } from '@cyanheads/mcp-ts-core';
import { parseEnvConfig } from '@cyanheads/mcp-ts-core/config';

const APP_NAME = 'us-code-mcp-server';
const HOURS_PER_YEAR = 8760;

/** The value without surrounding space, or nothing when that leaves nothing. */
function present(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.trim() || undefined;
}

/** The per-user cache directory of the platform, which outlives npx caches and upgrades. */
function defaultIndexDir(): string {
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', APP_NAME);
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA?.trim() || join(homedir(), 'AppData', 'Local');
    return join(local, APP_NAME, 'Cache');
  }
  // The XDG specification has relative paths ignored.
  const xdg = process.env.XDG_CACHE_HOME?.trim();
  return join(xdg && isAbsolute(xdg) ? xdg : join(homedir(), '.cache'), APP_NAME);
}

const ServerConfigSchema = z.object({
  indexDir: z
    .preprocess((value) => present(value) ?? defaultIndexDir(), z.string())
    .describe('Directory that holds the index. Processes may share it.'),
  // An empty string coerces to 0, which would turn refreshing off, so the default comes first.
  refreshHours: z
    .preprocess((value) => present(value) ?? 24, z.coerce.number().int().min(0).max(HOURS_PER_YEAR))
    .describe(
      'Whole hours between checks for a new release point. 0 builds a missing or damaged index and never checks again.',
    ),
  clampLimits: z
    .preprocess((value) => present(value) ?? 'true', z.stringbool())
    .describe('Whether a limit above the cap is reduced to it. When false it is rejected.'),
});

export type ServerConfig = z.infer<typeof ServerConfigSchema>;

let config: ServerConfig | undefined;

/**
 * Settings of this server, read from the environment on the first call.
 *
 * @throws {McpError} `ConfigurationError` that names each variable with an invalid value.
 */
export function getServerConfig(): ServerConfig {
  config ??= parseEnvConfig(ServerConfigSchema, {
    indexDir: 'USCODE_INDEX_DIR',
    refreshHours: 'USCODE_REFRESH_HOURS',
    clampLimits: 'USCODE_CLAMP_LIMITS',
  });
  return config;
}
