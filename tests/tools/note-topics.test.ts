/**
 * @fileoverview Tests for how a topic that a caller gives is compared with OLRC's: what makes no
 * difference, what does, and that every topic of the Code stays apart from the others.
 * @module tests/tools/note-topics.test
 */

import { describe, expect, it } from 'vitest';
import { readTopics, topicKey } from '@/mcp-server/tools/shared/note-topics.js';
import { countWork } from '../helpers/work-meter.js';

/** Every topic of release point 119-162not155. */
const TOPICS =
  'effectiveDateOfAmendment miscellaneous amendments referencesInText removalDescription codification effectiveDate historicalAndRevision priorProvisions transferOfFunctions shortTitleOfAmendment changeOfName executiveOrder shortTitle definitions savings delegationOfFunctions prospectiveAmendment repeals separability terminationDate similarProvisions dispositionOfSections constitutionality reorganizationPlan enacting appropriations derivation retroactiveDate crossReferences historical executiveMemo transferOfFunctionsDate executiveProclamation'.split(
    ' ',
  );

/** `priorProvisions` as the words of a heading: `Prior Provisions`. */
const asHeading = (topic: string) =>
  topic.replace(/[A-Z]/g, ' $&').replace(/^./, (first) => first.toUpperCase());

describe('a topic', () => {
  it('stays apart from each of the others', () => {
    expect(TOPICS).toHaveLength(34);
    expect(new Set(TOPICS.map(topicKey)).size).toBe(34);
  });

  it.each(TOPICS)('is known however it is spaced, joined, and capitalized: %s', (topic) => {
    const heading = asHeading(topic);
    const one = topic.replace(/s$/, '');
    const given = [
      topic,
      topic.toUpperCase(),
      heading,
      heading.toLowerCase().replaceAll(' ', '_'),
      heading.replaceAll(' ', '-'),
      `  ${heading.replaceAll(' ', ' \n')}\t`,
      one,
      `${one}s`,
      `${asHeading(one)}S`,
    ];
    expect(readTopics(given, TOPICS)).toEqual({ known: [topic], unknown: [] });
  });

  it.each([
    'effective',
    'effective%',
    'effectiveDate*',
    'amendmentss',
    'amendments.',
    'prior\u{2013}provisions',
    'effectiveDatesOfAmendment',
    'statutoryNotes',
    'savingsProvision',
    'severability',
    'all',
    's',
    '-',
    '_ s',
    '__proto__',
    'constructor',
  ])('is not known by anything else: %s', (given) => {
    expect(readTopics([given], TOPICS)).toEqual({ known: [], unknown: [given] });
  });

  it('comes back once, and in the order given', () => {
    const given = ['nonsense', 'Repeal', 'amendment', 'other', 'repeals', 'nonsense', 'AMENDMENTS'];
    expect(readTopics(given, TOPICS)).toEqual({
      known: ['repeals', 'amendments'],
      unknown: ['nonsense', 'other'],
    });
    expect(readTopics([], TOPICS)).toEqual({ known: [], unknown: [] });
    expect(readTopics(['amendments'], [])).toEqual({ known: [], unknown: ['amendments'] });
  });

  it.each([
    ['spaces', (length: number) => ' '.repeat(length)],
    ['spaces with a letter at the end', (length: number) => `${' '.repeat(length)}x`],
    ['closing letters', (length: number) => 's'.repeat(length)],
    ['closing letters and one that is not', (length: number) => `${'s'.repeat(length)}x`],
    ['signs in turn', (length: number) => '_- s'.repeat(length / 4)],
    ['one long word', (length: number) => 'a'.repeat(length)],
  ])('is read in time that grows with its length: %s', (_, textOf) => {
    const workOf = (length: number) => countWork(() => topicKey(textOf(length)));
    const small = Math.max(workOf(5_000), 5_000);
    expect(workOf(320_000)).toBeLessThan(small * 64 * 1.5);
  });
});
