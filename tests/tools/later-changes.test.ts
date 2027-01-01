/**
 * @fileoverview The text edition stays fixed when a classification table is newer.
 * @module tests/tools/later-changes.test
 */
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

const files = () => packFixtures(['usc42-range-placeholder.xml']);
const law = 'Pub. L. 119-155';
const common = {
  title: '42',
  law: '119-155',
  action: '',
  provision: '1104',
  statutesAtLarge: '140 Stat. 1153',
};
const classification = {
  through: '119-164',
  rows: [
    { ...common, number: '1395w–4', action: 'nt new', provision: '102(a), (b)' },
    { ...common, number: '4332' },
    {
      ...common,
      number: '4337',
      action: 'new',
      provision: '2201',
      statutesAtLarge: '140 Stat. 1268',
    },
    { ...common, number: '4347', action: 'new', provision: '1121(a) "209"' },
    { ...common, number: '4347', action: 'repealed', provision: '1121(a)' },
  ],
};
describe('classification rows', () => {
  serveIndex(files, {}, { classification });
  it('preserves the absence of a section in this edition and says where it was added', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['42 USC 4337', '42 USC 4339', '42 USC 1983', '42 USC 4347'],
    });
    expect(data.results[0]).toMatchObject({
      outcome: 'not_found',
      units: [],
      laterChanges: [
        {
          citation: '42 U.S.C. § 4337',
          law: 'Pub. L. 119–155',
          action: 'new',
          provision: '2201',
          statutesAtLarge: '140 Stat. 1268',
        },
      ],
    });
    expect(data.results[0]?.guidance).toContain('added');
    expect(data.results[1]).not.toHaveProperty('laterChanges');
    expect(data.results[2]).not.toHaveProperty('laterChanges');
    expect(data.results[3]?.laterChanges?.map((row) => row.action)).toEqual(['new', 'repealed']);
    expect(data.results[3]?.guidance).toContain('repealed');
    expect(data.notice).toContain('119–164');
  });
  it.each(['auto', 'text', 'full', 'outline'] as const)(
    'distinguishes a note from a change to the text (%s)',
    async (detail) => {
      const { data } = await call(getSectionTool, {
        citations: ['42 USC 1395w-4(c)(1)(A)(i)'],
        detail,
      });
      expect(data.results[0]?.laterChanges?.[0]?.key).toBe('/us/usc/t42/s1395w–4');
      expect(data.results[0]?.guidance).toContain('note');
    },
  );
  it('follows a key and a URL even for a missing number', async () => {
    const { data } = await call(getSectionTool, {
      citations: ['/us/usc/t42/s4337', 'https://www.law.cornell.edu/uscode/text/42/4337'],
    });
    expect(data.results.map((r) => r.laterChanges?.[0]?.provision)).toEqual(['2201', '2201']);
  });
  it('pages the table without counting its rows as references', async () => {
    for (const [offset, numbers, next] of [
      [0, ['1395w–4', '4332'], 2],
      [2, ['4337', '4347'], 4],
      [4, ['4347'], undefined],
      [5, [], undefined],
    ] as const) {
      const { data } = await call(findReferencesTool, { target: law, limit: 2, offset });
      expect(data.totalCount).toBe(0);
      expect(data.references).toEqual([]);
      expect(data.laterChanges?.map((r) => r.citation)).toEqual(
        numbers.map((n) => `42 U.S.C. § ${n}`),
      );
      expect(data.nextOffset).toBe(next);
      expect(data.notice).toContain('119–164');
    }
  });
  it('selects the law section and never treats a quoted Code number as that section', async () => {
    const rows = async (number: string) =>
      (await call(findReferencesTool, { target: `${law}, § ${number}` })).data.laterChanges;
    expect((await rows('1121'))?.map((row) => row.action)).toEqual(['new', 'repealed']);
    expect(await rows('209')).toBeUndefined();
  });
});

describe('unavailable classification table', () => {
  serveIndex(files, {}, { classification: undefined });
  it('keeps the answer and flags unknown coverage', async () => {
    const { data } = await call(getSectionTool, { citations: ['42 USC 1983'] });
    expect(data.results[0]?.outcome).toBe('found');
    expect(data.notice).toMatch(/classification .*unavailable/i);
    const lawAnswer = await call(findReferencesTool, { target: law });
    expect(lawAnswer.data.notice).toMatch(/classification .*unavailable/i);
    expect(lawAnswer.data).not.toHaveProperty('laterChanges');
  });
});
