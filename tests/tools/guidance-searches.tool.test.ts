/**
 * @fileoverview Runs the searches that `uscode_get_section` hands over for a number that is gone. A
 * caller sends them as printed, so each must lead to the section that took the number's place.
 * @module tests/tools/guidance-searches.tool.test
 */

import { describe, expect, it } from 'vitest';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { type SearchInput, search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packFixtures, packTitles, section } from '../helpers/uslm-index.js';

const note = (topic: string, heading: string, text: string): string =>
  `<notes type="uscNote"><note topic="${topic}"><heading>${heading}</heading><p>${text}</p></note></notes>`;

const formerly = (number: string): string =>
  note(
    'codification',
    'Codification',
    `Section was formerly classified to section ${number} of the former Appendix to this title prior to editorial reclassification and renumbering as this section.`,
  );

const revised = (number: string): string =>
  note(
    'historicalAndRevision',
    'Historical and Revision Notes',
    `6101 41:${number}. R.S. § 3709. The word is substituted for clarity.`,
  );

serveIndex(() => [
  ...packFixtures(['usc50a-eliminated.xml']),
  ...packTitles([
    {
      number: '41',
      content: [
        section('41', '6101', 'Advertising.', { rest: revised('5') }),
        section('41', '6102', 'Exceptions.', { rest: revised('6a') }),
      ].join(''),
    },
    {
      number: '50',
      content: [
        section('50', '3901', 'Short title.', { rest: formerly('501') }),
        section('50', '3902', 'Purpose.', { rest: formerly('502') }),
      ].join(''),
    },
  ]),
]);

/** The search in the guidance for a citation, read off as a caller would. */
async function handedOver(citation: string): Promise<SearchInput> {
  const { data } = await call(getSectionTool, { citations: [citation] });
  const [result] = data.results;
  expect(result?.outcome).toBe('not_found');
  const [, given] = /call uscode_search_sections with (.+)\.$/i.exec(result?.guidance ?? '') ?? [];
  if (!given) throw new Error(`No search in: ${result?.guidance}`);
  return JSON.parse(`{${given.replace(/(?<=^|, )(\w+)(?=: )/g, '"$1"')}}`);
}

describe('the search handed over for', () => {
  it.each([
    ['50 U.S.C. App. § 501', { in: 'notes' }, '/us/usc/t50/s3901'],
    ['50 U.S.C. App. § 502', { in: 'notes' }, '/us/usc/t50/s3902'],
    ['41 U.S.C. § 5', { in: 'notes', note_topics: ['historicalAndRevision'] }, '/us/usc/t41/s6101'],
  ])('%s finds only the section it became', async (citation, scope, key) => {
    const input = await handedOver(citation);
    expect(input).toEqual({ ...scope, query: expect.any(String) });
    expect((await search(input)).hits.map((hit) => hit.key)).toEqual([key]);
  });
});
