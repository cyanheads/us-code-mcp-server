/**
 * @fileoverview Popular Name Table lookups alongside names in the Code.
 * @module tests/tools/popular-names.test
 */
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { parsePopularNames } from '@/services/us-code/popular-names.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packTitles, section } from '../helpers/uslm-index.js';

const titles = () =>
  packTitles([
    {
      number: '29',
      content: section('29', '1132', 'Nonprofit hospitals and workers compensation.', {
        rest: '<sourceCredit>(<ref href="/us/pl/93/406">Pub. L. 93–406, title I, § 502</ref>.)</sourceCredit><notes><note topic="shortTitle"><p>Pub. L. 90–1, § 1, provided that: “This Act may be cited as the ‘First Miller Act’.”</p><p>Pub. L. 90–2, § 1, provided that: “This Act may be cited as the ‘Second Miller Act’.”</p><p>Pub. L. 90–3, § 1, provided that: “This Act may be cited as the ‘Jones Act’.”</p></note><note topic="miscellaneous"><p>Workers compensation.</p></note></notes>',
      }),
    },
  ]);

describe('table available', () => {
  serveIndex(
    titles,
    {},
    {
      popular: {
        releasePoint: '119-164not155not163',
        entries: [
          { name: 'Miller Act', law: '1935-08-24/642' },
          { name: 'Naval Appropriation Act, 1943', law: '1942-02-07/46', part: 'title I' },
          {
            name: 'Title II, Naval Appropriation Act, 1943',
            law: '1942-06-23/444',
            part: '[part]',
          },
          { name: 'Title I of the Jones Act', law: '1940-06-26/430', part: 'title III' },
          {
            name: 'Wagner Act (Advance Planning of Public Works)',
            redirect: 'Employment Stabilization Act of 1931',
          },
          { name: 'Employment Stabilization Act of 1931', law: '1931-02-10/117' },
          { name: 'ERISA', redirect: 'Employee Retirement Income Security Act' },
          { name: 'Employee Retirement Income Security Act of 1974', law: '93-406' },
          { name: 'Jones Act (Merchant Marine)', redirect: 'Merchant Marine Act, 1920' },
          { name: 'Merchant Marine Act of 1920', law: '1920-06-05/250' },
          { name: 'Taft-Hartley Act', redirect: 'Labor-Management Relations Act, 1947' },
          { name: 'Labor Management Relations Act, 1947', law: '1947-06-23/120' },
          { name: 'Tucker Act (Claims)', law: '1887-03-03/359' },
          { name: 'Tucker Act (Admiralty-Limitations)', law: '1932-06-30/315' },
          { name: 'Insurrection Act', redirect: 'Title 10, chapter 13 (Sec. 251 et seq.)' },
          { name: 'Insurrection Act of 1807', law: '1807-03-03/39' },
          { name: 'Parts Act', law: '93-406', part: 'div. BB, title I' },
          { name: 'First Redirect', redirect: 'Second Redirect' },
          { name: 'Second Redirect', redirect: 'First Miller Act' },
          { name: 'Paired Alias', redirect: 'First Miller Act; Second Miller Act' },
          { name: 'Reassigned Act', redirect: 'Miller Act or First Miller Act' },
          { name: 'Combined Acts', redirect: 'Combined Acts of 1930 and 1940' },
          { name: 'Combined Act of 1930', law: '90-100' },
          { name: 'Combined Act of 1940', law: '90-101' },
          { name: 'Re-sign Act', law: '90-102' },
          { name: 'Loop', redirect: 'Second Loop' },
          { name: 'Second Loop', redirect: 'Loop' },
          { name: 'National Prohibition Act', law: '1919-10-28/85', aliases: ['Volstead Act'] },
          { name: 'Volstead Act (Drainage under State Laws)', law: '1908-05-20/181' },
          {
            name: 'Dire Emergency Supplemental Appropriations From Contributions of Foreign Governments And/Or Interest for Humanitarian Assistance to Refugees and Displaced Persons In and Around Iraq as a Result of the Recent Invasion of Kuwait and for Peacekeeping Activities and Other Urgent Needs Act of 1991',
            law: '102-55',
          },
        ],
      },
    },
  );

  it('refuses a name with no entry in either source', async () => {
    expect((await fail(findReferencesTool, { target: 'HIPAA' })).data.reason).toBe(
      'target_unparsed',
    );
  });
  it('recognizes a title in the table heading even when the shorter act names another law', async () => {
    const name = 'Title II, Naval Appropriation Act, 1943';
    const { message } = await fail(findReferencesTool, { target: name });
    expect(message).toContain('June 23, 1942, ch. 444');
    expect(message).toContain('[part]');
    expect((await call(searchSectionsTool, { in: 'names', query: name })).data.notice).toContain(
      'June 23, 1942, ch. 444',
    );
    for (const target of [
      `${name} § 2`,
      'Section 2 of Title II of the Naval Appropriation Act, 1943',
      'Naval Appropriation Act, 1943, title II, § 2',
    ]) {
      const { data } = await call(findReferencesTool, { target });
      expect(data.target.citation).toBe('June 23, 1942, ch. 444, § 2');
      expect(data.notice).toContain('whole law');
    }
    const indexed = await call(findReferencesTool, { target: 'Title I of the Jones Act § 27' });
    expect(indexed.data.target.citation).toBe('Pub. L. 90–3, title I, § 27');
    expect(indexed.data.notice).toContain('June 26, 1940, ch. 430, § 27');
  });
  it('offers a qualified heading without choosing it when the qualifier is missing', async () => {
    const target = 'Wagner Act § 8';
    const { message, data } = await fail(findReferencesTool, { target });
    expect(data.reason).toBe('target_unparsed');
    expect(message).toContain('Advance Planning of Public Works');
    expect(message).toContain('Feb. 10, 1931, ch. 117, § 8');
    const exact = await call(findReferencesTool, {
      target: 'Wagner Act (Advance Planning of Public Works) § 8',
    });
    expect(exact.data.target.citation).toBe('Feb. 10, 1931, ch. 117, § 8');
    const found = await call(searchSectionsTool, { query: 'Wagner Act', in: 'names' });
    expect(found.data.notice).toContain('Advance Planning of Public Works');
  });
  it('keeps re- before a consonant distinct and refuses an incorrect year', async () => {
    for (const target of ['Resign Act § 2', 'Miller Act of 1999 § 1']) {
      expect((await fail(findReferencesTool, { target })).data.reason).toBe('target_unparsed');
    }
  });
  it('reports a spelling expansion dropped at the FTS word limit', async () => {
    const { data } = await call(searchSectionsTool, {
      query: `non-profit "${'word '.repeat(98)}"`,
    });
    expect(data.notice).toContain('Only the original spellings');
    expect(data.effectiveQuery).toBe(`"non profit" "${'word '.repeat(98).trim()}"`);
  });

  it('finds the dated act and follows a redirect without a year', async () => {
    expect((await call(findReferencesTool, { target: 'Miller Act' })).data.target.citation).toBe(
      'Aug. 24, 1935, ch. 642',
    );
    expect((await call(findReferencesTool, { target: 'ERISA § 502' })).data.target.citation).toBe(
      'Pub. L. 93–406, § 502',
    );
  });

  it('gives the target beside names hits', async () => {
    const { data } = await call(searchSectionsTool, { query: 'Miller Act', in: 'names', limit: 1 });
    expect(data.totalCount).toBe(2);
    expect(data.nextOffset).toBe(1);
    expect(data.hits).toHaveLength(1);
    const past = await call(searchSectionsTool, { query: 'Miller Act', in: 'names', offset: 2 });
    expect(past.data.hits).toEqual([]);
    expect(past.data.notice).toContain('Aug. 24, 1935, ch. 642');
    expect(data.notice).toContain('Aug. 24, 1935, ch. 642');
    expect(data.notice).toContain('119-164not155not163');
  });
  it.each([
    ['Jones Act § 27', 'Pub. L. 90–3, § 27', 'Jones Act (Merchant Marine)'],
    ['Jones Act (Merchant Marine) § 27', 'June 5, 1920, ch. 250, § 27', 'Merchant Marine'],
    ['First Redirect § 1', 'Pub. L. 90–1, § 1', 'First Miller Act'],
    ['Taft-Hartley Act § 301', 'June 23, 1947, ch. 120, § 301', 'Labor Management'],
    ['Volstead Act', 'Oct. 28, 1919, ch. 85', 'Drainage'],
    ['Parts Act § 502', 'Pub. L. 93–406, § 502', 'whole law'],
    ['title I of Parts Act § 502', 'Pub. L. 93–406, title I, § 502', 'div. BB, title I'],
    [
      'Dire Emergency Supplemental Appropriations From Contributions of Foreign Governments And/Or Interest for Humanitarian Assistance to Refugees and Displaced Persons In and Around Iraq as a Result of the Recent Invasion of Kuwait and for Peacekeeping Activities and Other Urgent Needs Act of 1991',
      'Pub. L. 102–55',
      '119-164not155not163',
    ],
  ])(
    'keeps the primary target and identifies the table for %s',
    async (target, citation, notice) => {
      const { data } = await call(findReferencesTool, { target, within: '   ' });
      expect(data.target.citation).toBe(citation);
      expect(data.notice).toContain(notice);
      expect(data.notice).toContain('119-164not155not163');
    },
  );
  it.each([
    [
      'Tucker Act',
      ['Claims', 'Admiralty-Limitations', 'Mar. 3, 1887, ch. 359', 'June 30, 1932, ch. 315'],
    ],
    ['Insurrection Act', ['Title 10, chapter 13']],
    ['Parts Act', ['div. BB, title I', 'Pub. L. 93–406']],
    ['Loop', ['Second Loop']],
    ['Paired Alias', ['Pub. L. 90–1', 'Pub. L. 90–2']],
    ['Reassigned Act', ['Aug. 24, 1935, ch. 642', 'Pub. L. 90–1']],
    ['Combined Acts', ['Pub. L. 90–100', 'Pub. L. 90–101']],
  ])('preserves alternatives or guidance for %s', async (target, expected) => {
    const { message, data } = await fail(findReferencesTool, { target });
    expect(data.reason).toBe('target_unparsed');
    for (const value of expected) expect(message).toContain(value);
  });
  it.each(['notes', 'text'] as const)('expands a possessive in %s', async (corpus) => {
    const { data } = await call(searchSectionsTool, { in: corpus, query: 'worker’s compensation' });
    expect(data.totalCount).toBe(1);
    expect(data.effectiveQuery).toBe('worker’s compensation');
  });
});

describe('table unavailable', () => {
  serveIndex(titles, {}, { popular: undefined });
  it('retains indexed names and discloses missing coverage', async () => {
    for (const result of [
      (await call(findReferencesTool, { target: 'Jones Act § 1' })).data.notice,
      (await fail(findReferencesTool, { target: 'Miller Act' })).message,
      (await call(searchSectionsTool, { query: 'Miller Act', in: 'names' })).data.notice,
    ]) {
      expect(result).toContain('Popular Name Table is unavailable');
    }
  });
});

it('reads the published links, aliases, repeated laws and printed parts', () => {
  const html = `<div class="popular-name-table-entry" release-point="119-164">
    <p class="popular-name">A &amp; B Act</p>
    <p content-type="also-known-as">Also known as the Joint Act</p>
    <p content-type="cite" t3searchkey="116-260">Pub. L. <a>116-260</a>, div. BB, title I, Dec. 27, 2020,134 Stat. 2758</p>
    <p content-type="cite" t3searchkey="1935:642" datekey="1935-08-24">Aug. 24, <a>1935, ch. 642</a>, 49 Stat. 793</p>
  </div><div class="popular-name-table-entry" release-point="119-164"><p class="popular-name">Old Act</p><p content-type="renamed">Renamed Joint Act</p></div>`;
  expect(parsePopularNames(html)).toMatchObject({
    releasePoint: '119-164',
    entries: [
      { name: 'A & B Act', law: '116-260', aliases: ['Joint Act'], part: 'div. BB, title I' },
      { name: 'A & B Act', law: '1935-08-24/642' },
      { name: 'Old Act', redirect: 'Joint Act' },
    ],
  });
  for (const bad of ['<html></html>', html.slice(0, -6), html.replace('119-164', '119-100')])
    expect(() => parsePopularNames(bad)).toThrow();
});

it('keeps the bracketed part where an old act has no Table III link', () => {
  expect(
    parsePopularNames(
      `<div class="popular-name-table-entry" release-point="119-164"><p class="popular-name">Uniform Code of Military Justice</p><p content-type="cite" datekey="1950-05-05">May 5, 1950, ch. 169 [Uniform Code of Military Justice], 64 Stat. 108</p></div>`,
    ).entries,
  ).toMatchObject([{ law: '1950-05-05/169', part: '[Uniform Code of Military Justice]' }]);
});
