/**
 * @fileoverview Preloaded into a process under test: sends its requests for uscode.house.gov to the
 * address in `OLRC_ORIGIN`, and refuses every other one, so that no test reaches the network.
 * @module tests/helpers/loopback-fetch
 */

const OLRC = 'https://uscode.house.gov/';
const { fetch } = globalThis;

globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (!url.startsWith(OLRC)) throw new TypeError(`A test asked for ${url}.`);
  return fetch(`${process.env.OLRC_ORIGIN}/${url.slice(OLRC.length)}`, init);
};
