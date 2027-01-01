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
import { packFixtures, packTitles } from '../helpers/uslm-index.js';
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

/** 21 laws, Pub. L. 87–1 to 87–21, of the years from 1960. The first six are reforms. */
const HARBOR_LAWS = Array.from({ length: 21 }, (_, at) => ({
  law: `87-${at + 1}`,
  name: `Harbor Works ${at < 6 ? 'Reform ' : ''}Act of ${1960 + at}`,
}));

serveIndex(() => [
  ...packFixtures([
    'named-units/usc12-secrecy.xml',
    'named-units/usc28-tort-claims.xml',
    'named-units/usc31-secrecy.xml',
  ]),
  ...packTitles([
    {
      number: '46',
      positiveLaw: true,
      content: enacted(
        { title: '46', number: '2412', heading: 'Costs and fees' },
        pl('96-481', 'title II, § 204(a)'),
      ),
    },
    {
      number: '2',
      positiveLaw: false,
      content: enacted(
        {
          title: '2',
          number: '170',
          heading: 'American Television and Radio Archives',
          notes: [
            cited('Pub. L. 94–553, title I, § 113', 'American Television and Radio Archives Act'),
          ],
        },
        pl('94-553', 'title I, § 113'),
      ),
    },
    {
      number: '5',
      positiveLaw: true,
      content: [
        writeSection({
          title: '5',
          number: '504',
          words: 'Costs.',
          notes: [
            note(
              'shortTitle',
              'Pub. L. 96–481, title II, § 201, provided that: “This title [amending <ref href="/us/usc/t46/s2412">section 2412 of Title 46</ref>] may be cited as the ‘Equal Access to Justice Act’.”</p><p>Pub. L. 96–481, title I, § 110, provided that: “This part may be cited as the ‘Small Business Export Expansion Act of 1980’.”',
            ),
          ],
        }),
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
            heading: 'Records maintained on individuals',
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
      positiveLaw: false,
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
      number: '10',
      positiveLaw: true,
      content: [
        enacted(
          {
            title: '10',
            number: '130g',
            heading: 'Oversight of sensitive activities',
            notes: [
              cited('Pub. L. 119–60, § 1', 'Defense Oversight Act'),
              cited('Pub. L. 119–61, § 1', 'Sensitive Activities Act'),
            ],
          },
          pl('119-60', '§ 1051'),
          pl('119-61', '§ 101'),
        ),
        enacted(
          {
            title: '10',
            number: '130g',
            heading: 'Notification requirements for waivers',
          },
          pl('119-60', '§ 1052'),
        ),
      ].join(''),
    },
    {
      number: '17',
      positiveLaw: true,
      content: [
        `<note topic="enacting"><p>This title was enacted by ${pl('94-553', '§ 101', 'Oct. 19, 1976')}.</p></note>`,
        enacted(
          {
            title: '17',
            number: '101',
            heading: 'Definitions',
            notes: [
              cited('Pub. L. 94–553, § 101', 'Copyright Act of 1976'),
              cited('Pub. L. 105–304, § 1', 'Digital Millennium Copyright Act'),
            ],
          },
          pl('94-553', 'title I, § 101'),
        ),
        enacted(
          {
            title: '17',
            number: '103',
            heading: 'Subject matter of copyright: Compilations and derivative works',
          },
          pl('94-553', 'title I, § 101'),
        ),
        enacted(
          {
            title: '17',
            number: '107',
            heading: 'Limitations on exclusive rights: Fair use',
          },
          pl('94-553', 'title I, § 101'),
        ),
        enacted(
          {
            title: '17',
            number: '111',
            heading: 'Limitations on exclusive rights: Secondary transmissions',
          },
          pl('94-553', 'title I, § 101'),
        ),
        enacted(
          {
            title: '17',
            number: '304',
            heading: 'Duration of copyright',
            notes: [
              note('miscellaneous', `${pl('94-553', '§ 107')} governed ad interim copyrights.`),
            ],
          },
          pl('94-553', 'title I, § 101'),
        ),
        enacted(
          {
            title: '17',
            number: '512',
            heading: 'Limitations on liability relating to material online',
          },
          pl('105-304', 'title II, § 202(a)'),
        ),
        writeSection({
          title: '17',
          number: '601',
          status: 'repealed',
          heading: 'Repealed. Pub. L. 111–295, § 4(a), Dec. 9, 2010, 124 Stat. 3180',
        }),
        enacted(
          {
            title: '17',
            number: '1201',
            heading: 'Circumvention of copyright protection systems',
          },
          pl('105-304', 'title I, § 103(a)'),
        ),
      ].join(''),
    },
    {
      number: '18',
      positiveLaw: true,
      content: [
        enacted(
          {
            title: '18',
            number: '921',
            heading: 'Definitions',
            notes: [cited('Pub. L. 90–618, § 1', 'Gun Control Act of 1968')],
          },
          pl('90-351', 'title IV, § 902'),
          pl('90-618', 'title I, § 102'),
        ),
        enacted(
          {
            title: '18',
            number: '922',
            heading: 'Unlawful acts',
          },
          pl('90-351', 'title IV, § 902'),
          pl('90-618', 'title I, § 102'),
        ),
        enacted(
          {
            title: '18',
            number: '2318',
            heading: 'Trafficking in counterfeit labels',
          },
          pl('94-553', '§ 111'),
        ),
        writeSection({
          title: '18',
          number: '3141',
          heading: 'Release and detention authority generally',
          words: 'Authority.',
          notes: [
            cited('Pub. L. 98–473, title II, § 202', 'Bail Reform Act of 1984'),
            cited('Pub. L. 89–465, § 1', 'Bail Reform Act of 1966'),
          ],
        }),
        enacted(
          {
            title: '18',
            number: '3142',
            heading: 'Release or detention of a defendant pending trial',
          },
          pl('98-473', 'title II, § 203(a)'),
        ),
      ].join(''),
    },
    {
      number: '23',
      positiveLaw: true,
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
      number: '25',
      positiveLaw: false,
      content: writeSection({
        title: '25',
        number: '2',
        words: 'Duties.',
        notes: [
          cited(
            'Pub. L. 105–277, § 701',
            'Indian Tribal Tort Claims and Risk Management Act of 1998',
          ),
        ],
      }),
    },
    {
      number: '29',
      positiveLaw: false,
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
      number: '33',
      positiveLaw: false,
      content: enacted(
        {
          title: '33',
          number: '1',
          notes: HARBOR_LAWS.map(({ law, name }) =>
            cited(`Pub. L. ${law.replaceAll('-', '–')}, § 1`, name),
          ),
        },
        pl('87-4', '§ 5'),
        pl('87-2', '§ 5'),
        ...HARBOR_LAWS.slice(0, 6).map(({ law }) => pl(law, '§ 7')),
      ),
    },
    {
      number: '42',
      positiveLaw: false,
      content: [
        enacted(
          {
            title: '42',
            number: '111',
            heading: 'Non-positive-law section with matching number',
          },
          act('1955-07-14', '360', 'July 14, 1955', 'title I, § 111'),
        ),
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
        enacted(
          {
            title: '42',
            number: '7401',
            notes: [cited('Act July 14, 1955, ch. 360, § 1', 'Clean Air Act')],
          },
          act('1955-07-14', '360', 'July 14, 1955', 'title I, § 101'),
        ),
        enacted(
          { title: '42', number: '7411' },
          act('1955-07-14', '360', 'July 14, 1955', 'title I, § 111'),
        ),
      ].join(''),
    },
    {
      number: '50',
      positiveLaw: false,
      content: enacted(
        {
          title: '50',
          number: '1861',
          notes: [
            cited('Pub. L. 107–56, § 1', 'USA PATRIOT Act'),
            cited('Pub. L. 116–94, § 1', 'Temporary Relief from Certain ERISA Requirements Act'),
            cited('Pub. L. 115–336, § 1', '21st Century IDEA'),
            cited('Pub. L. 104–114, § 1', 'Puerto Rico Act'),
          ],
        },
        pl('107-56', 'title II, § 215'),
        pl('116-94', '§ 502'),
      ),
    },
  ]),
]);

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

/**
 * Sends back every target that a message offers. One of the Code is a citation or a key, and is read
 * as well.
 */
async function expectTargetsToWork(message: string): Promise<void> {
  const targets = [...message.matchAll(/"([^"]+)" \(/g)].map(([, target = '']) => target);
  expect(targets.length).toBeGreaterThan(0);
  for (const target of targets) {
    const { citation } = await find(target);
    if (/^Pub\. L\. /.test(target)) {
      expect(citation).toBe(target);
      continue;
    }
    const { data } = await call(getSectionTool, { citations: [target] });
    const [unit] = data.results[0]?.units ?? [];
    expect(unit?.citation).toBe(citation.replace(/\(.*/, ''));
  }
}

const REHABILITATION = { citation: 'Pub. L. 93–112, § 504', keys: ['29/s794 source_credit'] };
describe('a section linked in a short-title clause', () => {
  it('offers a unique credited section and preserves subdivisions', async () => {
    const refusal = await fail(findReferencesTool, {
      target: 'Equal Access to Justice Act § 2412(d)',
    });
    expect(refusal.data.reason).toBe('target_unparsed');
    expect(refusal.message).toContain('"46 U.S.C. § 2412(d)" (Costs and fees)');
    expect(refusal.message).toContain('"Pub. L. 96–481, § 2412"');
  });
  it('keeps other clauses and direct law citations separate', async () => {
    for (const target of [
      'Small Business Export Expansion Act of 1980 § 2412',
      'Pub. L. 96-481, § 2412',
    ]) {
      expect((await find(target)).said).not.toContain('46 U.S.C.');
    }
    expect((await find('Equal Access to Justice Act § 204')).keys).toContain(
      '46/s2412 source_credit',
    );
  });
});
const NOT_SET_ASIDE =
  'set aside. The lookup matches divisions, Roman-numbered titles and sections only.';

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
    ['title V of the Rehabilitation Act of 1973, § 504', ''],
    ['section 504(a) of title V of the Rehabilitation Act of 1973', '(a) was'],
    ['Rehabilitation Act of 1973, title V, § 504(a)(1)', '(a)(1) was'],
  ])('is read inside the parts around it: %s', async (target, parts) => {
    expect(await find(target)).toEqual({
      citation: 'Pub. L. 93–112, title V, § 504',
      keys: REHABILITATION.keys,
      said: `"Rehabilitation Act of 1973" was looked up as Pub. L. 93–112.${parts && ` ${parts} ${NOT_SET_ASIDE}`}`,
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
    expect((await find(`${of2015}, title I, § 5`)).citation).toBe('Pub. L. 114–21, title I, § 5');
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
  it('looks up a title of a named law without a section', async () => {
    expect(await find('title V of the Rehabilitation Act of 1973')).toMatchObject({
      citation: 'Pub. L. 93–112, title V',
      keys: REHABILITATION.keys,
    });
  });
  it.each([
    'Civil Rights Act of 1964, tit. VII, § 703',
    'tit. VII of the Civil Rights Act of 1964, § 703',
    'section 703 of tit. VII of the Civil Rights Act of 1964',
    'Pub. L. No. 88-352, tit. VII, § 703',
  ])('keeps the title of %s', async (target) => {
    const answer = await find(target);
    expect(answer.citation).toBe('Pub. L. 88–352, title VII, § 703');
    expect(answer.keys).toEqual(['42/s2000e source_credit']);
    expect(answer.said).toBe(
      target.startsWith('Pub.')
        ? ''
        : '"Civil Rights Act of 1964" was looked up as Pub. L. 88–352.',
    );
  });
  it.each([
    [
      'tit. 1 of the Clean Air Act, § 111',
      'July 14, 1955, ch. 360, § 111',
      '42/s111 source_credit',
      '"Clean Air Act" was looked up as July 14, 1955, ch. 360. tit. 1 was',
    ],
  ])('reads abbreviated title divisions in %s', async (target, citation, firstKey, prefix) => {
    const answer = await find(target);
    expect(answer.citation).toBe(citation);
    expect(answer.keys).toContain(firstKey);
    expect(answer.said).toBe(`${prefix} ${NOT_SET_ASIDE}`);
  });

  it.each([
    ['Pub. L. 94-553, § 107', 'Pub. L. 94–553, § 107', ['17/s304 note']],
    ['Pub. L. 94-553, § 111', 'Pub. L. 94–553, § 111', ['18/s2318 source_credit']],
    [
      'Digital Millennium Copyright Act § 103',
      'Pub. L. 105–304, § 103',
      ['17/s1201 source_credit'],
    ],
    ['American Television and Radio Archives Act § 107', 'Pub. L. 94–553, § 107', ['17/s304 note']],
    [
      'Clean Air Act § 111',
      'July 14, 1955, ch. 360, § 111',
      ['42/s111 source_credit', '42/s7411 source_credit'],
    ],
    ['Privacy Act of 1974 § 3', 'Pub. L. 93–579, § 3', ['5/s552a source_credit']],
  ])('is not refused as a positive-law section: %s', async (target, citation, keys) => {
    const answer = await find(target);
    expect(answer.citation).toBe(citation);
    expect(answer.keys).toEqual(keys);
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
      'Rehabilitation Act of 1973, tit. 29, § 504',
      '"Rehabilitation Act of 1973, tit. 29, § 504" can mean 29 U.S.C. § 504, or section 504 of an act.',
      'Ask for "29 U.S.C. § 504", or for the section of the act without the title, for example "Clean Air Act § 111".',
    ],
    [
      'Rehabilitation Act of 1973, section 504 of tit. 29',
      '"Rehabilitation Act of 1973, section 504 of tit. 29" can mean 29 U.S.C. § 504, or section 504 of an act.',
      'Ask for "29 U.S.C. § 504", or for the section of the act without the title, for example "Clean Air Act § 111".',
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

  const COPY_CODE =
    'Call again with one of the targets in the message, or read the Code section with uscode_get_section.';

  it.each([
    [
      'section 107 of the Copyright Act',
      '"section 107 of the Copyright Act" can mean "17 U.S.C. § 107" (Limitations on exclusive rights: Fair use), or "Pub. L. 94–553, § 107" (Copyright Act of 1976).',
      ['17 U.S.C. § 107'],
    ],
    [
      'Copyright Act § 111',
      '"Copyright Act § 111" can mean "17 U.S.C. § 111" (Limitations on exclusive rights: Secondary transmissions), or "Pub. L. 94–553, § 111" (Copyright Act of 1976).',
      ['17 U.S.C. § 111'],
    ],
    [
      'Copyright Act § 512',
      '"Copyright Act § 512" can mean "17 U.S.C. § 512" (Limitations on liability relating to material online), or "Pub. L. 94–553, § 512" (Copyright Act of 1976).',
      ['17 U.S.C. § 512'],
    ],
    [
      'Copyright Act § 601',
      '"Copyright Act § 601" can mean "17 U.S.C. § 601" (Repealed. Pub. L. 111–295, § 4(a), Dec. 9, 2010, 124 Stat. 3180), or "Pub. L. 94–553, § 601" (Copyright Act of 1976).',
      ['17 U.S.C. § 601'],
    ],
    [
      'Digital Millennium Copyright Act § 512',
      '"Digital Millennium Copyright Act § 512" can mean "17 U.S.C. § 512" (Limitations on liability relating to material online), or "Pub. L. 105–304, § 512" (Digital Millennium Copyright Act).',
      ['17 U.S.C. § 512'],
    ],
    [
      'Digital Millennium Copyright Act § 1201',
      '"Digital Millennium Copyright Act § 1201" can mean "17 U.S.C. § 1201" (Circumvention of copyright protection systems), or "Pub. L. 105–304, § 1201" (Digital Millennium Copyright Act).',
      ['17 U.S.C. § 1201'],
    ],
    [
      'Gun Control Act of 1968 § 922',
      '"Gun Control Act of 1968 § 922" can mean "18 U.S.C. § 922" (Unlawful acts), or "Pub. L. 90–618, § 922" (Gun Control Act of 1968).',
      ['18 U.S.C. § 922'],
    ],
    [
      'Gun Control Act of 1968 § 922(g)(1)',
      '"Gun Control Act of 1968 § 922(g)(1)" can mean "18 U.S.C. § 922(g)(1)" (Unlawful acts), or "Pub. L. 90–618, § 922" (Gun Control Act of 1968).',
      ['18 U.S.C. § 922(g)(1)'],
    ],
    [
      'Bail Reform Act § 3142',
      '"Bail Reform Act § 3142" can mean "18 U.S.C. § 3142" (Release or detention of a defendant pending trial), or one of these laws: "Pub. L. 98–473, § 3142" (Bail Reform Act of 1984); "Pub. L. 89–465, § 3142" (Bail Reform Act of 1966).',
      ['18 U.S.C. § 3142'],
    ],
    [
      'Privacy Act of 1974 § 552a',
      '"Privacy Act of 1974 § 552a" can mean "5 U.S.C. § 552a" (Records maintained on individuals), or "Pub. L. 93–579, § 552a" (Privacy Act of 1974).',
      ['5 U.S.C. § 552a'],
    ],
    [
      'Defense Oversight Act § 130g',
      '"Defense Oversight Act § 130g" can mean "/us/usc/t10/s130g~1" (Oversight of sensitive activities); "/us/usc/t10/s130g~2" (Notification requirements for waivers), or "Pub. L. 119–60, § 130g" (Defense Oversight Act).',
      ['/us/usc/t10/s130g~1', '/us/usc/t10/s130g~2'],
    ],
    [
      'Defense Oversight Act § 130g(a)',
      '"Defense Oversight Act § 130g(a)" can mean "/us/usc/t10/s130g~1/a" (Oversight of sensitive activities); "/us/usc/t10/s130g~2/a" (Notification requirements for waivers), or "Pub. L. 119–60, § 130g" (Defense Oversight Act).',
      ['/us/usc/t10/s130g~1/a', '/us/usc/t10/s130g~2/a'],
    ],
    [
      'Sensitive Activities Act § 130g',
      '"Sensitive Activities Act § 130g" can mean "/us/usc/t10/s130g~1" (Oversight of sensitive activities), or "Pub. L. 119–61, § 130g" (Sensitive Activities Act).',
      ['/us/usc/t10/s130g~1'],
    ],
  ])(
    'refuses a positive-law act section as ambiguous: %s',
    async (target, message, codeTargets) => {
      const { data, message: said } = await fail(findReferencesTool, { target });
      expect(said).toBe(message);
      expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint: COPY_CODE } });
      // Every handed-over Code section and public-law target works when copied back.
      for (const candidate of codeTargets) {
        const refAnswer = await find(candidate);
        expect(refAnswer.citation).toBeTruthy();
        const { data: secData } = await call(getSectionTool, { citations: [candidate] });
        expect(secData.results[0]?.units.length).toBeGreaterThan(0);
      }
      for (const [, candidate = ''] of said.matchAll(/"(Pub\. L\. [^"]+)" \(/g)) {
        expect((await find(candidate)).citation).toBe(candidate);
      }
    },
  );

  const SECRECY = 'Compliance, exemptions, and summons authority';

  it.each([
    [
      'Federal Tort Claims Act § 2680(a)',
      '"Federal Tort Claims Act § 2680(a)" can mean "28 U.S.C. § 2680(a)" (Exceptions).',
    ],
    [
      'section 551 of the Administrative Procedure Act',
      '"section 551 of the Administrative Procedure Act" can mean "5 U.S.C. § 551" (Heading).',
    ],
    // With the short form that a brief gives the act.
    [
      'Administrative Procedure Act (APA) § 551',
      '"Administrative Procedure Act (APA) § 551" can mean "5 U.S.C. § 551" (Heading).',
    ],
    [
      'Privacy Act § 552a(b)',
      '"Privacy Act § 552a(b)" can mean "5 U.S.C. § 552a(b)" (Records maintained on individuals), or "Pub. L. 93–579, § 552a" (Privacy Act of 1974).',
    ],
    [
      'Bank Secrecy Act § 5318(g)(1)',
      `"Bank Secrecy Act § 5318(g)(1)" can mean "31 U.S.C. § 5318(g)(1)" (${SECRECY}), or "Pub. L. 91–508, § 5318" (Bank Secrecy Act).`,
    ],
    [
      'Bank Secrecy Act § 5328',
      '"Bank Secrecy Act § 5328" can mean "31 U.S.C. § 5328" (Repealed. Pub. L. 116–283, div. F, title LXIII, § 6314(b), Jan. 1, 2021, 134 Stat. 4603), or "Pub. L. 91–508, § 5328" (Bank Secrecy Act).',
    ],
    // A year that OLRC does not print.
    [
      'Administrative Procedure Act of 1946 § 551',
      'OLRC gives no law the name "Administrative Procedure Act of 1946". With another year or without one: "5 U.S.C. § 551" (Administrative Procedure Act: Heading).',
    ],
    [
      'Bank Secrecy Act of 1970 § 5318(g)',
      `OLRC gives no law the name "Bank Secrecy Act of 1970". With another year or without one: "31 U.S.C. § 5318(g)" (Bank Secrecy Act: ${SECRECY}); "Pub. L. 91–508, § 5318" (Bank Secrecy Act).`,
    ],
    [
      'Copyright Act of 1978 § 107',
      'OLRC gives no law the name "Copyright Act of 1978". With another year or without one: "17 U.S.C. § 107" (Copyright Act of 1976: Limitations on exclusive rights: Fair use); "Pub. L. 94–553, § 107" (Copyright Act of 1976).',
    ],
  ])('names the section of the unit that a note calls by the name: %s', async (target, message) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(message);
    expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint: COPY_CODE } });
    await expectTargetsToWork(said);
  });

  it.each([
    [
      'Federal Tort Claims Act § 2501',
      'OLRC gives no law with the name "Federal Tort Claims Act". It stands in note 1 of 28 U.S.C. § 2671.',
      'To read which law the act was, call uscode_get_section with 28 U.S.C. § 2671 in citations and 1 in notes. Then ask for that law with the section.',
    ],
    [
      'Administrative Procedure Act',
      'OLRC gives no law with the name "Administrative Procedure Act". It stands in note 1 of 5 U.S.C. § 551.',
      'To read which law the act was, call uscode_get_section with 5 U.S.C. § 551 in citations and 1 in notes. Then ask for that law with the section.',
    ],
    [
      'Administrative Procedure Act of 1946 § 10',
      'OLRC gives no law the name "Administrative Procedure Act of 1946".',
      GENERAL,
    ],
  ])('names no section outside of it: %s', async (target, message, hint) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(message);
    expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint } });
  });

  it('answers for the law of a name that also stands without one, where no such section is', async () => {
    expect((await find('Bank Secrecy Act § 21')).citation).toBe('Pub. L. 91–508, § 21');
  });
});

describe('a shortened name', () => {
  const COPY_MEANT =
    'If one of the names in the message is the act you mean, call again with its target. Otherwise give the full name of the act or its law.';
  const COPY_MEANT_OR_READ =
    'If one of the names in the message is the act you mean, call again with its target, or read its Code section with uscode_get_section. Otherwise give the full name of the act or its law.';
  const LIST_REFORMS =
    'To list them all, call uscode_search_sections with in: "names", query: "harbor reform act".';

  it.each([
    [
      'Recovery Act § 3001',
      '"Recovery Act". Names with these words: "Pub. L. 94–580, § 3001" (Resource Conservation and Recovery Act of 1976). No source credit has a § 3001 of this law.',
    ],
    [
      'Recovery Act',
      '"Recovery Act". Names with these words: "Pub. L. 94–580" (Resource Conservation and Recovery Act of 1976).',
    ],
    // The one whose section a source credit has stands first.
    [
      'section 801(a) of the RIGHTS ACT',
      '"RIGHTS ACT". Names with these words: "Pub. L. 90–284, § 801" (Civil Rights Act of 1968); "Pub. L. 88–352, § 801" (Civil Rights Act of 1964). Only Pub. L. 90–284 has a § 801 in a source credit.',
    ],
    [
      'See title VII of the Rights Act of 1964, § 703',
      '"Rights Act of 1964". Names with these words: "Pub. L. 88–352, title VII, § 703" (Civil Rights Act of 1964).',
    ],
    // No name with the words has the year.
    [
      'Rights Act of 1999 § 5',
      '"Rights Act of 1999". Names with these words: "Pub. L. 88–352, § 5" (Civil Rights Act of 1964); "Pub. L. 90–284, § 5" (Civil Rights Act of 1968). No source credit has a § 5 of any of these laws.',
    ],
    [
      'Harbor Reform Act § 5(a)',
      `"Harbor Reform Act". Names with these words: "Pub. L. 87–2, § 5" (Harbor Works Reform Act of 1961); "Pub. L. 87–4, § 5" (Harbor Works Reform Act of 1963). 6 laws have names with these words, 2 of them with a § 5 in a source credit. ${LIST_REFORMS}`,
    ],
  ])('is refused with the laws whose names hold its words: %s', async (target, message) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(`OLRC gives no law the name ${message}`);
    expect(data).toMatchObject({ reason: 'target_unparsed', recovery: { hint: COPY_MEANT } });
    await expectTargetsToWork(said);
  });

  it.each([
    [
      'Tort Claims Act § 2680(a)',
      '"Tort Claims Act". Names with these words: "28 U.S.C. § 2680(a)" (Federal Tort Claims Act: Exceptions); "Pub. L. 105–277, § 2680" (Indian Tribal Tort Claims and Risk Management Act of 1998). No source credit has a § 2680 of this law.',
    ],
    // No name with these words has a law.
    [
      'Procedure Act § 551',
      '"Procedure Act". Names with these words: "5 U.S.C. § 551" (Administrative Procedure Act: Heading).',
    ],
    [
      'Millennium Act § 512(c)',
      '"Millennium Act". Names with these words: "17 U.S.C. § 512(c)" (Digital Millennium Copyright Act: Limitations on liability relating to material online); "Pub. L. 105–304, § 512" (Digital Millennium Copyright Act). No source credit has a § 512 of this law.',
    ],
    [
      'Oversight Act § 130g(a)',
      '"Oversight Act". Names with these words: "/us/usc/t10/s130g~1/a" (Defense Oversight Act: Oversight of sensitive activities); "/us/usc/t10/s130g~2/a" (Defense Oversight Act: Notification requirements for waivers); "Pub. L. 119–60, § 130g" (Defense Oversight Act). No source credit has a § 130g of this law.',
    ],
  ])('names first a section of the Code that the number can mean: %s', async (target, message) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(`OLRC gives no law the name ${message}`);
    expect(data).toMatchObject({
      reason: 'target_unparsed',
      recovery: { hint: COPY_MEANT_OR_READ },
    });
    await expectTargetsToWork(said);
  });

  it.each([
    [
      'Harbor Reform Act § 7',
      `6 laws have names with these words, 6 of them with a § 7 in a source credit. ${LIST_REFORMS}`,
    ],
    [
      'Harbor Reform Act § 9',
      `6 laws have names with these words, and no source credit has a § 9 of any of them. ${LIST_REFORMS}`,
    ],
    ['Harbor Reform Act', `6 laws have names with these words. ${LIST_REFORMS}`],
    [
      'Harbor Act § 5',
      '21 laws have names with these words. To list them all, call uscode_search_sections with in: "names", query: "harbor act".',
    ],
  ])('of many laws gets their count and the search for them: %s', async (target, message) => {
    const { data, message: said } = await fail(findReferencesTool, { target });
    const name = target.split(' §')[0];
    expect(said).toBe(`OLRC gives no law the name "${name}". ${message}`);
    expect(data).toMatchObject({
      reason: 'target_unparsed',
      recovery: { hint: expect.stringMatching(/^Give a section such as/) },
    });
    const [, given = ''] = /call uscode_search_sections with (.+)\.$/.exec(said) ?? [];
    const input = JSON.parse(`{${given.replace(/(\w+)(?=: )/g, '"$1"')}}`);
    const { hits, totalCount } = await search({ ...input, limit: 100 });
    const count = Number(/(\d+) laws/.exec(said)?.[1]);
    expect(totalCount).toBe(count);
    expect(new Set(hits.map(({ law }) => law)).size).toBe(count);
  });

  it.each([
    ['Tort Claims Act', '"Pub. L. 105–277"', ''],
    ['Tort Claims Act § 1', '"Pub. L. 105–277, § 1"', ' No source credit has a § 1 of this law.'],
  ])('gets the names without a law as well: %s', async (target, law, credit) => {
    const { message } = await fail(findReferencesTool, { target });
    expect(message).toBe(
      `OLRC gives no law the name "Tort Claims Act". Names with these words: ${law} (Indian Tribal Tort Claims and Risk Management Act of 1998).${credit} Without a law: Federal Tort Claims Act (note 1 of 28 U.S.C. § 2671).`,
    );
    await expectTargetsToWork(message);
  });

  it.each([
    ['PATRIOT Act § 215', '"PATRIOT Act". Names with these words: "Pub. L. 107–56, § 215"'],
    ['Patriot Act § 215', '"Patriot Act". Names with these words: "Pub. L. 107–56, § 215"'],
    ['PATRIOT Act', '"PATRIOT Act". Names with these words: "Pub. L. 107–56"'],
  ])('can be the acronym that closes the name: %s', async (target, message) => {
    const { message: said } = await fail(findReferencesTool, { target });
    expect(said).toBe(`OLRC gives no law the name ${message} (USA PATRIOT Act).`);
    await expectTargetsToWork(said);
  });

  it.each([
    // The law is about the act that the acronym means, and even has the section.
    'ERISA § 502',
    'erisa § 502',
    // An act that is called the same, and has no such section.
    'IDEA § 614',
    'PATRIOT Act § 614',
    // The letters of a word that is no acronym.
    'RICO Act § 1962',
  ])('is no guess at an act for an acronym alone: %s', async (target) => {
    const { data, message } = await fail(findReferencesTool, { target });
    const name = target.split(' §')[0];
    expect(message).toBe(
      `"${target}" was not read as a section or a law. OLRC gives no law the name "${name}".`,
    );
    expect(data).toMatchObject({
      recovery: { hint: expect.stringMatching(/^Give a section such as/) },
    });
  });

  it('is refused the same way where a part of the Code is given', async () => {
    const { message } = await fail(findReferencesTool, {
      target: 'Recovery Act § 3001',
      within: '29',
    });
    expect(message).toContain('"Pub. L. 94–580, § 3001"');
  });

  it.each([
    ['Harbor Reform Act §§ 5, 7', ' A target is one section: ask for one at a time.'],
    [
      'sections 5 and 7 of the Harbor Reform Act',
      ' A target is one section: ask for one at a time.',
    ],
    ['Harbor Reform Act § 5 note', ''],
    ['Pub. L. 87-2 and the Harbor Reform Act, § 5', ''],
    ['an Act § 3', ' OLRC gives no law the name "an Act".'],
    ['Act of 1961 § 5', ' OLRC gives no law the name "Act of 1961".'],
    ['OR § 5', ' OLRC gives no law the name "OR".'],
    ['Harb Reform Act § 5', ' OLRC gives no law the name "Harb Reform Act".'],
    ['New York Penal Law § 125.25', ' OLRC gives no law the name "New York Penal Law".'],
    // No law has the name, and no section of the Code the number.
    ['Procedure Act § 10', ' OLRC gives no law the name "Procedure Act".'],
    ['Procedure Act', ''],
  ])('is not looked for in %s', async (target, why) => {
    const { message } = await fail(findReferencesTool, { target });
    expect(message).toBe(`"${target}" was not read as a section or a law.${why}`);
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

  it.each([
    'Federal Tort Claims Act § 2680(a)',
    'Administrative Procedure Act of 1946 § 551',
    'Federal Tort Claims Act (FTCA) § 2680(a)',
  ])('do so for a name that leads to a section of the Code alone: %s', async (words) => {
    const { data } = await call(getSectionTool, { citations: [words] });
    expect(data.results[0]?.guidance).toBe(
      `That cites a section of an act. Call uscode_find_references with "${words}" to find where it is codified.`,
    );
    expect((await search({ query: words, in: 'names' })).notice).toContain(
      `This names a section of an act. To find where it is codified, call uscode_find_references with "${words}".`,
    );
  });

  it.each([
    'Administrative Procedure Act § 10',
    'Administrative Procedure Act of 1946 § 10',
    'Unknown Act § 5',
    'Rehabilitation Act',
    // Refused with names that hold its words, which can be those of another act.
    'Recovery Act § 3001',
  ])('do not where it would be refused: %s', async (words) => {
    const { data } = await call(getSectionTool, { citations: [words] });
    expect(data.results[0]?.guidance).toMatch(/^Not read as a citation\. For a section of an act,/);
    expect((await search({ query: words })).notice ?? '').not.toContain(
      'names a section of an act',
    );
  });
});
