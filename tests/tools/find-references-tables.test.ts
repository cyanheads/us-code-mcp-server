/**
 * @fileoverview Tests that `uscode_find_references` lists what the tables of OLRC's notes cite. OLRC
 * writes the links in most of them as `<a>`, and as `<ref>` everywhere else. The rows are cut from
 * 10 U.S.C. § 8875 and 49 U.S.C. § 5105.
 * @module tests/tools/find-references-tables.test
 */

import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packTitles, section } from '../helpers/uslm-index.js';

const table = (...cells: string[]): string =>
  `<notes type="uscNote"><note topic="historicalAndRevision"><heading>Historical and Revision Notes</heading><table xmlns="http://www.w3.org/1999/xhtml"><tbody><tr>${cells.map((cell) => `<td><p>${cell}</p></td>`).join('')}</tr></tbody></table></note></notes>`;

serveIndex(() =>
  packTitles([
    {
      number: '5',
      content: [
        section('5', '7', 'Travel is paid.', {
          rest: '<notes type="uscNote"><note topic="miscellaneous"><heading>Travel</heading><p>As <ref href="/us/usc/t5/s5701\u2013570">5 U.S.C. 5701\u2013570</ref>7 provides.</p></note></notes>',
        }),
        section('5', '5701', 'Definitions.'),
        section('5', '5707', 'Regulations.'),
        section('5', '8', 'Parks are kept.', {
          rest: '<notes type="uscNote"><note topic="miscellaneous"><heading>Parks</heading><p><a href="/us/usc/t16/s17">16 U.S.C. 17</a><i>o</i>(1) is omitted.</p></note></notes>',
        }),
      ].join(''),
    },
    {
      number: '10',
      content: section('10', '8875', 'The Secretary may pay a bounty.', {
        rest: table(
          '<span>7675</span>',
          '<a href="/us/usc/t34/s1156">34 U.S.C. 1156</a>.',
          'R.S. 4650.',
        ),
      }),
    },
    {
      number: '16',
      content: [
        section('16', '1', 'The Service is established.', {
          rest: '<notes type="uscNote"><note topic="miscellaneous"><heading>Repeal</heading><p>See <ref href="/us/usc/t16/s461\u2013467">16 U.S.C. 461\u2013467</ref>, <ref href="/us/usc/t16/s90\u201399">16 U.S.C. 90\u201399</ref>.</p></note></notes>',
        }),
        section('16', '17', 'Leases.'),
        section('16', '17o', 'Repealed.'),
        section('16', '461', 'Historic sites.'),
        section('16', '467', 'Conflict of laws.'),
      ].join(''),
    },
    {
      number: '49',
      content: section('49', '5105', 'The Secretary shall study routes.', {
        rest: table(
          '<span>5105(b)</span>',
          '49 App.:1813(a). <a href="#TAB_1_0">(1)</a>',
          '<span class="date">Jan. 3, 1975</span>, <a href="/us/pl/93/633">Pub. L. 93–633</a>, <a href="/us/stat/88/2156">88 Stat. 2156</a>, § 116(a)–(d); added <span class="date">Oct. 30, 1984</span>, <a href="/us/pl/98/559/s3">Pub. L. 98–559, § 3</a>, <a href="/us/stat/98/2907">98 Stat. 2907</a>',
        ),
      }),
    },
  ]),
);

async function rowsFor(target: string) {
  const { data } = await call(findReferencesTool, { target });
  return data.references.map(({ basis, cites, foundIn, key, note }) => ({
    basis,
    cites,
    foundIn,
    key,
    topic: note?.topic,
  }));
}

describe('a link that OLRC ends inside the number', () => {
  const row = (key: string, cites: string) => ({
    basis: 'wording',
    cites,
    foundIn: 'note',
    key,
    topic: 'miscellaneous',
  });

  it('is read from the words, to the end of the range', async () => {
    const cites = '5 U.S.C. § 5707';
    expect(await rowsFor('5 U.S.C. § 5707')).toEqual([row('/us/usc/t5/s7', cites)]);
    expect(await rowsFor('5 U.S.C. § 5701')).toEqual([row('/us/usc/t5/s7', '5 U.S.C. § 5701')]);
  });

  it('does not count for the section with the shorter number', async () => {
    expect(await rowsFor('16 U.S.C. § 17')).toEqual([]);
    expect(await rowsFor('16 U.S.C. § 17o')).toEqual([row('/us/usc/t5/s8', '16 U.S.C. § 17o(1)')]);
  });
});

describe('a link to a range', () => {
  it('is listed under both ends', async () => {
    for (const cites of ['16 U.S.C. § 461', '16 U.S.C. § 467']) {
      expect(await rowsFor(cites)).toEqual([
        { basis: 'link', cites, foundIn: 'note', key: '/us/usc/t16/s1', topic: 'miscellaneous' },
      ]);
    }
  });

  it('is listed under both ends even when its ends are no sections', async () => {
    for (const cites of ['16 U.S.C. § 90', '16 U.S.C. § 99']) {
      expect(await rowsFor(cites)).toEqual([
        { basis: 'link', cites, foundIn: 'note', key: '/us/usc/t16/s1', topic: 'miscellaneous' },
      ]);
    }
    expect(await rowsFor('16 U.S.C. § 95')).toEqual([]);
    expect(await rowsFor('16 U.S.C. § 90-99')).toEqual([]);
  });
});

describe('a table in a note', () => {
  const PLACE = { basis: 'link', foundIn: 'note', topic: 'historicalAndRevision' };

  it('names a law', async () => {
    const row = { ...PLACE, key: '/us/usc/t49/s5105' };
    expect(await rowsFor('Pub. L. 93-633')).toEqual([{ ...row, cites: 'Pub. L. 93–633' }]);
    expect(await rowsFor('Pub. L. 98-559')).toEqual([{ ...row, cites: '§ 3' }]);
    expect(await rowsFor('Pub. L. 98-559, § 3')).toEqual([{ ...row, cites: '§ 3' }]);
  });

  it('cites a section that the Code no longer has', async () => {
    expect(await rowsFor('34 U.S.C. § 1156')).toEqual([
      { ...PLACE, key: '/us/usc/t10/s8875', cites: '34 U.S.C. § 1156' },
    ]);
  });
});
