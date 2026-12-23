/**
 * @fileoverview Tests for the laws of an index by name: which spellings are one name, and what a
 * year decides.
 * @module tests/services/us-code/named-laws.test
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NamedLaws } from '@/services/us-code/named-laws.js';
import { temporaryDirectory } from '../../helpers/temporary-directory.js';
import { type BuiltIndex, buildFrom, packTitles, section } from '../../helpers/uslm-index.js';

/** Names in one note, each with a law of its own number. */
const NAMES = [
  'Clean Air Act',
  'The Equal Access Act',
  'Federal Food, Drug, and Cosmetic Act',
  'Robinson-Patman Act',
  'Veterans’ Benefits Act',
  'Oil Act, 1961, as amended',
  'Oil Act of 1990',
  'Relations Act, 1947',
  'Authorization Act for Fiscal Year 2000',
  'Service Act, Fiscal Years 1998 and 1999',
  'Farm Act',
  'Farm Act of 1938',
  'this Act',
  'special court',
  'Title 18, U.S.C., § —',
] as const;

const directory = temporaryDirectory();
let built: BuiltIndex;
let names: NamedLaws;

beforeAll(async () => {
  const paragraphs = NAMES.map(
    (name, at) =>
      `<p>Pub. L. 90–${at + 1}, § 1, provided that: “This Act may be cited as the “${name}”.”</p>`,
  );
  const rest = `<notes><note topic="shortTitle"><heading>Short Title</heading>${paragraphs.join('')}</note></notes>`;
  const bare =
    '<notes><note topic="shortTitle"><heading>Short Title</heading><p>This section is known as the “Farm Act of 1933”.</p></note></notes>';
  built = await buildFrom(
    directory,
    packTitles([
      {
        content:
          section('10', '1', 'One.', { rest }) +
          section('10', '2', 'Two.', {
            rest: `<sourceCredit>(<ref href="/us/act/1900-01-02">Jan. 2, 1900</ref>; <ref href="/us/pl/90/1">Pub. L. 90–1</ref>.)</sourceCredit>`,
          }) +
          section('10', '3', 'Three.', { rest: bare }),
      },
    ]),
  );
  ({ names } = built.index);
});
afterAll(() => built.index.close());

/** Printed names of the rows and of the namesakes. */
function find(...given: string[]) {
  const match = names.find(given.map((name) => ({ name, setAside: [] })));
  const printed = (rows: readonly { readonly name: string }[]) => rows.map(({ name }) => name);
  return match && [printed(match.rows), printed(match.namesakes)];
}

describe('a name', () => {
  it.each([
    ['clean air act', 'Clean Air Act'],
    ['The Clean  Air Act', 'Clean Air Act'],
    ['Equal Access Act', 'The Equal Access Act'],
    ['Federal Food, Drug & Cosmetic Act', 'Federal Food, Drug, and Cosmetic Act'],
    ['Robinson–Patman Act', 'Robinson-Patman Act'],
    ["Veterans' Benefits Act", 'Veterans’ Benefits Act'],
    ['Relations Act of 1947', 'Relations Act, 1947'],
    ['Relations Act', 'Relations Act, 1947'],
    ['Authorization Act', 'Authorization Act for Fiscal Year 2000'],
    ['Service Act', 'Service Act, Fiscal Years 1998 and 1999'],
    ['Oil Act of 1961', 'Oil Act, 1961, as amended'],
  ])('is found as %j', (given, printed) => {
    expect(find(given)).toEqual([[printed], []]);
  });

  it.each([
    'Air Act',
    'Clean Air',
    'Clean Air Act Amendments',
    'this Act',
    'This Act',
    'special court',
    'Title 18, U.S.C., § —',
    '__proto__',
    '',
  ])('is not made of a part of one, or of words that are none: %j', (given) => {
    expect(find(given)).toBeUndefined();
  });

  it('with a year is no other year, and says which there are', () => {
    expect(find('Oil Act of 1990')).toEqual([['Oil Act of 1990'], []]);
    expect(find('Oil Act of 1970')).toEqual([[], ['Oil Act, 1961, as amended', 'Oil Act of 1990']]);
    expect(find('Clean Air Act of 1970')).toEqual([[], ['Clean Air Act']]);
  });

  it('without a year is the one as given, or all that add one', () => {
    expect(find('Farm Act')).toEqual([['Farm Act'], ['Farm Act of 1938', 'Farm Act of 1933']]);
    expect(find('Oil Act')).toEqual([['Oil Act, 1961, as amended', 'Oil Act of 1990'], []]);
  });

  it('is the first reading that a law has, before one with another year', () => {
    expect(find('Farm Act, title I', 'Farm Act')?.[0]).toEqual(['Farm Act']);
    expect(find('Farm Act of 1999', 'Clean Air Act')).toEqual([['Clean Air Act'], []]);
  });

  it('comes with its law and its note, and without a law where the note gives none', () => {
    const [row] = names.find([{ name: 'Farm Act of 1938', setAside: [] }])?.rows ?? [];
    expect(row).toMatchObject({ law: '90-12', note: 1, year: '1938' });
    const [bare] = names.find([{ name: 'Farm Act of 1933', setAside: [] }])?.rows ?? [];
    expect(bare).toMatchObject({ name: 'Farm Act of 1933', note: 2 });
    expect(bare).not.toHaveProperty('law');
  });
});

describe('the law that enacted a unit', () => {
  it('is absent without a credit, and when it has only a date', () => {
    const { index } = built;
    const unit = (key: string) => index.unitByKey(key)?.id ?? 0;
    expect(names.enactingLaw(unit('/us/usc/t10/s1'))).toBeUndefined();
    expect(names.enactingLaw(unit('/us/usc/t10/s2'))).toBeUndefined();
  });
});
