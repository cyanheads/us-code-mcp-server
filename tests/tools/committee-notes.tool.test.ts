/**
 * @fileoverview Citations of an advisory committee's note, sent to the tool that reads one: the notes
 * that the answer names are passed back as printed. Civil Rule 19 is cut from OLRC's XML.
 * @module tests/tools/committee-notes.tool.test
 */

import { describe, expect, it } from 'vitest';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { serveIndex } from '../helpers/served-index.js';
import { call } from '../helpers/tool-calls.js';
import { packFixtures } from '../helpers/uslm-index.js';

serveIndex(() => packFixtures(['committee-notes/usc28a-civil-rule-19.xml']));

async function read(citation: string, rest: { detail?: 'outline'; notes?: string[] } = {}) {
  const { data, markdown } = await call(getSectionTool, { citations: [citation], ...rest });
  const [result] = data.results;
  if (!result) throw new Error('unreachable');
  if (result.guidance !== undefined) expect(markdown.blocks).toContain(result.guidance);
  return result;
}

describe("a citation of an advisory committee's note", () => {
  it('hands over every note that carries it, one without text among them', async () => {
    const citation = "Fed. R. Civ. P. 19 advisory committee's note to 1966 amendment";
    const { guidance, outcome, units } = await read(citation);
    expect([outcome, units[0]?.citation]).toEqual(['found', 'Fed. R. Civ. P. 19']);
    const [, given = ''] = /Pass detail: "outline", notes: (\[.+?\])/.exec(guidance ?? '') ?? [];
    expect(given).toBe('["2", "3", "4", "5"]');
    const answer = await read(citation, { detail: 'outline', notes: JSON.parse(given) });
    const texts = answer.units[0]?.notes?.flatMap(({ number, text }) =>
      text === undefined ? [] : [[number, text.length > 0]],
    );
    expect(texts).toEqual([
      [2, false],
      [3, true],
      [4, true],
      [5, true],
    ]);
  });

  it('lists the ones there are when none has the year', async () => {
    const { guidance, outcome } = await read(
      "Fed. R. Civ. P. 19(a) advisory committee's note to 1993 amendment",
    );
    expect(outcome).toBe('found');
    expect(guidance).toBe(
      "Fed. R. Civ. P. 19 has no advisory committee's note of 1993. The ones it has: note 1 (1937); notes 2, 3, 4, and 5 (1966); note 6 (1987); note 7 (2007). Pass the number of one in notes to read it.",
    );
  });

  it('can stand behind the heading of the rule', async () => {
    const { guidance, outcome } = await read(
      "Fed. R. Civ. P. 19: Required Joinder of Parties advisory committee's note (1937)",
    );
    expect(outcome).toBe('found');
    expect(guidance).toMatch(
      /^The citation points to note 1, .+ Pass notes: \["1"\] to read it\.$/,
    );
  });
});
