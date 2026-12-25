/**
 * @fileoverview Tests for words of the Code that mean something in Markdown or HTML. Each tool
 * answers from a title full of them and from one like it without any. A CommonMark parser then has to
 * find the same elements on both pages, and every value of `structuredContent` on each.
 * @module tests/tools/rendering.tool.test
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from '@cyanheads/mcp-ts-core';
import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { browseTitlesTool } from '@/mcp-server/tools/definitions/browse-titles.tool.js';
import { findReferencesTool } from '@/mcp-server/tools/definitions/find-references.tool.js';
import { getSectionTool } from '@/mcp-server/tools/definitions/get-section.tool.js';
import { searchSectionsTool } from '@/mcp-server/tools/definitions/search-sections.tool.js';
import { initIndexManager } from '@/services/us-code/index-manager.js';
import { renderPages } from '../helpers/commonmark.js';
import { readMarkdown } from '../helpers/markdown.js';
import { neverAnswers, publishIndex } from '../helpers/served-index.js';
import { temporaryDirectory } from '../helpers/temporary-directory.js';
import { call, missingFrom, type Tool } from '../helpers/tool-calls.js';
import { packTitles } from '../helpers/uslm-index.js';

/** The words of a title, by where they are printed. */
interface Words {
  /** Heading of a unit without a number, which begins a line. */
  readonly bare: string;
  readonly chapter: string;
  readonly credit: string;
  readonly footnote: string;
  readonly heading: string;
  /** Name of a law. */
  readonly law: string;
  /** Paragraphs of the text, and of a note. */
  readonly lines: readonly string[];
}

const MARKED: Words = {
  bare: '# [x] 1. - Bare',
  chapter: 'CHAPTER *1* `A`',
  credit: '§ 1(*a*)',
  footnote: '`*1*`',
  heading:
    'Of `ticks`, ``two``, *stars*, __lines__, ~~gone~~ | pipes | <b>tags</b> <!-- [a](https://a.test) ![i](https://a.test/i.png) <https://a.test> &amp; &#42; \\*back\\* and `open',
  law: 'Zebra *Stars* and `Ticks` <b> Act',
  lines: [
    '```',
    '`````js',
    'three ``` inside',
    '```````',
    'zebra',
    '~~~',
    '# Heading',
    '- item',
    '> quote',
    '| a | b |',
    '|---|---|',
    '</code></pre><script>alert(1)</script>',
    '<!-- open',
    '[link](https://a.test) and ![image](https://a.test/i.png)',
    '*stars*, __lines__, ~~gone~~, &amp;, &lt;b&gt;, and \\back\\',
    '===',
    '---',
    '````` and the end',
  ],
};
const PLAIN: Words = {
  bare: 'Bare',
  chapter: 'CHAPTER 1',
  credit: '§ 1(a)',
  footnote: '1',
  heading: 'Of ticks',
  law: 'Zebra Stars and Ticks Act',
  lines: MARKED.lines.map((line, index) => (line === 'zebra' ? line : `line ${index}`)),
};

const escapeXml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The content of a title: two chapters and three sections, one of which holds every kind of text. */
function titleOf(words: Words): string {
  const [bare, chapter, credit, footnote, heading, law] = [
    words.bare,
    words.chapter,
    words.credit,
    words.footnote,
    words.heading,
    words.law,
  ].map(escapeXml);
  const paragraphs = words.lines.map((line) => `<p>${escapeXml(line)}</p>`).join('');
  const joined = escapeXml(words.lines.join(' '));
  const link = '<ref href="/us/usc/t10/s2">section 2 of this title</ref>';
  return `<chapter identifier="/us/usc/t10/ch1"><num value="1">${chapter}—</num><heading>${heading}</heading>
<section identifier="/us/usc/t10/s1"><num value="1">§ 1.</num><heading> ${heading}</heading>
<chapeau>${joined}</chapeau>
<subsection identifier="/us/usc/t10/s1/a"><num value="a">(a)</num><heading> ${heading}</heading><content>${paragraphs}<p>Words<ref class="footnoteRef" idref="f1">${footnote}</ref><note type="footnote" id="f1"><num>${footnote}</num> ${joined}</note>, ${link}</p></content></subsection>
<subsection identifier="/us/usc/t10/s1/b"><num value="b">(b)</num><chapeau>${joined}</chapeau><paragraph identifier="/us/usc/t10/s1/b/1"><num value="1">(1)</num><content>Text.</content></paragraph></subsection>
<sourceCredit>(<ref href="/us/pl/96/170/s1">Pub. L. 96\u{2013}170, ${credit}</ref>, <date date="1979-12-29">Dec. 29, 1979</date>, <ref href="/us/stat/93/1284">93 Stat. 1284</ref>.)</sourceCredit>
<notes><note topic="amendments"><heading>${heading}</heading>${paragraphs}<p>See ${link}</p></note>
<note topic="shortTitle"><heading>Short Title</heading><p><ref href="/us/pl/96/170/s1">Pub. L. 96\u{2013}170, § 1</ref>, <date date="1979-12-29">Dec. 29, 1979</date>, provided that: “This Act may be cited as the ‘${law}’.”</p></note></notes></section>
<section identifier="/us/usc/t10/s2"><num value="2">§ 2.</num><heading> ${heading}</heading><content>Text.</content></section></chapter>
<chapter identifier="/us/usc/t10/ch2"><heading>${bare}</heading>
<section identifier="/us/usc/t10/s3"><num value="3">§ 3.</num><heading> Three</heading><content>Text.</content></section></chapter>`;
}

const root = temporaryDirectory();
const directories = { marked: join(root, 'marked'), plain: join(root, 'plain') };
beforeAll(async () => {
  for (const [name, words] of [
    ['marked', MARKED],
    ['plain', PLAIN],
  ] as const) {
    mkdirSync(directories[name]);
    const files = packTitles([{ content: titleOf(words) }]).map((file) => ({
      ...file,
      content: String(file.content).replace('TITLE 10', () => escapeXml(words.heading)),
    }));
    await publishIndex(directories[name], files);
  }
});

/** Has the tools answer from one of the two titles until the end of the test. */
function serve(title: keyof typeof directories): void {
  const manager = initIndexManager({
    directory: directories[title],
    fetch: neverAnswers,
    refreshHours: 0,
    version: '0.0.0',
  });
  onTestFinished(() => manager.stop());
}

interface ToolCall {
  readonly input: z.input<Tool['input']>;
  readonly tool: Tool;
}
/** Calls whose answers together print every field that holds words of the Code. */
const CALLS: readonly [string, ToolCall][] = [
  [
    'a subdivision with its notes',
    getSectionTool,
    { citations: ['10 U.S.C. 1(a)'], notes: ['all'] },
  ],
  ['a part of a subdivision', getSectionTool, { citations: ['10 U.S.C. 1(b)(1)'] }],
  ['a whole section', getSectionTool, { citations: ['10 U.S.C. 1'] }],
  ['an outline', getSectionTool, { citations: ['10 U.S.C. 1'], detail: 'outline' }],
  [
    'the words of a subdivision with one note',
    getSectionTool,
    { citations: ['10 U.S.C. 1(a)'], detail: 'text', notes: ['1'] },
  ],
  ['matches in the text', searchSectionsTool, { query: 'zebra' }],
  ['matches in notes', searchSectionsTool, { query: 'zebra', in: 'notes' }],
  ['names of laws', searchSectionsTool, { query: 'zebra', in: 'names' }],
  ['the titles', browseTitlesTool, {}],
  ['the chapters of a title', browseTitlesTool, { unit: '10' }],
  ['the sections of a chapter', browseTitlesTool, { unit: '10 U.S.C. ch. 1' }],
  ['references to a section', findReferencesTool, { target: '10 U.S.C. 2' }],
  ['references to a law', findReferencesTool, { target: 'Pub. L. 96-170' }],
].map(([title, tool, input]) => [`${(tool as Tool).name}: ${title}`, { tool, input } as ToolCall]);

describe('words of the Code', () => {
  it('reach structuredContent as they are printed', async () => {
    serve('marked');
    const { heading, law, lines } = MARKED;
    const printed = lines.join('\n');
    const { data: read } = await call(getSectionTool, {
      citations: ['10 U.S.C. 1(a)'],
      notes: ['all'],
    });
    const joined = lines.join(' ');
    expect(read.results[0]?.units[0]).toMatchObject({
      heading,
      title: { name: heading },
      location: [{ heading }, { label: MARKED.chapter, heading }],
      subdivision: { heading },
      context: [{ text: expect.stringContaining(joined) }],
      text: expect.stringContaining(lines.join('\n  ')),
      footnotes: [{ marker: MARKED.footnote, text: joined }],
      sourceCreditLaws: [{ provision: MARKED.credit }],
      notes: [{ heading, text: expect.stringContaining(printed) }, {}],
    });
    const { data: notes } = await call(searchSectionsTool, { query: 'zebra', in: 'notes' });
    expect(notes.hits.map(({ snippet }) => snippet)).toContainEqual(
      expect.stringContaining('```````\n«zebra»\n~~~\n# Heading'),
    );
    const { data: names } = await call(searchSectionsTool, { query: 'zebra', in: 'names' });
    expect(names.hits).toMatchObject([{ name: law }]);
    const { data: chapters } = await call(browseTitlesTool, { unit: '10' });
    expect(chapters.children).toMatchObject([{ heading }, { heading: MARKED.bare }]);
    const { data: citing } = await call(findReferencesTool, { target: '10 U.S.C. 2' });
    expect(citing.target.heading).toBe(heading);
    expect(citing.references).toMatchObject([
      { snippet: expect.stringContaining('---\n  ````` and the end') },
      { snippet: expect.stringContaining('---\n````` and the end') },
    ]);
  });

  it.each(CALLS)('stay words in %s', async (_, { input, tool }) => {
    serve('plain');
    const plain = await call(tool, input);
    serve('marked');
    const marked = await call(tool, input);
    const [page, plainPage] = renderPages([marked.text, plain.text]);
    expect(page?.elements).toEqual(plainPage?.elements);
    expect(page && missingFrom(page, marked.data)).toEqual([]);
  });

  it.each(CALLS)('keep the spaces around them in %s', async (_, { input, tool }) => {
    serve('marked');
    const { data } = await call(tool, input);
    const spaced = addSpaces(tool.output.parse(data));
    const format = tool.format as (output: unknown) => readonly { readonly text: string }[];
    const text = format(spaced)
      .map((block) => block.text)
      .join('\n\n');
    expect(missingFrom(readMarkdown(text), spaced)).toEqual([]);
    for (const page of renderPages([text])) expect(missingFrom(page, spaced)).toEqual([]);
  });
});

/** Fields that hold words of the Code. */
const PRINTED: ReadonlySet<string> = new Set([
  'heading',
  'label',
  'marker',
  'name',
  'provision',
  'snippet',
  'sourceCredit',
  'text',
]);

/** Puts two spaces around every printed value of an answer. */
function addSpaces(value: unknown, field = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => addSpaces(item, field));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([name, inner]) => [name, addSpaces(inner, name)]),
    );
  }
  return typeof value === 'string' && PRINTED.has(field) ? `  ${value}  ` : value;
}

describe.each([
  ['on one line', ''],
  ['with a line break', '\n# next line'],
])('words of the caller %s', (_, end) => {
  it.each<[string, Tool, (words: string) => ToolCall['input']]>([
    ['a citation', getSectionTool, (words) => ({ citations: [words] })],
    [
      'a citation left for the next call',
      getSectionTool,
      (words) => ({ citations: ['10 U.S.C. 1', words], detail: 'full' }),
    ],
    ['notes', getSectionTool, (words) => ({ citations: ['10 U.S.C. 1'], notes: [words] })],
    ['a query', searchSectionsTool, (words) => ({ query: `zebra "${words}"` })],
    ['within', searchSectionsTool, (words) => ({ query: 'zebra', within: words })],
    ['unit', browseTitlesTool, (words) => ({ unit: words })],
    ['target', findReferencesTool, (words) => ({ target: words })],
  ])('stay words when they come back from %s', async (_name, tool, inputOf) => {
    serve('marked');
    const [marked, plain] = await Promise.all(
      [MARKED.heading, PLAIN.heading].map((words) => contentOf(tool, inputOf(words + end))),
    );
    const [page, plainPage] = renderPages([marked?.text ?? '', plain?.text ?? '']);
    expect(page?.elements).toEqual(plainPage?.elements);
    if (marked?.message === undefined) {
      expect(page && missingFrom(page, marked?.data)).toEqual([]);
    } else {
      expect(marked.message).toContain('<b>tags</b>');
      expect(page?.prose).toContain(marked.message);
    }
  });
});

/** Both surfaces of an answer or a refusal. */
async function contentOf(tool: Tool, input: ToolCall['input']) {
  const { content, structuredContent: data } = await runToolContract(tool, input);
  const text = (content as readonly { readonly text: string }[])
    .map((block) => block.text)
    .join('\n\n');
  const { error } = data as { readonly error?: { readonly message: string } };
  return { data, message: error?.message, text };
}
