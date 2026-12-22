/**
 * @fileoverview Tests for the source credit: every law it names, with the provisions and pages that
 * stand between OLRC's links.
 * @module tests/services/us-code/uslm/source-credit.test
 */

import { describe, expect, it } from 'vitest';
import { lawUrl, readSourceCredit, statuteUrl } from '@/services/us-code/uslm/source-credit.js';
import { fixtureUnit, writtenSection } from '../../../helpers/uslm.js';

function creditOf(file: string, identifier: string, nth?: number) {
  const { credit } = fixtureUnit(file, identifier, nth);
  if (!credit) throw new Error(`${identifier} has no source credit`);
  return readSourceCredit(credit);
}

const entriesOf = (file: string, identifier: string, nth?: number) =>
  creditOf(file, identifier, nth).entries.map(({ entry }) => entry);

function readWritten(credit: string) {
  const { credit: element } = writtenSection(`<sourceCredit>${credit}</sourceCredit>`);
  if (!element) throw new Error('The section has a source credit');
  return readSourceCredit(element);
}

describe('entries', () => {
  it('have the law, its provision, its date, and its page', () => {
    const { entries, text } = creditOf('usc01-title-notes.xml', '/us/usc/t1/s7');
    expect(text).toBe(
      '(Added Pub. L. 104\u{2013}199, \u{a7} 3(a), Sept. 21, 1996, 110 Stat. 2419; amended Pub. L. 117\u{2013}228, \u{a7} 5, Dec. 13, 2022, 136 Stat. 2306.)',
    );
    expect(entries.map(({ entry }) => entry)).toEqual([
      {
        law: '104-199',
        provision: '\u{a7} 3(a)',
        date: '1996-09-21',
        statutes: ['110 Stat. 2419'],
      },
      { law: '117-228', provision: '\u{a7} 5', date: '2022-12-13', statutes: ['136 Stat. 2306'] },
    ]);
    expect(entries.map(({ at }) => text.slice(at, at + 15))).toEqual([
      'Pub. L. 104\u{2013}199',
      'Pub. L. 117\u{2013}228',
    ]);
  });

  it('take the provisions and pages that OLRC prints but does not link', () => {
    // Linked are only `Pub. L. 94–455, title XIX` and `90 Stat. 1793`.
    expect(entriesOf('usc26-bare-citations.xml', '/us/usc/t26/s1252')[1]).toEqual({
      law: '94-455',
      provision: 'title XIX, \u{a7}\u{a7} 1901(b)(3)(K), 1906(b)(13)(A)',
      date: '1976-10-04',
      statutes: ['90 Stat. 1793', '90 Stat. 1834'],
    });
    expect(entriesOf('usc29-spanned-table.xml', '/us/usc/t29/s794').slice(0, 3)).toEqual([
      {
        law: '93-112',
        provision: 'title V, \u{a7} 504',
        date: '1973-09-26',
        statutes: ['87 Stat. 394'],
      },
      {
        law: '95-602',
        provision: 'title I, \u{a7}\u{a7} 119, 122(d)(2)',
        date: '1978-11-06',
        statutes: ['92 Stat. 2982', '92 Stat. 2987'],
      },
      {
        law: '99-506',
        provision: 'title I, \u{a7} 103(d)(2)(B), title X, \u{a7} 1002(e)(4)',
        date: '1986-10-21',
        statutes: ['100 Stat. 1810', '100 Stat. 1844'],
      },
    ]);
  });

  it('take a page with a dash in it, and provisions in square brackets', () => {
    expect(entriesOf('usc28-repeated-section.xml', '/us/usc/t28/s1932', 2)).toEqual([
      {
        law: '104-134',
        provision: 'title I, \u{a7} 101[(a)] [title VIII, \u{a7} 809(a)]',
        date: '1996-04-26',
        statutes: ['110 Stat. 1321', '110 Stat. 1321\u{2013}76'],
      },
      {
        law: '104-140',
        provision: '\u{a7} 1(a)',
        date: '1996-05-02',
        statutes: ['110 Stat. 1327'],
      },
    ]);
  });

  it('have no date where the credit prints none before the next law', () => {
    expect(entriesOf('usc25-nested-section.xml', '/us/usc/t25/s5329').slice(0, 2)).toEqual([
      { law: '93-638', provision: 'title I, \u{a7} 108', statutes: [] },
      {
        law: '103-413',
        provision: 'title I, \u{a7} 103',
        date: '1994-10-25',
        statutes: ['108 Stat. 4260'],
      },
    ]);
  });

  it('take the date of an act from its name', () => {
    expect(entriesOf('usc50-transfer.xml', '/us/usc/t50/s858')).toEqual([
      { law: '1956-08-01/849', provision: '\u{a7} 10', date: '1956-08-01', statutes: [] },
      {
        law: '87-845',
        provision: '\u{a7} 13',
        date: '1962-10-18',
        statutes: ['76A Stat. 700'],
      },
    ]);
    expect(entriesOf('usc15-names-in-text.xml', '/us/usc/t15/s78a')).toEqual([
      {
        law: '1934-06-06/404',
        provision: 'title I, \u{a7} 1',
        date: '1934-06-06',
        statutes: ['48 Stat. 881'],
      },
    ]);
  });

  it('do not credit the page of a reorganization plan to the law before it', () => {
    expect(entriesOf('usc08-repeated-subsections.xml', '/us/usc/t8/s1551')).toEqual([
      {
        law: '1903-02-14/552',
        provision: '\u{a7} 4',
        date: '1903-02-14',
        statutes: ['32 Stat. 826'],
      },
      {
        law: '1906-06-29/3592',
        provision: '\u{a7} 1',
        date: '1906-06-29',
        statutes: ['34 Stat. 596'],
      },
      {
        law: '1913-03-04/141',
        provision: '\u{a7} 3',
        date: '1913-03-04',
        statutes: ['37 Stat. 737'],
      },
      { statutes: ['54 Stat. 1238'] },
    ]);
  });

  it('do not take the dates of later orders in a rule', () => {
    // `; Apr. 17, 2000, eff. Dec. 1, 2000; …` follows the law.
    expect(entriesOf('usc28a-rules-and-forms.xml', '/us/usc/t28a/courtRules/Evid/rule702')).toEqual(
      [{ law: '93-595', provision: '\u{a7} 1', date: '1975-01-02', statutes: ['88 Stat. 1937'] }],
    );
  });

  it.each([
    [
      'usc18a-acts-and-rules.xml',
      '/us/usc/t18a/courtRules/Crim/rule2',
      '(As amended Apr. 29, 2002, eff. Dec. 1, 2002.)',
    ],
    ['usc25-nested-section.xml', '/us/usc/t25/s1', '(R.S. \u{a7} 462.)'],
  ])('are none when the credit names no law: %s', (file, identifier, printed) => {
    expect(creditOf(file, identifier)).toEqual({ entries: [], footnotes: [], text: printed });
  });

  it('skip an effective date that stands where the date of the law is missing', () => {
    expect(
      readWritten(
        '(<ref href="/us/pl/90/206/s225">Pub. L. 90\u{2013}206, \u{a7} 225</ref>, eff. <date date="1970-01-01">Jan. 1, 1970</date>, <ref href="/us/stat/81/642">81 Stat. 642</ref>.)',
      ).entries.map(({ entry }) => entry),
    ).toEqual([{ law: '90-206', provision: '\u{a7} 225', statutes: ['81 Stat. 642'] }]);
  });

  it('end their provision where the credit says what became of it', () => {
    const provisionOf = (after: string) =>
      readWritten(
        `(<ref href="/us/pl/88/365">Pub. L. 88\u{2013}365</ref>, \u{a7} 9(a), ${after} <ref href="/us/pl/90/1">Pub. L. 90\u{2013}1</ref>.)`,
      ).entries[0]?.entry.provision;
    for (const words of [
      'as added',
      'as amended',
      'as renumbered \u{a7} 10(a),',
      'as added and amended',
    ]) {
      expect(provisionOf(words)).toBe('\u{a7} 9(a)');
    }
  });

  it('do not read a number that follows a page as a page when it is something else', () => {
    expect(
      readWritten(
        '(<ref href="/us/pl/99/1">Pub. L. 99\u{2013}1</ref>, <date date="1985-01-02">Jan. 2, 1985</date>, <ref href="/us/stat/99/3">99 Stat. 3</ref>, 5, and 7; 8 F.R. 12.)',
      ).entries.map(({ entry }) => entry.statutes),
    ).toEqual([['99 Stat. 3', '99 Stat. 5', '99 Stat. 7']]);
  });

  it('come with the footnotes of the credit', () => {
    const { footnotes, text } = readWritten(
      '(R.S. \u{a7} 1<ref class="footnoteRef" idref="f1">1</ref><note type="footnote" id="f1"><num>1</num> So in original.</note>.)',
    );
    expect(text).toBe('(R.S. \u{a7} 1[^1].)');
    expect(footnotes).toEqual([{ marker: '1', text: 'So in original.' }]);
  });
});

describe('lawUrl', () => {
  it('links the official text from the 104th Congress on', () => {
    expect(lawUrl('117-228')).toBe(
      'https://www.govinfo.gov/link/plaw/117/public/228?link-type=html',
    );
    expect(lawUrl('104-1')).toBe('https://www.govinfo.gov/link/plaw/104/public/1?link-type=html');
  });

  it.each(['103-465', '89-554', '1934-06-06/404', '1934-06-06'])(
    'gives none for %s, which the official site does not answer',
    (law) => {
      expect(lawUrl(law)).toBeUndefined();
    },
  );
});

describe('statuteUrl', () => {
  it.each([
    ['124 Stat. 1848', 'https://www.govinfo.gov/link/statute/124/1848'],
    ['1 Stat. 73', 'https://www.govinfo.gov/link/statute/1/73'],
    ['138 Stat. 5', 'https://www.govinfo.gov/link/statute/138/5'],
  ])('links the page of %s', (citation, url) => {
    expect(statuteUrl(citation)).toBe(url);
  });

  it.each(['139 Stat. 5', '0 Stat. 5', '68A Stat. 3', '112 Stat. 2681\u{2013}739'])(
    'gives none for %s, which the official site does not answer',
    (citation) => {
      expect(statuteUrl(citation)).toBeUndefined();
    },
  );
});
