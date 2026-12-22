/**
 * @fileoverview Renders Markdown with a real CommonMark parser, the one in Bun, and says what is on
 * the page. Under Node it runs in a Bun process: this file, as a program.
 * @module tests/helpers/commonmark
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { ReadMarkdown } from './markdown.js';

export interface Page extends ReadMarkdown {
  /** Name of each element, in order. HTML that the text brought in is among them. */
  readonly elements: readonly string[];
}

interface MarkdownParser {
  html(markdown: string): string;
}
const parser = (globalThis as { readonly Bun?: { readonly markdown: MarkdownParser } }).Bun
  ?.markdown;

const REFERENCES: Readonly<Record<string, string>> = { amp: '&', gt: '>', lt: '<', quot: '"' };
const unescapeHtml = (html: string): string =>
  html.replace(/&(amp|gt|lt|quot);/g, (_, name: string) => REFERENCES[name] ?? '');

/** Reads what the parser writes, in which every `<` of a text is a reference and every tag is one. */
function readPage(html: string): Page {
  const blocks: string[] = [];
  const links: string[] = [];
  const spans: string[] = [];
  const elements = [...html.matchAll(/<([a-z!][\w-]*)/gi)].map(([, name = '']) => name);
  const prose = html
    .replace(/<pre><code[^>]*>(.*?)\n?<\/code><\/pre>/gs, (_, text: string) => {
      blocks.push(unescapeHtml(text));
      return '';
    })
    .replace(/<code>(.*?)<\/code>/gs, (_, text: string) => {
      spans.push(unescapeHtml(text));
      return text;
    })
    .replace(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/gs, (_, url: string, text: string) => {
      links.push(unescapeHtml(url));
      return `${text} ${url}`;
    })
    .replace(/<[^>]*>/g, '');
  return { blocks, elements, links, prose: unescapeHtml(prose), spans };
}

/** Renders pages. One call for many is one process under Node. */
export function renderPages(markdowns: readonly string[]): Page[] {
  if (parser) return markdowns.map((markdown) => readPage(parser.html(markdown)));
  const { error, status, stderr, stdout } = spawnSync('bun', [fileURLToPath(import.meta.url)], {
    encoding: 'utf8',
    input: JSON.stringify(markdowns),
  });
  if (error || status !== 0) throw new Error(`Bun rendered nothing. ${stderr}`, { cause: error });
  return JSON.parse(stdout) as Page[];
}

if (import.meta.main) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const markdowns = JSON.parse(Buffer.concat(chunks).toString()) as string[];
  process.stdout.write(JSON.stringify(renderPages(markdowns)));
}
