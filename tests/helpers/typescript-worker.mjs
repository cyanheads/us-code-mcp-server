/**
 * @fileoverview Lets a thread load the sources as they are: an import of `x.js` finds `x.ts` where
 * nothing was compiled. Node itself strips the types.
 * @module tests/helpers/typescript-worker
 */

import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (!specifier.endsWith('.js')) throw error;
      return next(specifier.replace(/\.js$/, '.ts'), context);
    }
  },
});
