/**
 * @fileoverview Citations as people write them, sent to the tools that take one. Each answer is held
 * to the same data on both surfaces, and each call that guidance hands over is made as printed.
 * @module tests/tools/cited-forms.tool.test
 */

import type { z } from '@cyanheads/mcp-ts-core';
import { describe, expect, it } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { search } from '../helpers/search-calls.js';
import { serveIndex } from '../helpers/served-index.js';
import { call, fail } from '../helpers/tool-calls.js';
import { packFixtures, packTitles, section } from '../helpers/uslm-index.js';

type SectionInput = z.input<(typeof getSectionTool)['input']>;

const note = (topic: string, heading: string, ...paragraphs: string[]): string =>
  `<note topic="${topic}"><heading>${heading}</heading>${paragraphs.map((text) => `<p>${text}</p>`).join('')}</note>`;
const notes = (...each: string[]) => ({ rest: `<notes type="uscNote">${each.join('')}</notes>` });
const revised = (now: string, old: string) =>
  notes(
    note('historicalAndRevision', 'Historical and Revision Notes', `${now} 5 U.S.C. App. (${old})`),
  );

const TITLE_42 = `<chapter identifier="/us/usc/t42/ch21"><num value="21">CHAPTER 21\u{2014}</num><heading>CIVIL RIGHTS</heading><subchapter identifier="/us/usc/t42/ch21/schI"><num value="I">SUBCHAPTER I\u{2014}</num><heading>GENERALLY</heading>${section('42', '300', 'Grants for family planning.')}${section('42', '300ff', 'Emergency relief for areas with substantial need.')}${section('42', '1983', 'Every person who, under color of any statute, subjects any citizen shall be liable.')}</subchapter><subchapter identifier="/us/usc/t42/ch21/schVI"><num value="VI">SUBCHAPTER VI\u{2014}</num><heading>EQUAL EMPLOYMENT OPPORTUNITIES</heading>${section('42', '2000e', 'For the purposes of this subchapter a person includes one or more individuals.')}</subchapter></chapter>`;

serveIndex(() => [
  ...packFixtures(['usc05a-acts-without-identifiers.xml', 'usc28a-rules-and-forms.xml']),
  ...packTitles([
    {
      number: '5',
      content: [
        section('5', '406', 'Authority.', revised('406', 'IGA \u{a7} 6')),
        section('5', '1005', 'Responsibilities.', revised('1005', 'FACA \u{a7} 6(a), (b)')),
        section('5', '1009', 'Procedures.', revised('1009', 'FACA \u{a7} 10')),
      ].join(''),
    },
    {
      number: '10',
      content: [
        section('10', '252', 'The President may call the militia.'),
        section(
          '10',
          '332',
          'The Secretary may provide support.',
          notes(
            note(
              'priorProvisions',
              'Prior Provisions',
              'A prior section 332 was renumbered section 252 of this title.',
            ),
          ),
        ),
      ].join(''),
    },
    {
      number: '28',
      content: section(
        '28',
        '2255',
        'A prisoner may move the court.',
        notes(
          note('miscellaneous', 'Advisory Committee Note', 'Rule 11 is intended to make clear.'),
          note(
            'miscellaneous',
            'Amendments by Public Law',
            '1976\u{2014}Pub. L. 94\u{2013}426 inserted words.',
            'Rule 11. Certificate of Appealability; Time to Appeal',
          ),
        ),
      ),
    },
    { number: '42', content: TITLE_42 },
  ]),
]);

async function read(citation: string, rest: Omit<SectionInput, 'citations'> = {}) {
  const { data, markdown } = await call(getSectionTool, { citations: [citation], ...rest });
  expect(data.results).toHaveLength(1);
  const [result] = data.results;
  if (!result) throw new Error('unreachable');
  // A client that reads only text gets the same words.
  if (result.guidance !== undefined) expect(markdown.blocks).toContain(result.guidance);
  return result;
}

/** Arguments in the guidance after the name of a tool, read off as a caller would. */
function handedOver<Input>(guidance: string | undefined, tool: string): Input {
  const [, given] = new RegExp(`call ${tool} with (.+)\\.$`, 'i').exec(guidance ?? '') ?? [];
  if (!given) throw new Error(`No call in: ${guidance}`);
  return JSON.parse(`{${given.replace(/(?<=^|, )(\w+)(?=: )/g, '"$1"')}}`) as Input;
}

describe('uscode_get_section', () => {
  it('compares a pasted rule page heading before returning the rule', async () => {
    const page =
      'Rule 702. Testimony by Expert Witnesses | Federal Rules of Evidence | US Law | LII';
    expect(await read(page)).toMatchObject({
      input: page,
      outcome: 'found',
      units: [{ key: '/us/usc/t28a/courtRules/Evid/rule702' }],
    });
    const mismatch = await read('Rule 702. Other | Federal Rules of Evidence');
    expect(mismatch.outcome).toBe('unparsed');
    expect(mismatch.guidance).toContain('Testimony by Expert Witnesses');
  });

  it('returns the section and names the words around it', async () => {
    const result = await read('(42 U.S.C. § 1983 (Civil Rights Act of 1871), as amended)');
    expect(result.outcome).toBe('found');
    expect(result.units.map(({ key }) => key)).toEqual(['/us/usc/t42/s1983']);
    expect(result.guidance).toBe(
      '(Civil Rights Act of 1871) and "as amended" were set aside. The text is current through the release point.',
    );
  });

  it('answers each provision of a list on both surfaces, and hands on the rest', async () => {
    const citations = ['42 U.S.C. § 1983; 10 U.S.C. §§ 252, 332 (2018)'];
    const { data, markdown, text } = await call(getSectionTool, { citations });
    expect(data.results.map(({ input, units }) => [input, units[0]?.key])).toEqual([
      ['42 U.S.C. § 1983', '/us/usc/t42/s1983'],
      ['10 U.S.C. § 252', '/us/usc/t10/s252'],
      ['10 U.S.C. § 332', '/us/usc/t10/s332'],
    ]);
    expect(markdown.blocks).toContain(data.results[1]?.guidance);
    expect(text).toContain('Citation: 10 U.S.C. § 252');
    const one = await call(getSectionTool, { citations, detail: 'full' });
    expect(one.data.deferred).toEqual(['10 U.S.C. §§ 252, 332 (2018)']);
    expect(one.text).toContain('10 U.S.C. §§ 252, 332 (2018)');
  });

  it('leads from an edition to the section that had the number', async () => {
    const { guidance, outcome } = await read('10 U.S.C. § 332 (2012)');
    expect(outcome).toBe('found');
    const [, topics = ''] = /pass notes: (\[.+?\])/.exec(guidance ?? '') ?? [];
    const { units } = await read('10 U.S.C. § 332', { notes: JSON.parse(topics) });
    expect(units[0]?.notes?.map(({ text }) => text)).toEqual([
      'A prior section 332 was renumbered section 252 of this title.',
    ]);
  });

  it.each([
    ['5 U.S.C. App. 2 § 10', ['5 U.S.C. § 1009']],
    ['5 U.S.C. App. 3 § 6', ['5 U.S.C. § 406', '5 U.S.C. § 1005']],
  ])('names the sections whose revision notes list %s', async (citation, sections) => {
    const { guidance, outcome } = await read(citation);
    expect(outcome).toBe('not_found');
    for (const section of sections) {
      expect(guidance).toContain(section);
      expect((await read(section)).outcome).toBe('found');
    }
  });

  it('hands over the call that reads a habeas rule', async () => {
    const { guidance, outcome, units } = await read(
      'Rule 11 of the Rules Governing Section 2255 Proceedings',
    );
    expect([outcome, units]).toEqual(['not_found', []]);
    const { citations, ...rest } = handedOver<SectionInput>(guidance, 'uscode_get_section');
    const answer = await read(citations[0] ?? '', rest);
    const texts = answer.units[0]?.notes?.flatMap(({ text }) => text ?? []);
    expect(texts).toHaveLength(1);
    expect(texts?.[0]).toContain('Rule 11. Certificate of Appealability; Time to Appeal');
  });

  it('sends a whole law on in words the next tool reads', async () => {
    const { guidance, outcome } = await read('Pub. L. 111-203');
    expect(outcome).toBe('unparsed');
    const [, target = ''] = /uscode_find_references with "([^"]+)"/.exec(guidance ?? '') ?? [];
    const { data } = await call(findReferencesTool, { target });
    expect(data.target).toMatchObject({ kind: 'law', citation: 'Pub. L. 111–203' });
  });

  it.each([
    ['R.S.', 'R.S.'],
    ['Rev. Stat.', 'R.S.'],
    ['Act of June 6, 1934, ch. 404', 'June 6, 1934, ch. 404'],
  ])('hands over a name that the next tool reads for %s', async (law, citation) => {
    const { guidance } = await read(law);
    const [, target = ''] = /uscode_find_references with "([^"]+)"/.exec(guidance ?? '') ?? [];
    expect(target).toBe(citation);
    const { data } = await call(findReferencesTool, { target });
    expect(data.target).toMatchObject({ kind: 'law', citation });
  });

  it('takes the heading it prints, and quotes the real one for another', async () => {
    const { markdown, text } = await call(getSectionTool, { citations: ['42 U.S.C. § 1983'] });
    expect(markdown.blocks.length).toBeGreaterThan(0);
    const [, printed = ''] = /^### (.+)$/m.exec(text) ?? [];
    expect(printed).toBe('42 U.S.C. § 1983: Heading');
    const same = await read(printed);
    expect([same.outcome, same.input, same.units[0]?.key, same.guidance]).toEqual([
      'found',
      printed,
      '/us/usc/t42/s1983',
      undefined,
    ]);
    const other = await read('42 U.S.C. § 1983: Another');
    expect([other.outcome, other.units]).toEqual(['unparsed', []]);
    expect(other.guidance).toContain(
      '"Another" after 42 U.S.C. § 1983 is not its heading, which is "Heading".',
    );
  });

  it.each([
    'www.govinfo.gov/link/uscode/42/1983',
    'https://www.law.cornell.edu/uscode/text/42/1983',
  ])('reads the link %s', async (link) => {
    const { guidance, outcome, units } = await read(link);
    expect([outcome, units[0]?.key, guidance]).toEqual(['found', '/us/usc/t42/s1983', undefined]);
  });

  it('reads per-item et seq. and ff. lists on both surfaces, including paged and with signals', async () => {
    const { data, markdown } = await call(getSectionTool, {
      citations: ['42 U.S.C. 300 et seq., 1983 et seq. (2018)'],
    });
    expect(data.results.map(({ outcome, units }) => [outcome, units[0]?.key])).toEqual([
      ['found', '/us/usc/t42/s300'],
      ['found', '/us/usc/t42/s1983'],
    ]);
    const expected =
      'Only the first section is returned. Call uscode_browse_titles with unit /us/usc/t42/ch21/schI for what follows. (2018) was set aside. The text is current through the release point.';
    expect(data.results.map(({ guidance }) => guidance)).toEqual([expected, expected]);
    expect(markdown.blocks).toContain(expected);

    const paged = await call(getSectionTool, {
      citations: ['42 U.S.C. 300 et seq., 1983 et seq. (2018)'],
      detail: 'full',
    });
    expect(paged.data.deferred).toEqual(['42 U.S.C. § 1983 (2018) et seq.']);
    const next = await call(getSectionTool, { citations: paged.data.deferred, detail: 'full' });
    expect(next.data.results[0]?.guidance).toBe(expected);

    const ff = await call(getSectionTool, { citations: ['42 U.S.C. 300 ff., 1983 ff.'] });
    expect(ff.data.results.map(({ outcome, units }) => [outcome, units[0]?.key])).toEqual([
      ['unparsed', undefined],
      ['found', '/us/usc/t42/s1983'],
    ]);
    expect(ff.data.results[0]?.guidance).toContain('42 U.S.C. § 300 et seq. or 42 U.S.C. § 300ff.');
    expect(ff.data.results[1]?.guidance).toContain('/us/usc/t42/ch21/schI');
    expect(ff.markdown.blocks).toContain(ff.data.results[0]?.guidance);
    expect(ff.markdown.blocks).toContain(ff.data.results[1]?.guidance);

    const combined = await call(getSectionTool, {
      citations: ['See 42 U.S.C. 1983 et seq. and 2000e et seq.'],
    });
    expect(combined.data.results.map(({ outcome, units }) => [outcome, units[0]?.key])).toEqual([
      ['found', '/us/usc/t42/s1983'],
      ['found', '/us/usc/t42/s2000e'],
    ]);
    expect(combined.data.results[0]?.guidance).toContain('"See" was set aside.');
    expect(combined.data.results[0]?.guidance).toContain('/us/usc/t42/ch21/schI');
    expect(combined.data.results[1]?.guidance).toContain('/us/usc/t42/ch21/schVI');
  });

  it.each([
    ['See section 1983 of title 42', '/us/usc/t42/s1983'],
    ['See section 1983 of title 42: Heading', '/us/usc/t42/s1983'],
    ['See https://uscode.house.gov/us/usc/t42/s1983/', '/us/usc/t42/s1983'],
    ['See /us/usc/t42/s1983', '/us/usc/t42/s1983'],
    ['See 42 U.S.C. ch. 21', '/us/usc/t42/ch21'],
  ])('reads %s with the signal set aside on both surfaces', async (citation, key) => {
    const result = await read(citation);
    expect(result.outcome).toBe('found');
    expect(result.units[0]?.key).toBe(key);
    expect(result.guidance).toContain(
      '"See" was set aside. The text is current through the release point.',
    );
  });
});

describe('uscode_find_references', () => {
  it.each([
    [
      '42 U.S.C. § 1983 (Civil Rights Act of 1871) (2018)',
      '(Civil Rights Act of 1871) and (2018) were',
    ],
    ['42 U.S.C. § 1983 et seq.', '"et seq." was'],
    ['section 1983 et seq. of title 42', '"et seq." was'],
    ['42 U.S.C. § 1983 ff.', '"ff." was'],
    ['42 U.S.C. § 1983 note', '"note" was'],
    ['See 42 U.S.C. § 1983', '"See" was'],
    ['See section 1983 of title 42', '"See" was'],
    ['See Title 42 section 1983', '"See" was'],
    ['See https://uscode.house.gov/us/usc/t42/s1983/', '"See" was'],
    ['See /us/usc/t42/s1983', '"See" was'],
    ['https://www.govinfo.gov/link/uscode/42/1983?year=2018', '(2018) was'],
    ['/us/usc/t42/s1983 (2018)', '(2018) was'],
  ])('looks up the section in %s, and says what it left out', async (target, parts) => {
    const { data, text } = await call(findReferencesTool, { target });
    expect(data.target).toMatchObject({ kind: 'section', key: '/us/usc/t42/s1983' });
    const said = `${parts} set aside: only 42 U.S.C. § 1983 is looked up.`;
    expect(data.notice).toContain(said);
    expect(text).toContain(said);
  });

  it.each(['42 U.S.C. § 1983: Heading', '42 U.S.C. § 1983 - Heading', '42 U.S.C. § 1983 Heading'])(
    'looks up a section with its heading, and says nothing of it: %s',
    async (target) => {
      const alone = await call(findReferencesTool, { target: '42 U.S.C. § 1983' });
      const { data } = await call(findReferencesTool, { target });
      expect(data).toEqual(alone.data);
      expect(data.target.key).toBe('/us/usc/t42/s1983');
    },
  );

  it('names what is set aside beside a heading', async () => {
    const { data } = await call(findReferencesTool, { target: '42 U.S.C. § 1983: Heading (2018)' });
    expect(data.notice).toContain('(2018) was set aside: only 42 U.S.C. § 1983 is looked up.');
  });

  it('looks up a number that is gone, whatever its heading was', async () => {
    const { data } = await call(findReferencesTool, { target: '42 U.S.C. § 9999: Heading' });
    expect(data.target).toMatchObject({ citation: '42 U.S.C. § 9999', exists: false });
  });

  it.each([
    ['42 U.S.C. § 1983: Another', 'is not its heading, which is "Heading".'],
    ['section 1983 of title 42 - Another', 'is not its heading, which is "Heading".'],
    [
      '42 U.S.C. § 1983: Heading; 42 U.S.C. § 300: Heading',
      'target names more than one provision.',
    ],
  ])('refuses another heading, and several citations: %s', async (target, words) => {
    const { data, message } = await fail(findReferencesTool, { target });
    expect(data.reason).toBe('target_unparsed');
    expect(message).toContain(words);
  });

  it('refuses letters that can be a part of the section number', async () => {
    const { data, message } = await fail(findReferencesTool, { target: '42 U.S.C. § 300 ff.' });
    expect(data.reason).toBe('target_unparsed');
    expect(message).toContain('42 U.S.C. § 300 et seq. or 42 U.S.C. § 300ff.');
  });

  it('refuses a multi-item et seq. list as naming more than one section', async () => {
    const { data, message } = await fail(findReferencesTool, {
      target: '42 U.S.C. 300 et seq., 1983 et seq.',
    });
    expect(data.reason).toBe('target_unparsed');
    expect(message).toBe('target names more than one section. Ask for one at a time.');
  });
});

describe('a unit below a chapter', () => {
  const SUBCHAPTER = '42 U.S.C. ch. 21, subch. VI';

  it('can be browsed', async () => {
    const { data } = await call(browseTitlesTool, { unit: SUBCHAPTER });
    expect(data.unit?.key).toBe('/us/usc/t42/ch21/schVI');
    expect(data.children.map(({ key }) => key)).toEqual(['/us/usc/t42/s2000e']);
  });

  it('can be named with its heading', async () => {
    const unit = '42 U.S.C. ch. 21: Civil rights';
    const { data } = await call(browseTitlesTool, { unit });
    expect(data.unit?.key).toBe('/us/usc/t42/ch21');
    const inside = await search({ query: 'person', in: 'text', within: unit });
    expect(inside.hits.length).toBeGreaterThan(1);
  });

  it('limits a search', async () => {
    const inside = await search({ query: 'person', in: 'text', within: SUBCHAPTER });
    expect(inside.hits.map(({ key }) => key)).toEqual(['/us/usc/t42/s2000e']);
    const everywhere = await search({ query: 'person', in: 'text' });
    expect(everywhere.hits.length).toBeGreaterThan(1);
  });

  it('that does not exist is refused, with the chapter to look in', async () => {
    const { data, message } = await fail(browseTitlesTool, { unit: '42 U.S.C. ch. 21, subch. XX' });
    expect(data.reason).toBe('unit_not_found');
    expect(message).toContain('Call uscode_browse_titles with unit /us/usc/t42/ch21 ');
  });
});
