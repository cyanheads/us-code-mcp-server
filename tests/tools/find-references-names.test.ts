/**
 * @fileoverview Tests for a target of `uscode_find_references` that gives a law by its name: which
 * law it leads to, what is said of the name, and every refusal with the targets it hands over.
 * @module tests/tools/find-references-names.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { describe, expect, it } from 'vitest';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packTitles } from '../helpers/uslm-index.js';
import { note, type WrittenSection, writeSection } from '../helpers/written-sections.js';

const pl = (law: string, provision: string, date = 'Jan. 2, 1990'): string =>
  `<ref href="/us/pl/${law.replaceAll('-', '/')}">Pub. L. ${law.replaceAll('-', '–')}, ${provision}</ref>, <date date="1990-01-02">${date}</date>`;
const act = (date: string, chapter: string, words: string, provision: string): string =>
  `<ref href="/us/act/${date}/ch${chapter}">${words}, ch. ${chapter}, ${provision}</ref>`;

/** A section with the laws of its source credit. */
const enacted = (section: Omit<WrittenSection, 'words'>, ...laws: string[]): string =>
  writeSection({ words: 'Text.', ...section }).replace(
    /<notes>|<\/section>/,
    (next) => `<sourceCredit>(${laws.join('; ')}.)</sourceCredit>${next}`,
  );
const cited = (law: string, name: string) =>
  note('shortTitle', `${law}, provided that: “This Act may be cited as the ‘${name}’.”`);

serveIndex(() =>
  packTitles([
    {
      number: '5',
      content: [
        writeSection({
          title: '5',
          number: '551',
          words: 'Definitions.',
          notes: [
            note(
              'shortTitle',
              'This section was originally enacted by act June 11, 1946, ch. 324, popularly known as the “Administrative Procedure Act”.',
            ),
          ],
        }),
        enacted(
          {
            title: '5',
            number: '552a',
            notes: [
              note('shortTitle', 'This section is popularly known as the “Privacy Act”.'),
              cited('Pub. L. 93–579, § 1, Dec. 31, 1974', 'Privacy Act of 1974'),
            ],
          },
          pl('93-579', '§ 3'),
        ),
      ].join(''),
    },
    {
      number: '7',
      content: [
        enacted(
          {
            title: '7',
            number: '601',
            notes: [
              note(
                'shortTitle',
                'Act June 16, 1933, ch. 90, title I, § 8(a), 48 Stat. 199, provided in part that title I of act May 12, 1933, which is classified to this chapter, may for all purposes be referred to as the “Agricultural Adjustment Act.”',
              ),
            ],
          },
          act('1933-05-12', '25', 'May 12, 1933', 'title I, § 1'),
        ),
        enacted(
          {
            title: '7',
            number: '1301',
            notes: [cited('Act Feb. 16, 1938, ch. 30, § 1', 'Agricultural Adjustment Act of 1938')],
          },
          act('1938-02-16', '30', 'Feb. 16, 1938', 'title III, § 301'),
        ),
      ].join(''),
    },
    {
      number: '23',
      content: writeSection({
        title: '23',
        number: '101',
        words: 'Definitions.',
        notes: [
          cited('Pub. L. 114–21, § 1', 'Surface Transportation Extension Act of 2015'),
          cited('Pub. L. 114–41, § 1', 'Surface Transportation Extension Act of 2015, Part II'),
          note('miscellaneous', `${act('1916-07-11', '241', 'July 11, 1916', '§ 5')} applied.`),
        ],
      }),
    },
    {
      number: '29',
      content: [
        enacted(
          {
            title: '29',
            number: '701',
            notes: [cited('Pub. L. 93–112, § 1, Sept. 26, 1973', 'Rehabilitation Act of 1973')],
          },
          pl('93-112', '§ 2'),
        ),
        enacted({ title: '29', number: '794' }, pl('93-112', 'title V, § 504')),
      ].join(''),
    },
    {
      number: '42',
      content: [
        enacted(
          {
            title: '42',
            number: '2000a',
            notes: [
              cited('Pub. L. 88–352, § 1', 'Civil Rights Act of 1964'),
              cited('Pub. L. 90–284, § 1', 'Civil Rights Act of 1968'),
              note(
                'shortTitle',
                'This Act may be cited as the “Utility Act of 1935”. The section was printed twice.',
              ),
              cited('Pub. L. 109–58, § 1', 'Utility Act of 2005'),
            ],
          },
          pl('88-352', 'title II, § 201'),
        ),
        enacted({ title: '42', number: '2000e' }, pl('88-352', 'title VII, § 703')),
        enacted({ title: '42', number: '3601' }, pl('90-284', 'title VIII, § 801')),
        enacted(
          {
            title: '42',
            number: '6901',
            notes: [
              cited(
                'Pub. L. 94–580, § 1, Oct. 21, 1976',
                'Resource Conservation and Recovery Act of 1976',
              ),
              note('miscellaneous', `${pl('94-580', '§ 9001')} required a study.`),
              note('miscellaneous', `${pl('109-58', '§ 3')} required another.`),
            ],
          },
          pl('89-272', 'title II, § 1002'),
        ),
        enacted({ title: '42', number: '6921' }, pl('89-272', 'title II, § 3001')),
        enacted({ title: '42', number: '6991' }, pl('89-272', 'title II, § 9001')),
      ].join(''),
    },
  ]),
);

type Input = z.input<(typeof findReferencesTool)['input']>;

async function find(target: string, rest: Omit<Input, 'target'> = {}) {
  const { data, text } = await call(findReferencesTool, { target, ...rest });
  expect(text).toContain(data.notice);
  return {
    citation: data.target.citation,
    keys: data.references.map(({ foundIn, key }) => `${key.replace('/us/usc/t', '')} ${foundIn}`),
    // What is said of every section of a law stands in front.
    said: data.notice.split('only where it is printed.').at(-1)?.trim(),
  };
}

const REHABILITATION = { citation: 'Pub. L. 93–112, § 504', keys: ['29/s794 source_credit'] };
const NOT_SET_ASIDE =
  'set aside: a law is matched down to its sections, not its titles or subdivisions.';

describe('a section of an act by the name of the act', () => {
  it.each([
    'Rehabilitation Act of 1973 § 504',
    'Rehabilitation Act of 1973, § 504',
    'the Rehabilitation Act of 1973, sec. 504',
    'section 504 of the Rehabilitation Act of 1973',
    'section 504, Rehabilitation Act of 1973',
    '§ 504 of the “Rehabilitation Act of 1973”',
    'Rehabilitation Act of 1973, § 504, 87 Stat. 394 (1973)',
    'section 504 of the Rehabilitation Act of 1973, as amended',
  ])('is found from %j, and the notice gives the law', async (target) => {
    expect(await find(target)).toEqual({
      ...REHABILITATION,
      said: '"Rehabilitation Act of 1973" was looked up as Pub. L. 93–112.',
    });
  });

  it.each([
    ['title V of the Rehabilitation Act of 1973, § 504', 'title V was'],
    ['section 504(a) of title V of the Rehabilitation Act of 1973', '(a) and title V were'],
    ['Rehabilitation Act of 1973, title V, § 504(a)(1)', 'title V and (a)(1) were'],
  ])('is read inside the parts around it: %s', async (target, parts) => {
    expect(await find(target)).toEqual({
      ...REHABILITATION,
      said: `"Rehabilitation Act of 1973" was looked up as Pub. L. 93–112. ${parts} ${NOT_SET_ASIDE}`,
    });
  });

  it.each(['Rehabilitation Act § 504', 'REHABILITATION ACT § 504'])(
    'is found without the year, and the notice adds it: %s',
    async (target) => {
      const { said, ...found } = await find(target);
      expect(found).toEqual(REHABILITATION);
      expect(said).toBe(
        `"${target.replace(' § 504', '')}" was looked up as Pub. L. 93–112 (Rehabilitation Act of 1973).`,
      );
    },
  );

  it('comes from the name as given first, and the notice names the same with a year', async () => {
    expect(await find('Agricultural Adjustment Act § 1')).toEqual({
      citation: 'May 12, 1933, ch. 25, § 1',
      keys: ['7/s601 source_credit'],
      said: '"Agricultural Adjustment Act" was looked up as May 12, 1933, ch. 25. With a year the name also belongs to "Feb. 16, 1938, ch. 30, § 1" (Agricultural Adjustment Act of 1938).',
    });
    expect((await find('Agricultural Adjustment Act of 1938 § 301')).said).toBe(
      '"Agricultural Adjustment Act of 1938" was looked up as Feb. 16, 1938, ch. 30.',
    );
  });

  it('comes from the whole name, though a part of it is one as well', async () => {
    const of2015 = 'Surface Transportation Extension Act of 2015';
    expect((await find(`${of2015}, Part II, § 5`)).citation).toBe('Pub. L. 114–41, § 5');
    expect((await find(`${of2015}, § 5`)).citation).toBe('Pub. L. 114–21, § 5');
    expect((await find(`${of2015}, title I, § 5`)).citation).toBe('Pub. L. 114–21, § 5');
  });

  it('says when another act of the same name has no law', async () => {
    expect((await find('Utility Act § 3')).said).toContain(
      '"Utility Act" was looked up as Pub. L. 109–58 (Utility Act of 2005). OLRC gives no law with Utility Act of 1935.',
    );
  });

  it.each([
    'Rehabilitation Act of 1973, Pub. L. No. 93-112, § 504',
    'Rehabilitation Act of 1973 § 504, Pub. L. 93-112, 87 Stat. 355, 394 (1973)',
    'section 504 of the Rehabilitation Act of 1973 (Public Law 93-112; 87 Stat. 394)',
    'Pub. L. 93-112, § 504 (Rehabilitation Act of 1973)',
  ])('gives way to the law beside the name: %s', async (target) => {
    expect(await find(target)).toEqual({
      ...REHABILITATION,
      said: '"Rehabilitation Act of 1973" was set aside: only Pub. L. 93–112, § 504 is looked up.',
    });
  });
});

describe('a law that rewrote an older one', () => {
  const NAMED =
    '"Resource Conservation and Recovery Act" was looked up as Pub. L. 94–580 (Resource Conservation and Recovery Act of 1976).';
  const OLDER = 'The name stands under a provision that Pub. L. 89–272 enacted:';

  it.each<[rest: Omit<Input, 'target'>, dropped: string]>([
    [{}, 'the section'],
    [{ in: 'source_credit' }, 'the section and in'],
  ])('leads to the older one with %j', async (rest, dropped) => {
    expect(await find('Resource Conservation and Recovery Act § 3001', rest)).toEqual({
      citation: 'Pub. L. 94–580, § 3001',
      keys: [],
      said: `${NAMED} 1 place names this law, none of them its § 3001. Drop ${dropped} to see them. ${OLDER} "Pub. L. 89–272, § 3001" has 1 reference.`,
    });
    expect((await find('Pub. L. 89–272, § 3001', rest)).keys).toEqual(['42/s6921 source_credit']);
  });

  it('does so beside rows that only mention the section', async () => {
    expect(await find('Resource Conservation and Recovery Act § 9001')).toEqual({
      citation: 'Pub. L. 94–580, § 9001',
      keys: ['42/s6901 note'],
      said: `${NAMED} No source credit names Pub. L. 94–580, § 9001. ${OLDER} "Pub. L. 89–272, § 9001" has 1 reference.`,
    });
  });

  it('is not said where the older one has no such section within the filters', async () => {
    const name = 'Resource Conservation and Recovery Act';
    expect((await find(`${name} § 77`)).said).not.toContain(OLDER);
    expect((await find(`${name} § 3001`, { within: '29' })).said).not.toContain(OLDER);
  });
});

describe('a name that leads to no one law', () => {
  const GENERAL =
    'Give a section such as 47 U.S.C. § 230, a law such as Pub. L. 117-228, or a section of a law, by the full name of the act or by its law: "Clean Air Act § 111", "Pub. L. 93-112, § 504". To find the name or the law of an act, call uscode_search_sections with in: "names".';
  const COPY = 'Call again with one of the targets in the message.';
  const UNREAD = 'was not read as a section or a law.';

  it.each([
    [
      'Civil Rights Act § 703',
      '"Civil Rights Act" is the name of 2 laws. 1 of them has a § 703 in a source credit: "Pub. L. 88–352, § 703" (Civil Rights Act of 1964).',
      COPY,
    ],
    [
      'Civil Rights Act § 999',
      '"Civil Rights Act" is the name of 2 laws. No source credit has a § 999 of any of them: "Pub. L. 88–352, § 999" (Civil Rights Act of 1964); "Pub. L. 90–284, § 999" (Civil Rights Act of 1968).',
      COPY,
    ],
    [
      'Civil Rights Act',
      '"Civil Rights Act" is the name of 2 laws. Ask for one of them: "Pub. L. 88–352" (Civil Rights Act of 1964); "Pub. L. 90–284" (Civil Rights Act of 1968).',
      COPY,
    ],
    [
      'Rehabilitation Act of 1974 § 504',
      'OLRC gives no law the name "Rehabilitation Act of 1974". With another year or without one: "Pub. L. 93–112, § 504" (Rehabilitation Act of 1973).',
      COPY,
    ],
    [
      'Privacy Act § 3',
      'OLRC gives no law with the name "Privacy Act". It stands in note 1 of 5 U.S.C. § 552a. With a year it is the name of "Pub. L. 93–579, § 3" (Privacy Act of 1974).',
      COPY,
    ],
    [
      'Rehabilitation Act',
      '"Rehabilitation Act" (Rehabilitation Act of 1973) is a name given with Pub. L. 93–112, which can hold more than the act. Add a section to the name, or ask for "Pub. L. 93–112".',
      GENERAL,
    ],
    [
      'title V of the Rehabilitation Act of 1973',
      '"Rehabilitation Act of 1973" is a name given with Pub. L. 93–112, which can hold more than the act. Add a section to the name, or ask for "Pub. L. 93–112".',
      GENERAL,
    ],
    [
      'Administrative Procedure Act § 10',
      'OLRC gives no law with the name "Administrative Procedure Act". It stands in note 1 of 5 U.S.C. § 551.',
      'To read which law the act was, call uscode_get_section with 5 U.S.C. § 551 in citations and 1 in notes. Then ask for that law with the section.',
    ],
    [
      'Taft-Hartley Act § 10',
      `"Taft-Hartley Act § 10" ${UNREAD} OLRC gives no law the name "Taft-Hartley Act".`,
      GENERAL,
    ],
    [
      'section 5 of this Act',
      `"section 5 of this Act" ${UNREAD} OLRC gives no law the name "this Act".`,
      GENERAL,
    ],
    [
      'Rehabilitation Act of 1973, section 504(a) of title 29',
      '"Rehabilitation Act of 1973, section 504(a) of title 29" can mean 29 U.S.C. § 504(a), or section 504 of an act.',
      'Ask for "29 U.S.C. § 504(a)", or for the section of the act without the title, for example "Clean Air Act § 111".',
    ],
    [
      'as defined in section 1292 of title 33',
      '"as defined in section 1292 of title 33" can mean 33 U.S.C. § 1292, or section 1292 of an act.',
      'Ask for "33 U.S.C. § 1292", or for the section of the act without the title, for example "Clean Air Act § 111".',
    ],
    [
      'Rehabilitation Act §§ 503, 504',
      `"Rehabilitation Act §§ 503, 504" ${UNREAD} A target is one section: ask for one at a time.`,
      GENERAL,
    ],
    [
      'sections 503 and 504 of the Rehabilitation Act',
      `"sections 503 and 504 of the Rehabilitation Act" ${UNREAD} A target is one section: ask for one at a time.`,
      GENERAL,
    ],
    // The words before the last number are no name.
    [
      'R.S. § 1979; R.S. § 1980',
      `"R.S. § 1979; R.S. § 1980" ${UNREAD} A target is one section: ask for one at a time.`,
      GENERAL,
    ],
    [
      'section 504(a), (b) of Pub. L. 93-112',
      `"section 504(a), (b) of Pub. L. 93-112" ${UNREAD}`,
      GENERAL,
    ],
    ['Rehabilitation Act § 504 et seq.', `"Rehabilitation Act § 504 et seq." ${UNREAD}`, GENERAL],
    ['Pub. L. 93-112, § 504 note', `"Pub. L. 93-112, § 504 note" ${UNREAD}`, GENERAL],
  ])('is refused: %s', async (target, message, hint) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(message);
    expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint } });
    // Every target it hands over is one that works.
    for (const [, candidate = ''] of said.matchAll(/"(Pub\. L\. [^"]+)" \(/g)) {
      expect((await find(candidate)).citation).toBe(candidate);
    }
  });

  it('is read in the note that the refusal points to', async () => {
    const { data } = await call(getSectionTool, { citations: ['5 U.S.C. § 551'], notes: ['1'] });
    expect(data.results[0]?.units[0]?.notes?.[0]?.text).toContain('act June 11, 1946, ch. 324');
    expect((await find('June 11, 1946, ch. 324, § 10')).citation).toBe(
      'June 11, 1946, ch. 324, § 10',
    );
  });
});

describe('the other tools', () => {
  it('hand the call over in the words that were given', async () => {
    const words = 'Rehabilitation Act § 504';
    const { data } = await call(getSectionTool, { citations: [words] });
    expect(data.results[0]).toMatchObject({
      outcome: 'unparsed',
      guidance: `That cites a section of an act. Call uscode_find_references with "${words}" to find where it is codified.`,
    });
    const { notice } = await search({ query: words, in: 'names' });
    expect(notice).toContain(
      `This names a section of an act. To find where it is codified, call uscode_find_references with "${words}".`,
    );
    expect((await find(words)).keys).toEqual(REHABILITATION.keys);
  });

  it.each(['Administrative Procedure Act § 10', 'Unknown Act § 5', 'Rehabilitation Act'])(
    'do not where it would be refused: %s',
    async (words) => {
      const { data } = await call(getSectionTool, { citations: [words] });
      expect(data.results[0]?.guidance).toMatch(
        /^Not read as a citation\. For a section of an act,/,
      );
      expect((await search({ query: words })).notice ?? '').not.toContain(
        'names a section of an act',
      );
    },
  );
});
