/**
 * @fileoverview Loads packages that the framework depends on and this server does not.
 * @module tests/helpers/framework-require
 */

import { createRequire } from 'node:module';

/** `require` as the framework's own files have it. */
export const requireFromFramework = createRequire(
  createRequire(import.meta.url).resolve('@cyanheads/mcp-ts-core'),
);
