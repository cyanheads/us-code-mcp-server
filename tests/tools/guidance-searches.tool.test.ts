/**
 * @fileoverview Runs the searches that `uscode_get_section` hands over for a number that is gone. A
 * caller sends them as printed to find the source tables.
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
  ...packFixtures(['usc05a-acts-without-identifiers.xml', 'usc50a-eliminated.xml']),
  ...packTitles([
    {
      number: '5',
      content: (
        [
          ['403', '(IGA § 3)'],
          ['423', '(IGA § 3) note'],
          ['1001', '(FACA § 3)'],
        ] as const
      )
        .map(([number, source]) =>
          section('5', number, 'Text.', {
            rest: note(
              'historicalAndRevision',
              'Historical and Revision Notes',
              `${number} 5 U.S.C. App. ${source}`,
            ),
          }),
        )
        .join(''),
    },
    {
      number: '12',
      content: section('12', '1', 'Banks.'),
    },
    {
      number: '18',
      content:
        section('18', '663', 'Funds.', {
          rest: note(
            'historicalAndRevision',
            'Historical and Revision Notes',
            'Based on section 641e of title 50, App. U.S.C., 1940 ed., War and National Defense.',
          ),
        }) +
        section('18', '1004', 'Certification.', {
          rest: note(
            'historicalAndRevision',
            'Historical and Revision Notes',
            'Based on section 591 of title 12, U.S.C., 1940 ed., Banks and Banking (R.S. § 5208).',
          ),
        }),
    },
    {
      number: '41',
      content: [
        section('41', '6101', 'Advertising.', { rest: revised('5') }),
        section('41', '6102', 'Exceptions.', { rest: revised('6a') }),
        ...Array.from({ length: 11 }, (_, i) =>
          section('41', String(7000 + i), 'Contracts.', { rest: revised('7') }),
        ),
        section('41', '8001', 'Award.', { rest: revised('7–2') }),
        section('41', '8002', 'Review.', { rest: revised('5–2') }),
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
  it('keeps the former appendix search alongside an exact source outside title 50', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['50 USC App. § 641e', '50 USC 641e'],
    });
    expect(data.results[0]?.guidance).toContain(
      'Revision notes under 18 U.S.C. § 663 list the old § 641e.',
    );
    expect(data.results[0]?.guidance).toContain('The title 50 appendix was eliminated');
    expect(data.results[0]?.guidance).toContain('section 641e of the former Appendix');
    expect(data.results[1]?.guidance).not.toContain('18 U.S.C. § 663');
  });

  it('finds an explicit section-first source across titles on both surfaces', async () => {
    const { data, text } = await call(getSectionTool, { citations: ['12 USC 591', '12 USC 5208'] });
    const expected = 'Revision notes under 18 U.S.C. § 1004 list the old § 591.';
    expect(data.results[0]?.guidance).toContain(expected);
    expect(text).toContain(expected);
    expect(data.results[1]?.guidance).not.toContain('Revision notes');
  });

  it('keeps the two acts distinct from each other and the note to IGA § 3', async () => {
    const { data } = await call(getSectionTool, { citations: ['5 USC App. 3 § 3'] });
    const answer = data.results[0];
    expect(answer).toMatchObject({ outcome: 'not_found', units: [] });
    expect(answer?.guidance).toContain('5 U.S.C. § 1001 list FACA § 3.');
    expect(answer?.guidance).toContain('5 U.S.C. § 403 list IGA § 3.');
    expect(answer?.guidance).toContain('5 U.S.C. § 423 list a note to IGA § 3.');
  });

  it('names only the section whose source number matches exactly', async () => {
    const { data } = await call(getSectionTool, { citations: ['41 USC 5', '41 USC 5-2'] });
    expect(data.results[0]?.guidance).toContain(
      'Revision notes under 41 U.S.C. § 6101 list the old § 5.',
    );
    expect(data.results[1]?.guidance).toContain(
      'Revision notes under 41 U.S.C. § 8002 list the old § 5–2.',
    );
  });

  it('counts distinct sections and warns that the search includes longer numbers', async () => {
    const { data } = await call(getSectionTool, { citations: ['41 USC 7'] });
    expect(data.results[0]?.guidance).toContain('11 sections');
    expect(data.results[0]?.guidance).toContain('longer numbers');
    const input = await handedOver('41 USC 7');
    expect(input).toMatchObject({ in: 'notes', note_topics: ['historicalAndRevision'] });
    expect((await search(input)).totalCount).toBe(12);
  });

  it.each([
    ['50 U.S.C. App. § 501', { in: 'notes' }, '/us/usc/t50/s3901'],
    ['50 U.S.C. App. § 502', { in: 'notes' }, '/us/usc/t50/s3902'],
  ])('%s finds only the section it became', async (citation, scope, key) => {
    const input = await handedOver(citation);
    expect(input).toEqual({ ...scope, query: expect.any(String) });
    expect((await search(input)).hits.map((hit) => hit.key)).toEqual([key]);
  });
});
