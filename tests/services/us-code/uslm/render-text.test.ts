/**
 * @fileoverview Tests for the text of a provision: its lines and indentation, footnotes, and
 * outline. The expected words are the ones OLRC prints.
 * @module tests/services/us-code/uslm/render-text.test
 */

import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderNotes } from '@/services/us-code/uslm/notes.js';
import { type RenderedText, renderText } from '@/services/us-code/uslm/render-text.js';
import { readSourceCredit } from '@/services/us-code/uslm/source-credit.js';
import {
  isFootnoteCall,
  plainText,
  type UslmElement,
  type UslmNode,
} from '@/services/us-code/uslm/uslm-node.js';
import type { UslmUnit } from '@/services/us-code/uslm/uslm-reader.js';
import {
  fixtureUnit,
  readFixture,
  readUnits,
  renderUnit,
  renderWritten,
  writtenSection,
} from '../../../helpers/uslm.js';

const NARROW_NO_BREAK_SPACE = '\u{202f}';
const FRACTION_SLASH = '\u{2044}';
const SOFT_HYPHEN = '\u{ad}';

/** Text of a subdivision as the outline cuts it out. */
function slice({ outline, text }: RenderedText, path: string, nth = 1): string {
  const entry = outline.filter(([candidate]) => candidate === path)[nth - 1];
  if (!entry) throw new Error(`The outline holds no ${path}`);
  return text.slice(entry[2], entry[4]);
}

const linesOf = (text: string) => text.split('\n');

describe('lines', () => {
  it('open a level deeper for each subdivision, and a further one for text under a heading', () => {
    const { text } = renderUnit(fixtureUnit('usc26-bare-citations.xml', '/us/usc/t26/s1252'));
    expect(text).toBe(`(a) General rule
  (1) Ordinary income
    Except as otherwise provided in this section, if farm land which the taxpayer has held for less than 10 years is disposed of, the lower of—
    (A) the applicable percentage of the aggregate of the deductions allowed under section 175 (relating to soil and water conservation expenditures) for expenditures made by the taxpayer with respect to the farm land or
    (B) the excess of—
      (i) the amount realized (in the case of a sale, exchange, or involuntary conversion), or the fair market value of the farm land (in the case of any other disposition), over
      (ii) the adjusted basis of such land,
    shall be treated as ordinary income. Such gain shall be recognized notwithstanding any other provision of this subtitle.
  (2) Farm land
    For purposes of this section, the term “farm land” means any land with respect to which deductions have been allowed under section 175 (relating to soil and water conservation expenditures).
  (3) Applicable percentage
    For purposes of this section—
    | If the farm land is disposed of— | The applicable / percentage is— |
    | --- | --- |
    | Within 5 years after the date it was acquired | 100 percent. |
    | Within the sixth year after it was acquired | 80 percent. |
    | Within the seventh year after it was acquired | 60 percent. |
    | Within the eighth year after it was acquired | 40 percent. |
    | Within the ninth year after it was acquired | 20 percent. |
    | 10 years or more years after it was acquired | 0 percent. |
(b) Special rules
  Under regulations prescribed by the Secretary, rules similar to the rules of section 1245 shall be applied for purposes of this section.`);
  });

  it('follow the label when a subdivision has no heading', () => {
    const { text } = renderUnit(fixtureUnit('usc54-heading-footnote.xml', '/us/usc/t54/s308402'));
    expect(linesOf(text)[0]).toMatch(/^\(a\) In General\.\u{2014}$/u);
    const flush = renderUnit(fixtureUnit('usc18-flush-text.xml', '/us/usc/t18/s1001'));
    expect(linesOf(flush.text)[0]).toBe(
      '(a) Except as otherwise provided in this section, whoever, in any matter within the jurisdiction of the executive, legislative, or judicial branch of the Government of the United States, knowingly and willfully\u{2014}',
    );
  });

  it.each([
    [
      'the section',
      '/us/usc/t18/s2326',
      [
        /^A person who is convicted of an offense under section 1028, /,
        /^\(1\) shall be imprisoned for a term of up to 5 years /,
        /^\(2\) in the case of an offense under any of those sections that\u{2014}$/u,
        /^ {2}\(A\) victimized ten or more persons over the age of 55; or$/,
        /^ {2}\(B\) targeted persons over the age of 55,$/,
        /^shall be imprisoned for a term of up to 10 years /,
      ],
    ],
    [
      'a subsection',
      '/us/usc/t18/s1001',
      [
        /^\(a\) Except as otherwise provided/,
        /^ {2}\(1\) falsifies, conceals, or covers up/,
        /^ {2}\(2\) makes any materially false/,
        /^ {2}\(3\) makes or uses any false writing/,
        /^shall be fined under this title, imprisoned not more than 5 years /,
        /^\(b\) Subsection \(a\) does not apply/,
        /^\(c\) With respect to any matter/,
        /^ {2}\(1\) administrative matters, /,
        /^ {2}\(2\) any investigation or review, /,
      ],
    ],
  ])('return to the indentation of %s for flush text', (_, identifier, lines) => {
    const printed = linesOf(renderUnit(fixtureUnit('usc18-flush-text.xml', identifier)).text);
    expect(printed).toHaveLength(lines.length);
    for (const [index, line] of lines.entries()) expect(printed[index]).toMatch(line);
  });

  it('return to a clause five levels down for its flush text', () => {
    const { text } = renderUnit(fixtureUnit('usc08-repeated-subsections.xml', '/us/usc/t8/s1182'));
    expect(linesOf(text).slice(0, 8)).toEqual([
      '(t) [^11] Nonimmigrant professionals; labor attestations',
      '  (1) No alien may be admitted or provided status as a nonimmigrant under section 1101(a)(15)(H)(i)(b1) of this title or section 1101(a)(15)(E)(iii) of this title in an occupational classification unless the employer has filed with the Secretary of Labor an attestation stating the following:',
      '    (A) The employer\u{2014}',
      '      (i) is offering and will offer during the period of authorized employment to aliens admitted or provided status under section 1101(a)(15)(H)(i)(b1) of this title or section 1101(a)(15)(E)(iii) of this title wages that are at least\u{2014}',
      '        (I) the actual wage level paid by the employer to all other individuals with similar experience and qualifications for the specific employment in question; or',
      '        (II) the prevailing wage level for the occupational classification in the area of employment,',
      '      whichever is greater, based on the best information available as of the time of filing the attestation; and',
      '      (ii) will provide working conditions for such a nonimmigrant that will not adversely affect the working conditions of workers similarly employed.',
    ]);
  });

  it('are one for each paragraph of a section without subdivisions', () => {
    const { outline, text } = renderUnit(fixtureUnit('usc01-title-notes.xml', '/us/usc/t1/s1'));
    const lines = linesOf(text);
    expect(lines).toHaveLength(11);
    expect(lines[0]).toBe(
      'In determining the meaning of any Act of Congress, unless the context indicates otherwise\u{2014}',
    );
    expect(lines[1]).toBe(
      'words importing the singular include and apply to several persons, parties, or things;',
    );
    expect(outline).toEqual([]);
  });

  it('are given to a signature, a name, and a role', () => {
    expect(
      renderWritten(
        '<content><p>So ordered.</p><signature><name>Richard Nixon.</name><role>President.</role></signature><p>After.</p></content>',
      ),
    ).toBe('So ordered.\nRichard Nixon.\nPresident.\nAfter.');
  });

  it('break at a line break element and nowhere inside running text', () => {
    expect(
      renderWritten('<content>one\n  two<br/>three <inline>four</inline>\n<b>five</b></content>'),
    ).toBe('one two\nthree four five');
  });

  it('hold a level, a proviso, and the smallest subdivisions as subdivisions', () => {
    expect(
      renderWritten(`<subsection><num value="a">(a)</num><chapeau> Rates:</chapeau>
<level><num value="x">x.</num><content> Level.</content></level>
<proviso><content>Provided, That.</content></proviso>
<item><num value="aa">(aa)</num><chapeau> item</chapeau><subitem><num value="AA">(AA)</num><chapeau> subitem</chapeau><subsubitem><num value="1">(aaa)</num><content> last</content></subsubitem></subitem></item></subsection>`),
    ).toBe(`(a) Rates:
  x. Level.
  Provided, That.
  (aa) item
    (AA) subitem
      (aaa) last`);
  });

  it('print a section that is nested in another at the margin', () => {
    const { outline, text } = renderUnit(
      fixtureUnit('usc25-nested-section.xml', '/us/usc/t25/s5329'),
    );
    const lines = linesOf(text);
    expect(lines.slice(0, 5)).toEqual([
      '(c) Model agreement',
      '  The model agreement referred to in subsection (a)(1) of this section reads as follows:',
      '“SECTION 1. AGREEMENT BETWEEN THE SECRETARY AND THE ______ TRIBAL GOVERNMENT.',
      '  “(a) Authority and Purpose.\u{2014}',
      '    “(1) Authority.\u{2014}',
    ]);
    expect(outline.map(([path]) => path)).toEqual(['c']);
  });
});

describe('characters', () => {
  it('lose their soft hyphens', () => {
    expect(readFixture('usc47-soft-hyphens.xml')).toContain(`dep${SOFT_HYPHEN}ositions`);
    const { text } = renderUnit(fixtureUnit('usc47-soft-hyphens.xml', '/us/usc/t47/s409'));
    expect(text).toContain('All depositions must be promptly filed with the Commission.');
  });

  it('have one space for any run of space characters', () => {
    expect(
      renderWritten(
        `<content> \n\t1${NARROW_NO_BREAK_SPACE}\u{2003} F.\u{a0}\u{2009}Supp. <i> 2d </i> \n 3 </content>`,
      ),
    ).toBe('1 F. Supp. 2d 3');
  });

  it('are joined across elements as the source joins them', () => {
    expect(
      renderWritten('<content>78<i>o</i>\u{2013}3, <b>Bold</b>.<span> And</span> <i/>so</content>'),
    ).toBe('78o\u{2013}3, Bold. And so');
  });

  it.each([
    ['an exponent', 'C<sup>3</sup>H<sup>8</sup>, whether', 'C^3H^8, whether'],
    [
      'a numerator',
      `rate of <sup>1</sup>${FRACTION_SLASH}<sub>30</sub> of`,
      'rate of 1\u{2044}30 of',
    ],
    [
      'a numerator after a whole number',
      `1<sup>3</sup>${FRACTION_SLASH}<sub>32</sub> inches`,
      '1 3\u{2044}32 inches',
    ],
    [
      'a numerator after a spaced number',
      `1 <sup>3</sup>${FRACTION_SLASH}<sub>32</sub>`,
      '1 3\u{2044}32',
    ],
    ['a lowered number', 'H<sub>2</sub>O', 'H2O'],
    ['nothing', 'word<sup/> next', 'word next'],
  ])('print %s that is raised or lowered', (_, source, printed) => {
    expect(renderWritten(`<content>${source}</content>`)).toBe(printed);
  });

  it('print the raised and lowered numbers of two sections as published', () => {
    expect(renderUnit(fixtureUnit('usc37-fraction.xml', '/us/usc/t37/s1004')).text).toContain(
      'for each day of that period at the rate of 1\u{2044}30 of the monthly amount of his pay',
    );
    expect(renderUnit(fixtureUnit('usc15-names-in-text.xml', '/us/usc/t15/s6402')).text).toContain(
      'chemical composition is predominantly C^3H^8, whether recovered',
    );
  });

  it('keep a raised number that only looks like a further call of a footnote', () => {
    const { footnotes, text } = renderUnit(
      fixtureUnit('usc25-nested-section.xml', '/us/usc/t25/s5329'),
    );
    expect(text).toContain('(25 U.S.C. 450 et seq.) ^1 and each provision of this Contract');
    // OLRC links two calls to the one note, and prints a third number that it does not link.
    expect(text.split('[^1]')).toHaveLength(3);
    expect(footnotes).toEqual([{ marker: '1', text: 'See References in Text note below.' }]);
  });

  it('name an image by its file', () => {
    expect(
      renderUnit(fixtureUnit('usc28a-rules-and-forms.xml', '/us/usc/t28a/courtRules/App/6')).text,
    ).toBe('[image: 28ap6.eps]');
    expect(renderWritten('<content>See<img src="2254p1.eps"/>below</content>')).toBe(
      'See [image: 2254p1.eps] below',
    );
  });

  it('leave out a table of contents', () => {
    expect(
      renderWritten(
        '<content>Before<toc><layout><tocItem><column>1.</column></tocItem></layout></toc> after</content>',
      ),
    ).toBe('Before after');
  });
});

describe('footnotes', () => {
  it('are called where they stand, with a letter for a number used before', () => {
    const { footnotes, text } = renderUnit(
      fixtureUnit('usc48-repeated-footnote.xml', '/us/usc/t48/s2199'),
    );
    expect(text).toContain('(as defined in section 632(p)(5) [^1] of title 15).');
    expect(text).toContain('criteria and guidance issued by issued by [^1b] the Administrator');
    expect(footnotes).toEqual([
      { marker: '1', text: 'See References in Text note below.' },
      { marker: '1b', text: 'So in original.' },
    ]);
  });

  it.each([
    [
      'number',
      'usc28-repeated-section.xml',
      '/us/usc/t28/s1932',
      'Another section 1932 is set out after this section.',
    ],
    [
      'heading',
      'usc54-heading-footnote.xml',
      '/us/usc/t54/s308401',
      'So in original. Probably should be capitalized.',
    ],
    [
      'heading of a chapter',
      'usc26-bare-citations.xml',
      '/us/usc/t26/stD/ch38',
      'A new chapter 38 (\u{a7} 4611 et seq.) follows.',
    ],
  ])('on the %s are listed without a call in the text', (_, file, identifier, note) => {
    const { footnotes, text } = renderUnit(fixtureUnit(file, identifier));
    expect(footnotes).toEqual([{ marker: '1', text: note }]);
    expect(text).not.toContain('[^');
  });

  it('on a heading come first, so that the same number in the text takes the letter', () => {
    const unit = writtenSection(
      '<content>Word<ref class="footnoteRef" idref="f2">1</ref><note type="footnote" id="f2"><num>1</num> Second.</note></content>',
    );
    const heading: UslmElement = {
      name: 'heading',
      attributes: {},
      children: [
        'Heading ',
        { name: 'ref', attributes: { class: 'footnoteRef', idref: 'f1' }, children: ['1'] },
        {
          name: 'note',
          attributes: { type: 'footnote', id: 'f1' },
          children: [{ name: 'num', attributes: {}, children: ['1'] }, ' First.'],
        },
      ],
    };
    const { footnotes, text } = renderText(unit.body, { footnotesFrom: [heading] });
    expect(text).toBe('Word[^1b]');
    expect(footnotes).toEqual([
      { marker: '1', text: 'First.' },
      { marker: '1b', text: 'Second.' },
    ]);
  });

  it('called twice keep one marker', () => {
    const { footnotes, text } = renderUnit(
      writtenSection(
        '<content>one<ref class="footnoteRef" idref="f1">1</ref><note type="footnote" id="f1"><num>1</num> So in original.</note> two<ref class="footnoteRef" idref="f1">1</ref></content>',
      ),
    );
    expect(text).toBe('one[^1] two[^1]');
    expect(footnotes).toEqual([{ marker: '1', text: 'So in original.' }]);
  });
});

describe('the outline', () => {
  it('names every subdivision by its path, with its heading', () => {
    const { outline } = renderUnit(fixtureUnit('usc26-bare-citations.xml', '/us/usc/t26/s1252'));
    expect(outline.map(([path, heading]) => [path, heading])).toEqual([
      ['a', 'General rule'],
      ['a/1', 'Ordinary income'],
      ['a/1/A', null],
      ['a/1/B', null],
      ['a/1/B/i', null],
      ['a/1/B/ii', null],
      ['a/2', 'Farm land'],
      ['a/3', 'Applicable percentage'],
      ['b', 'Special rules'],
    ]);
  });

  it('cuts the text of a subdivision out with its flush text', () => {
    const rendered = renderUnit(fixtureUnit('usc26-bare-citations.xml', '/us/usc/t26/s1252'));
    expect(slice(rendered, 'a/1/B/ii')).toBe('      (ii) the adjusted basis of such land,');
    expect(slice(rendered, 'a/1/B')).toBe(`    (B) the excess of\u{2014}
      (i) the amount realized (in the case of a sale, exchange, or involuntary conversion), or the fair market value of the farm land (in the case of any other disposition), over
      (ii) the adjusted basis of such land,
    shall be treated as ordinary income. Such gain shall be recognized notwithstanding any other provision of this subtitle.`);
    expect(slice(rendered, 'b')).toBe(`(b) Special rules
  Under regulations prescribed by the Secretary, rules similar to the rules of section 1245 shall be applied for purposes of this section.`);
  });

  it('reaches the fifth level', () => {
    const rendered = renderUnit(fixtureUnit('usc08-repeated-subsections.xml', '/us/usc/t8/s1182'));
    expect(slice(rendered, 't/1/A/i/II')).toBe(
      '        (II) the prevailing wage level for the occupational classification in the area of employment,',
    );
    expect(linesOf(slice(rendered, 't/1/A/i'))).toHaveLength(4);
    expect(linesOf(slice(rendered, 't/1/A'))).toHaveLength(6);
  });

  it('keeps both subdivisions that share a path', () => {
    const rendered = renderUnit(fixtureUnit('usc08-repeated-subsections.xml', '/us/usc/t8/s1182'));
    expect(rendered.outline.filter(([path]) => path === 't').map(([, heading]) => heading)).toEqual(
      ['Nonimmigrant professionals; labor attestations', 'Foreign residence requirement'],
    );
    expect(slice(rendered, 't/1', 2)).toMatch(/^ {2}\(1\) Except as provided in paragraph \(2\), /);
  });

  it('leaves out subdivisions that belong to a quoted act', () => {
    const rendered = renderUnit(fixtureUnit('usc05-quoted-labels.xml', '/us/usc/t5/s9507'));
    // OLRC gives the quoted paragraphs identifiers of the section they stand in.
    expect(rendered.text).toContain(
      '  “(6) provides each House of Congress with the final version',
    );
    expect(rendered.outline.map(([path]) => path)).toEqual([
      'a',
      'b',
      'b/1',
      'b/2',
      'b/3',
      'b/4',
      'b/5',
      'b/6',
      'b/7',
      'c',
    ]);
    expect(slice(rendered, 'b/6')).toMatch(/^ {2}\(6\) the requirements of paragraphs \(1\)\(A\)/);
  });

  it('says where the first part inside a subdivision opens', () => {
    const { outline, text } = renderUnit(
      fixtureUnit('usc26-bare-citations.xml', '/us/usc/t26/s1252'),
    );
    const opening = (path: string) => {
      const entry = outline.find(([candidate]) => candidate === path);
      return entry && [text.slice(entry[3], entry[3] + 12), entry[3] === entry[4]];
    };
    expect(opening('a')).toEqual(['  (1) Ordina', false]);
    expect(opening('a/1/B')).toEqual(['      (i) th', false]);
    expect(opening('a/1/A')).toEqual(['\n    (B) the', true]);
    expect(opening('b')).toEqual(['', true]);
  });

  it('is empty without the identifier of the unit', () => {
    const unit = fixtureUnit('usc18-flush-text.xml', '/us/usc/t18/s1001');
    expect(renderText(unit.body).outline).toEqual([]);
  });
});

describe('links and dates', () => {
  it.each([
    ['5701\u{2013}570', '7', false],
    ['17', 'o(1)', false],
    ['1395i', '-3(g)', false],
    ['2671', '\u{2013}2680', false],
    ['1983', '\u{2014}see also', true],
    ['1983', ' and 1985', true],
    // The section is 1962d\u{2013}17, which OLRC links as it is printed.
    ['1962(d)', '\u{2013}17(a)', true],
  ])('leave out a link that ends inside a number: %s before %j', (linked, after, isKept) => {
    const { links } = renderUnit(
      writtenSection(
        `<content><ref href="/us/usc/t42/s1">42 U.S.C. ${linked}</ref>${after}</content>`,
      ),
    );
    expect(links).toHaveLength(isKept ? 1 : 0);
  });

  it('are placed on their words, in the innermost subdivision', () => {
    const { links, outline, text } = renderUnit(
      fixtureUnit('usc08-repeated-subsections.xml', '/us/usc/t8/s1182'),
    );
    expect(
      links.map(({ end, entry, href, start }) => [
        href,
        text.slice(start, end),
        entry === undefined ? undefined : outline[entry]?.[0],
      ]),
    ).toEqual([
      ['/us/usc/t8/s1101/a/15/E/iii', 'section 1101(a)(15)(E)(iii) of this title', 't/1'],
      ['/us/usc/t8/s1101/a/15/E/iii', 'section 1101(a)(15)(E)(iii) of this title', 't/1/A/i'],
      ['/us/usc/t8/s1101/a/15/Q/ii/I', 'section 1101(a)(15)(Q)(ii)(I) of this title', 't/1'],
    ]);
  });

  it('are read from both elements OLRC writes them with, and not where they stay on the page', () => {
    const { links, text } = renderUnit(
      writtenSection(
        '<content><p>See <a href="/us/pl/93/633">Pub. L. 93–633</a>,<a href="#TAB_1_0">(1)</a> and <ref href="/us/usc/t1/s1">section 1</ref>.</p></content>',
      ),
    );
    expect(text).toContain('Pub. L. 93–633,(1) and section 1.');
    expect(links.map(({ end, href, start }) => [href, text.slice(start, end)])).toEqual([
      ['/us/pl/93/633', 'Pub. L. 93–633'],
      ['/us/usc/t1/s1', 'section 1'],
    ]);
  });

  it('keep their places after characters that take two units and after held-back spaces', () => {
    const { dates, links, text } = renderUnit(
      writtenSection(
        '<content><p>\u{1d400} </p><p> <ref href="/us/usc/t1/s1"> section  1</ref> on <date date="1996-09-21">Sept. 21, 1996</date></p></content>',
      ),
    );
    expect(links.map(({ end, start }) => text.slice(start, end))).toEqual(['section 1']);
    expect(dates.map(({ date, start }) => [date, text.slice(start)])).toEqual([
      ['1996-09-21', 'Sept. 21, 1996'],
    ]);
  });
});

/** What the renderer adds: brackets, marks, pipes, breaks, and the word before a file name. */
const ADDED = /\[\^\w+\]|\[image: |[\s|\\/:[\]^-]/g;

function characters(text: string): string {
  return Array.from(text.replaceAll(SOFT_HYPHEN, '').replace(ADDED, '')).sort().join('');
}

/** Every character of an element but the numbers of footnote calls. */
function sourceText(nodes: readonly UslmNode[]): string {
  let text = '';
  for (const node of nodes) {
    if (typeof node === 'string') text += node;
    else if (!isFootnoteCall(node)) text += sourceText(node.children);
    if (typeof node !== 'string' && node.name === 'img') {
      text += (node.attributes.src ?? '').replace(/^file:\/+/, '');
    }
  }
  return text;
}

function printedText(unit: UslmUnit): string {
  const { footnotes, text } = renderUnit(unit);
  const credit = unit.credit && readSourceCredit(unit.credit);
  const parts = [unit.number, unit.heading].map((element) => (element ? plainText(element) : ''));
  parts.push(text, credit?.text ?? '');
  const markers = [...footnotes, ...(credit?.footnotes ?? [])];
  for (const note of renderNotes(unit.notes)) {
    parts.push(note.heading ?? '', note.text);
    markers.push(...note.footnotes);
  }
  // The letter that sets a repeated number apart is not in the source.
  for (const { marker, text: words } of markers) parts.push(marker.replace(/\D+$/, ''), words);
  return parts.join('');
}

describe('nothing is lost', () => {
  const files = readdirSync(new URL('../../../fixtures/uslm/', import.meta.url), {
    encoding: 'utf8',
    recursive: true,
  }).filter((name) => name.endsWith('.xml'));

  it.each(files)('between the source and the text, footnotes, and notes of %s', (name) => {
    for (const unit of readUnits(readFixture(name)).units) {
      const notes = unit.notes
        .flatMap((block) => (block.name === 'notes' ? block.children : [block]))
        .filter(
          (note): note is UslmElement =>
            typeof note !== 'string' &&
            note.attributes.role !== 'crossHeading' &&
            !/^Current through [\w\u{2013}-]+$/u.test(plainText(note)),
        );
      const source = [unit.number, unit.heading, unit.credit, ...notes].filter(
        (element) => element !== undefined,
      );
      expect(characters(printedText(unit))).toBe(characters(sourceText([...source, ...unit.body])));
    }
  });
});
