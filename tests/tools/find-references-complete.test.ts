/**
 * @fileoverview Tests that `uscode_find_references` lists every link OLRC put into the cut titles,
 * each once and where it stands. What to expect is read from the XML, not from the index.
 * @module tests/tools/find-references-complete.test
 */

import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { type LinkedCitation, linkedCitations } from '../helpers/linked-citations.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, type Data } from '../helpers/tool-calls.js';
import { readFixture } from '../helpers/uslm.js';
import { FIXTURES, packFixtures } from '../helpers/uslm-index.js';

serveIndex(() => packFixtures());

type Reference = Data<typeof findReferencesTool>['references'][number];

/** Links of all cut files, title by title as the Code has them. */
const linksTo = (prefix: RegExp): LinkedCitation[] =>
  FIXTURES.toSorted().flatMap((name) => linkedCitations(readFixture(name), prefix));

/** A row as the XML can tell it. A key without a number of its own stands for a unit without one. */
const standingOf = ({ foundIn, heading, key, note, subdivision }: Reference) => ({
  unit: /\/~\d+$/.test(key) ? heading : key.replace(/~\d+$/, ''),
  place: foundIn,
  ...(note && { note: note.number }),
  ...(subdivision !== undefined && { subdivision }),
});

describe('links to a section', () => {
  const SECTION = /^\/us\/usc\/t(\w+)\/s([^/]+)/;
  const links = linksTo(SECTION);
  const targets = new Map(
    links.map(({ href }) => {
      const [address = '', title, number] = SECTION.exec(href) ?? [];
      return [`${title} U.S.C. \u{a7} ${number}`, address] as const;
    }),
  );

  it('are many enough to compare', () => {
    expect(links).toHaveLength(62);
    expect(targets.size).toBe(44);
  });

  it.each([...targets])(
    '%s are all listed, in order, where they stand',
    async (target, address) => {
      const expected = links.filter(({ href }) => SECTION.exec(href)?.[0] === address);
      const { data } = await call(findReferencesTool, { target, limit: 1500 });
      const linked = data.references.filter(({ basis }) => basis === 'link');
      expect(linked.map((row) => ({ ...standingOf(row), cites: row.cites }))).toEqual(
        expected.map(({ href, words: _, ...standing }) => ({
          ...standing,
          cites: target + href.slice(address.length).replace(/\/([^/]+)/g, '($1)'),
        })),
      );
      for (const [index, { snippet }] of linked.entries()) {
        expect(snippet).toContain(expected[index]?.words);
      }
    },
  );
});

describe('links to a law', () => {
  const LAW = /^\/us\/(?:pl\/\d+\/\d+|act\/\d{4}-\d{2}-\d{2}\/ch\w+)/;
  const links = linksTo(LAW);
  const laws = [...new Set(links.map(({ href }) => LAW.exec(href)?.[0] ?? ''))];

  it('are many enough to compare', () => {
    expect(laws.length).toBeGreaterThan(100);
  });

  it('are all listed, one row for each unit and place', async () => {
    for (const law of laws) {
      const places = links
        .filter(({ href }) => LAW.exec(href)?.[0] === law)
        .map(({ note, place, unit }) => ({ unit, place, ...(note !== undefined && { note }) }));
      const distinct = [...new Map(places.map((place) => [JSON.stringify(place), place])).values()];
      const { data } = await call(findReferencesTool, { target: law, limit: 1500 });
      const rows = data.references.map((row) => {
        const { subdivision: _, ...standing } = standingOf(row);
        return standing;
      });
      expect(rows, law).toEqual(distinct);
      expect(data.totalCount, law).toBe(distinct.length);
    }
  });
});
