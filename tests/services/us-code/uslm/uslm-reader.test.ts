/**
 * @fileoverview Tests for the reader of USLM files: which elements are units, the order they come
 * in, and what makes a file incomplete.
 * @module tests/services/us-code/uslm/uslm-reader.test
 */

import { describe, expect, it } from 'vitest';
import { plainText } from '@/services/us-code/uslm/uslm-node.js';
import { UslmError, type UslmUnit } from '@/services/us-code/uslm/uslm-reader.js';
import {
  findUnit,
  readFixture,
  readUnits,
  renderUnit,
  titleFile,
  WRITTEN_SECTION,
} from '../../../helpers/uslm.js';

const inDocumentOrder = (units: readonly UslmUnit[]) => [...units].sort((a, b) => a.id - b.id);

/** Kind, identifier, and depth of every unit, in document order. */
const outlineOf = (name: string) =>
  inDocumentOrder(readUnits(readFixture(name)).units).map(
    ({ depth, identifier, kind }) => `${'  '.repeat(depth)}${kind} ${identifier ?? '-'}`,
  );

describe('what a file says about itself', () => {
  it.each([
    ['usc01-title-notes.xml', { number: '1', positiveLaw: true }],
    ['usc26-bare-citations.xml', { number: '26', positiveLaw: false }],
    ['usc05a-acts-without-identifiers.xml', { number: '5a', positiveLaw: false }],
    ['usc50a-eliminated.xml', { number: '50a', positiveLaw: false }],
  ])('is its title, its standing, and its release point: %s', (name, said) => {
    expect(readUnits(readFixture(name)).meta).toEqual({
      ...said,
      releasePoint: '119-162not155',
    });
  });

  it('must name a title and a release point', () => {
    const file = titleFile({ content: '' });
    expect(() => readUnits(file.replace(/<docNumber>.*?<\/docNumber>/, ''))).toThrow(UslmError);
    expect(() =>
      readUnits(file.replace(/<docPublicationName>.*?<\/docPublicationName>/, '')),
    ).toThrow(UslmError);
    expect(() => readUnits(file.replace('<docNumber>10<', '<docNumber>ten<'))).toThrow(UslmError);
  });

  it('must come before its text', () => {
    const file = titleFile({ content: '' });
    const meta = /<meta>.*?<\/meta>/s.exec(file)?.[0] ?? '';
    expect(() => readUnits(file.replace(meta, '').replace('</main>', `</main>${meta}`))).toThrow(
      UslmError,
    );
  });
});

describe('the units of a file', () => {
  it('are the elements whose ancestors are all hierarchy elements', () => {
    expect(outlineOf('usc26-bare-citations.xml')).toEqual([
      'title /us/usc/t26',
      '  subtitle /us/usc/t26/stA',
      '    chapter /us/usc/t26/stA/ch1',
      '      subchapter /us/usc/t26/stA/ch1/schP',
      '        part /us/usc/t26/stA/ch1/schP/ptIV',
      '          section /us/usc/t26/s1245',
      '          section /us/usc/t26/s1252',
      '  subtitle /us/usc/t26/stD',
      '    chapter /us/usc/t26/stD/ch38',
      '      section /us/usc/t26/s4521',
      '      section /us/usc/t26/s4531 /us/usc/t26/s4532',
      '      section /us/usc/t26/s4551...4553',
      '    chapter /us/usc/t26/stD/ch38',
      '      subchapter /us/usc/t26/stD/ch38/schC',
      '        section /us/usc/t26/s4671',
    ]);
  });

  it('do not include a section nested in a section', () => {
    expect(outlineOf('usc25-nested-section.xml')).toEqual([
      'title /us/usc/t25',
      '  chapter /us/usc/t25/ch1',
      '    section /us/usc/t25/s1',
      '  chapter /us/usc/t25/ch46',
      '    subchapter /us/usc/t25/ch46/schI',
      '      section /us/usc/t25/s5329',
    ]);
  });

  it('do not include a section that a note quotes', () => {
    const { units } = readUnits(readFixture('usc21-unquoted-name.xml'));
    expect(units.map(({ kind }) => kind)).toEqual(['section', 'subchapter', 'chapter', 'title']);
    expect(findUnit(units, '/us/usc/t21/s301').notes).toHaveLength(1);
  });

  it('are found in an appendix, which has no main element', () => {
    expect(outlineOf('usc05a-acts-without-identifiers.xml')).toEqual([
      'appendix /us/usc/t5a',
      '  compiledAct -',
      '    section -',
      '    section -',
      '  reorganizationPlans /us/usc/t5a/reorgPlans',
      '    reorganizationPlan /us/usc/t5a/reorgPlan/1949/1',
      '    reorganizationPlan /us/usc/t5a/reorgPlan/1953/4',
    ]);
    expect(outlineOf('usc50a-eliminated.xml')).toEqual(['appendix -']);
  });

  it('include the levels and titles that divide court rules', () => {
    expect(outlineOf('usc28a-rules-and-forms.xml')).toEqual([
      'appendix /us/usc/t28a',
      '  courtRules /us/usc/t28a/courtRules/App',
      '    title /us/usc/t28a/courtRules/App/tII',
      '      courtRule /us/usc/t28a/courtRules/App/rule5.1',
      '    level -',
      '      level /us/usc/t28a/courtRules/App/Form /us/usc/t28a/courtRules/App/1',
      '      level /us/usc/t28a/courtRules/App/6',
      '  courtRules /us/usc/t28a/courtRules/Civil',
      '    title /us/usc/t28a/courtRules/Civil/tI',
      '      courtRule /us/usc/t28a/courtRules/Civil/rule1',
      '    level -',
      '      courtRule /us/usc/t28a/courtRules/Civil/ruleA',
      '    level -',
      '      courtRule /us/usc/t28a/courtRules/Civil/rule1',
      '  courtRules /us/usc/t28a/courtRules/Evid',
      '    article /us/usc/t28a/courtRules/Evid/aVII',
      '      courtRule /us/usc/t28a/courtRules/Evid/rule702',
    ]);
  });

  it('do not include a level inside a section', () => {
    const section = `<section identifier="${WRITTEN_SECTION}"><num value="1">§ 1.</num><level><content>Words.</content></level></section>`;
    const { units } = readUnits(titleFile({ content: section }));
    expect(units.map(({ kind }) => kind)).toEqual(['section', 'title']);
  });

  it('come when they close, after the units inside them, with an open parent', () => {
    const { units } = readUnits(readFixture('usc10-placeholders.xml'));
    const seen = new Set<UslmUnit>();
    for (const unit of units) {
      if (unit.parent) {
        expect(seen.has(unit.parent)).toBe(false);
        expect(unit.parent.number).toBeDefined();
      }
      seen.add(unit);
    }
    expect(units.at(-1)?.kind).toBe('title');
  });

  it('are numbered in document order, on from the file before', () => {
    const { lastId, units } = readUnits(readFixture('usc28-repeated-section.xml'), { lastId: 100 });
    const ordered = inDocumentOrder(units);
    expect(ordered.map(({ id }) => id)).toEqual([101, 102, 103, 104, 105]);
    expect(ordered.map(({ last }) => last)).toEqual([105, 105, 105, 104, 105]);
    expect(ordered.map(({ position }) => position)).toEqual([1, 1, 1, 1, 2]);
    expect(ordered.map(({ kind }) => kind)).toEqual([
      'title',
      'part',
      'chapter',
      'section',
      'section',
    ]);
    expect(lastId).toBe(105);
  });

  it('keep the state OLRC gives a placeholder', () => {
    const { units } = readUnits(readFixture('usc10-placeholders.xml'));
    expect(
      inDocumentOrder(units)
        .filter(({ kind }) => kind === 'section')
        .map(({ identifier, status }) => [identifier, status]),
    ).toEqual([
      ['/us/usc/t10/s114a', 'renumbered'],
      ['/us/usc/t10/s883', undefined],
      ['/us/usc/t10/s929a', 'unknown'],
      ['/us/usc/t10/s2891', undefined],
      ['/us/usc/t10/s2891 /us/usc/t10/s2892', 'repealed'],
    ]);
  });

  it('leave the table of contents of a title out of its content', () => {
    const { units } = readUnits(readFixture('usc01-title-notes.xml'));
    const title = findUnit(units, '/us/usc/t1');
    expect(readFixture('usc01-title-notes.xml')).toContain('Rules of construction</column>');
    expect(title.body).toEqual([]);
    expect(title.notes.map(({ attributes, name }) => attributes.topic ?? name)).toEqual([
      'enacting',
      'miscellaneous',
      'notes',
    ]);
  });
});

describe('text in pieces', () => {
  /** Sizes around the limit at which the parser gives up its text, and far below it. */
  const LONG = `${'The Secretary shall report. '.repeat(3_000)}End of the report.`;
  const section = (words: string) =>
    titleFile({
      content: `<section identifier="${WRITTEN_SECTION}"><num value="1">§ 1.</num><content>${words}</content></section>`,
    });
  const textOf = (xml: string, chunkLength?: number) =>
    renderUnit(findUnit(readUnits(xml, chunkLength ? { chunkLength } : {}).units, WRITTEN_SECTION))
      .text;

  it.each([undefined, 65_536, 65_537, 40_000, 999])(
    'is whole when it is longer than the parser holds, read %s characters at a time',
    (chunkLength) => {
      expect(LONG.length).toBeGreaterThan(65_536);
      expect(textOf(section(LONG), chunkLength) === LONG).toBe(true);
    },
  );

  it.each([1, 2, 3, 4, 5])('keeps an entity that is cut after %i of its characters', (taken) => {
    const xml = section(`${'x'.repeat(65_530)} AT&amp;T &#167; 5 &lt;b&gt; end`);
    const boundary = xml.indexOf('&amp;') + taken;
    expect(textOf(xml, boundary)).toBe(`${'x'.repeat(65_530)} AT&T \u{a7} 5 <b> end`);
  });

  it('keeps an entity that falls where the parser gives up its text', () => {
    for (let before = 65_530; before <= 65_540; before++) {
      const xml = section(`${'x'.repeat(before)}&amp;${'y'.repeat(70_000)}`);
      expect(textOf(xml) === `${'x'.repeat(before)}&${'y'.repeat(70_000)}`).toBe(true);
    }
  });

  it.each([1, 2, 3, 61])(
    'gives the same units when a file comes %i characters at a time',
    (step) => {
      const whole = readUnits(readFixture('usc48-repeated-footnote.xml'));
      const pieces = readUnits(readFixture('usc48-repeated-footnote.xml'), { chunkLength: step });
      expect(pieces.meta).toEqual(whole.meta);
      expect(pieces.units.map(renderUnit)).toEqual(whole.units.map(renderUnit));
      expect(pieces.units.map(({ heading }) => heading && plainText(heading))).toEqual(
        whole.units.map(({ heading }) => heading && plainText(heading)),
      );
    },
  );
});

describe('a file that is not a whole title', () => {
  const whole = readFixture('usc16-law-in-heading.xml');

  it('fails when its root element never closes', () => {
    expect(() => readUnits(whole.replace('</uscDoc>', ''))).toThrow(UslmError);
  });

  it.each(['</section>', '</title>', '<notes'])('fails when it is cut before %s', (mark) => {
    expect(() => readUnits(whole.slice(0, whole.indexOf(mark)))).toThrow(UslmError);
  });

  it.each([
    ['holds nothing', ''],
    ['is an HTML page', '<!DOCTYPE html><html><head><meta charset="utf-8"></head></html>'],
    ['closes an element it did not open', whole.replace('<main>', '')],
    ['has an entity XML does not define', whole.replace('Repealed.', 'Repealed.&nbsp;')],
    ['has a bare ampersand', whole.replace('Repealed.', 'Repealed & gone.')],
  ])('fails when it %s', (_, xml) => {
    expect(() => readUnits(xml)).toThrow(UslmError);
  });

  it('fails when elements are nested deeper than any title nests them', () => {
    const nested = (depth: number) =>
      titleFile({
        content: `<section>${'<i>'.repeat(depth)}deep${'</i>'.repeat(depth)}</section>`,
      });
    expect(() => readUnits(nested(100))).not.toThrow();
    expect(() => readUnits(nested(300))).toThrow(UslmError);
  });
});
