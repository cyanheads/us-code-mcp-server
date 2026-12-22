/**
 * @fileoverview Reads Markdown back the way a client's renderer does: fenced blocks and code spans
 * byte for byte, and the rest without its escapes. It shares nothing with the code that writes it.
 * @module tests/helpers/markdown
 */

export interface ReadMarkdown {
  /** Contents of the fenced blocks, in order. */
  readonly blocks: readonly string[];
  /** Destinations of the links. */
  readonly links: readonly string[];
  /** Everything outside the fenced blocks, as it is shown. Code spans and links included. */
  readonly prose: string;
  /** Contents of the code spans. */
  readonly spans: readonly string[];
}

const NAMED_REFERENCES: Readonly<Record<string, string>> = {
  amp: '&',
  gt: '>',
  lt: '<',
  quot: '"',
};

/** Takes the fenced blocks out. A block without an end runs to the end of the text. */
function splitBlocks(markdown: string): {
  readonly blocks: readonly string[];
  readonly rest: string;
} {
  const blocks: string[] = [];
  const rest: string[] = [];
  let open: { readonly fence: number; readonly lines: string[] } | undefined;
  for (const line of markdown.split('\n')) {
    if (open) {
      const closing = /^ {0,3}(`{3,})[ \t]*$/.exec(line)?.[1];
      if (closing === undefined || closing.length < open.fence) open.lines.push(line);
      else {
        blocks.push(open.lines.join('\n'));
        open = undefined;
      }
      continue;
    }
    const fence = /^ {0,3}(`{3,})[^`]*$/.exec(line)?.[1];
    if (fence === undefined) rest.push(line);
    else open = { fence: fence.length, lines: [] };
  }
  if (open) blocks.push(open.lines.join('\n'));
  return { blocks, rest: rest.join('\n') };
}

/** The closing run of a code span: exactly as many backticks as opened it. */
function closingRun(text: string, from: number, length: number): number {
  for (const run of text.slice(from).matchAll(/`+/g)) {
    if (run[0].length === length) return from + run.index;
  }
  return -1;
}

export function readMarkdown(markdown: string): ReadMarkdown {
  const { blocks, rest } = splitBlocks(markdown);
  const links: string[] = [];
  const spans: string[] = [];
  let prose = '';
  let at = 0;
  while (at < rest.length) {
    const left = rest.slice(at);
    const ticks = /^`+/.exec(left)?.[0].length ?? 0;
    const end = ticks > 0 ? closingRun(rest, at + ticks, ticks) : -1;
    if (end >= 0) {
      const raw = rest.slice(at + ticks, end).replaceAll('\n', ' ');
      const isPadded = raw.startsWith(' ') && raw.endsWith(' ') && raw.trim() !== '';
      const content = isPadded ? raw.slice(1, -1) : raw;
      spans.push(content);
      prose += content;
      at = end + ticks;
      continue;
    }
    if (ticks > 0) {
      prose += left.slice(0, ticks);
      at += ticks;
      continue;
    }
    const link = /^\]\(<((?:\\.|[^\\<>\n])*)>\)/.exec(left);
    if (link) {
      const url = (link[1] ?? '').replace(/\\(.)/g, '$1');
      links.push(url);
      prose += `](${url})`;
      at += link[0].length;
      continue;
    }
    const escaped = /^\\([!-/:-@[-`{-~\n])/.exec(left);
    if (escaped) {
      prose += escaped[1];
      at += 2;
      continue;
    }
    const reference = /^&(?:#(\d{1,7})|(amp|gt|lt|quot));/.exec(left);
    if (reference) {
      const [whole, code, name = ''] = reference;
      prose += code === undefined ? NAMED_REFERENCES[name] : String.fromCodePoint(Number(code));
      at += whole.length;
      continue;
    }
    // Everything up to the next character that can begin one of the above.
    const plain = /^[^`\\&\]]+/.exec(left)?.[0] ?? left.charAt(0);
    prose += plain;
    at += plain.length;
  }
  return { blocks, links, prose, spans };
}
