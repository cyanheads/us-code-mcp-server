/**
 * @fileoverview Counts the work a function does on strings, so that a test can compare its growth
 * with the growth of its input. The count is the same on every run and every machine.
 * @module tests/helpers/work-meter
 */

const nativeExec = RegExp.prototype.exec;
const nativeIndexOf = String.prototype.indexOf;
const nativeLastIndexOf = String.prototype.lastIndexOf;

type CharTest = (text: string, at: number) => number;

/** A piece of a pattern. `width` returns the length of the character it takes, or -1. */
type Node =
  | { readonly kind: 'char'; readonly width: CharTest }
  | { readonly kind: 'edge'; readonly holds: (text: string, at: number) => boolean }
  | { readonly kind: 'group'; readonly branches: readonly (readonly Node[])[] }
  | {
      readonly kind: 'look';
      readonly behind: boolean;
      readonly branches: readonly (readonly Node[])[];
      readonly wanted: boolean;
    }
  | {
      readonly kind: 'repeat';
      readonly lazy: boolean;
      readonly max: number;
      readonly min: number;
      readonly node: Node;
    };

/** Tests one character against a class, an escape, or a literal, as the engine would. */
function charTest(source: string, flags: string): CharTest {
  // No pattern may run in here: every `exec` is being counted.
  const pattern = new RegExp(`^(?:${source})$`, flags.replaceAll('g', '').replaceAll('y', ''));
  const isUnicode = flags.includes('u');
  const known = new Map<string, boolean>();
  return (text, at) => {
    if (at >= text.length) return -1;
    const char = isUnicode ? String.fromCodePoint(text.codePointAt(at) as number) : text.charAt(at);
    let matches = known.get(char);
    if (matches === undefined) {
      matches = Reflect.apply(nativeExec, pattern, [char]) !== null;
      known.set(char, matches);
    }
    return matches ? char.length : -1;
  };
}

/** Reads the source of a pattern. Covers the syntax this server's patterns use, and no more. */
function parsePattern(source: string, flags: string): readonly (readonly Node[])[] {
  let at = 0;
  const isWord = charTest(String.raw`\w`, flags);

  function readBranches(): Node[][] {
    const branches: Node[][] = [[]];
    while (at < source.length && source[at] !== ')') {
      if (source[at] === '|') {
        at++;
        branches.push([]);
        continue;
      }
      branches.at(-1)?.push(readRepeat(readAtom()));
    }
    return branches;
  }

  function readAtom(): Node {
    const rest = source.slice(at);
    const open = Reflect.apply(nativeExec, /^\((?:\?(?:(<?)([=!])|:|<[A-Za-z]\w*>))?/, [rest]);
    if (open) {
      at += open[0].length;
      const branches = readBranches();
      at++;
      return open[2]
        ? { kind: 'look', behind: open[1] === '<', wanted: open[2] === '=', branches }
        : { kind: 'group', branches };
    }
    if (rest.startsWith('^')) {
      at++;
      return { kind: 'edge', holds: (_text, position) => position === 0 };
    }
    if (rest.startsWith('$')) {
      at++;
      return { kind: 'edge', holds: (text, position) => position === text.length };
    }
    if (rest.startsWith(String.raw`\b`)) {
      at += 2;
      return {
        kind: 'edge',
        holds: (text, position) =>
          (position > 0 && isWord(text, position - 1) > 0) !== isWord(text, position) > 0,
      };
    }
    const one = Reflect.apply(
      nativeExec,
      /^(?:\[(?:\\.|[^\]\\])*\]|\\u\{[^}]*\}|\\p\{[^}]*\}|\\[\s\S]|[\s\S])/iu,
      [rest],
    ) as RegExpExecArray;
    at += one[0].length;
    return { kind: 'char', width: charTest(one[0], flags) };
  }

  function readRepeat(node: Node): Node {
    const mark = Reflect.apply(nativeExec, /^(?:([*+?])|\{(\d+)(,?)(\d*)\})(\??)/, [
      source.slice(at),
    ]);
    if (!mark) return node;
    at += mark[0].length;
    const [, sign, from, comma, to, lazy] = mark;
    const min = sign ? Number(sign === '+') : Number(from);
    const bounded = sign ? sign === '?' : !comma || to !== '';
    const max = bounded ? (sign ? 1 : Number(to || from)) : Number.POSITIVE_INFINITY;
    return { kind: 'repeat', node, min, max, lazy: lazy === '?' };
  }

  return readBranches();
}

const programs = new Map<string, readonly (readonly Node[])[]>();

/** Runs a pattern by backtracking and counts every character and position it tries. */
class Tracer {
  steps = 0;
  readonly #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  /** End of the match that starts at a position, or -1. */
  matchAt(branches: readonly (readonly Node[])[], start: number): number {
    let end = -1;
    const matched = this.#branches(branches, start, (at) => {
      end = at;
      return true;
    });
    return matched ? end : -1;
  }

  #branches(
    branches: readonly (readonly Node[])[],
    at: number,
    next: (at: number) => boolean,
  ): boolean {
    return branches.some((nodes) => this.#sequence(nodes, 0, at, next));
  }

  #sequence(
    nodes: readonly Node[],
    index: number,
    at: number,
    next: (at: number) => boolean,
  ): boolean {
    const node = nodes[index];
    if (!node) return next(at);
    return this.#node(node, at, (end) => this.#sequence(nodes, index + 1, end, next));
  }

  #node(node: Node, at: number, next: (at: number) => boolean): boolean {
    this.steps++;
    switch (node.kind) {
      case 'char': {
        const width = node.width(this.#text, at);
        return width > 0 && next(at + width);
      }
      case 'edge':
        return node.holds(this.#text, at) && next(at);
      case 'group':
        return this.#branches(node.branches, at, next);
      case 'look': {
        // The patterns only look back at one character, so one start is enough.
        const from = node.behind ? at - 1 : at;
        const seen =
          from >= 0 &&
          this.#branches(node.branches, from, (end) => (node.behind ? end === at : true));
        return seen === node.wanted && next(at);
      }
      case 'repeat':
        return node.node.kind === 'char'
          ? this.#run(node.node.width, node, at, next)
          : this.#repeat(node, 0, at, next);
      default:
        return node satisfies never;
    }
  }

  /** A run of single characters, without recursion, since it can be as long as the input. */
  #run(
    width: CharTest,
    { lazy, max, min }: Extract<Node, { kind: 'repeat' }>,
    at: number,
    next: (at: number) => boolean,
  ): boolean {
    const ends = [at];
    const extend = (): boolean => {
      this.steps++;
      const end = ends.at(-1) as number;
      const taken = ends.length > max ? -1 : width(this.#text, end);
      if (taken > 0) ends.push(end + taken);
      return taken > 0;
    };
    if (lazy) {
      while (ends.length <= min) if (!extend()) return false;
      do {
        if (next(ends.at(-1) as number)) return true;
      } while (extend());
      return false;
    }
    while (extend());
    for (let count = ends.length - 1; count >= min; count--) {
      this.steps++;
      if (next(ends[count] as number)) return true;
    }
    return false;
  }

  #repeat(
    node: Extract<Node, { kind: 'repeat' }>,
    count: number,
    at: number,
    next: (at: number) => boolean,
  ): boolean {
    const more = () =>
      count < node.max &&
      this.#node(
        node.node,
        at,
        (end) => (end > at || count < node.min) && this.#repeat(node, count + 1, end, next),
      );
    const stop = () => count >= node.min && next(at);
    return node.lazy ? stop() || more() : more() || stop();
  }
}

/** Steps of one `exec` call. Checks itself against the engine's own answer. */
function stepsOf(pattern: RegExp, text: string, from: number, answer: RegExpExecArray | null) {
  const { flags, source } = pattern;
  const id = `${flags}/${source}`;
  let program = programs.get(id);
  if (!program) {
    program = parsePattern(source, flags);
    programs.set(id, program);
  }
  const tracer = new Tracer(text);
  let start = from;
  let end = -1;
  for (; start <= text.length; start++) {
    end = tracer.matchAt(program, start);
    if (end >= 0 || pattern.sticky) break;
  }
  const expected = answer ? [answer.index, answer.index + answer[0].length] : undefined;
  const got = end >= 0 ? [start, end] : undefined;
  if (expected?.join() !== got?.join()) {
    throw new Error(`The work meter misreads /${source}/${flags}: ${got} instead of ${expected}`);
  }
  return tracer.steps;
}

/**
 * Counts the characters that patterns and string searches look at while a function runs, those they
 * go back over included.
 */
export function countWork(run: () => unknown): number {
  let work = 0;
  RegExp.prototype.exec = function exec(this: RegExp, input: string) {
    const text = String(input);
    const from = this.global || this.sticky ? this.lastIndex : 0;
    const answer = Reflect.apply(nativeExec, this, [text]);
    work += stepsOf(this, text, from, answer);
    return answer;
  };
  String.prototype.indexOf = function indexOf(this: string, wanted: string, from = 0) {
    const found = Reflect.apply(nativeIndexOf, this, [wanted, from]);
    work += (found < 0 ? this.length : found) - Math.min(from, this.length) + 1;
    return found;
  };
  String.prototype.lastIndexOf = function lastIndexOf(this: string, wanted: string, from?: number) {
    const start = Math.min(from ?? this.length, this.length);
    const found = Reflect.apply(nativeLastIndexOf, this, [wanted, start]);
    work += start - Math.max(found, 0) + 1;
    return found;
  };
  try {
    run();
  } finally {
    RegExp.prototype.exec = nativeExec;
    String.prototype.indexOf = nativeIndexOf;
    String.prototype.lastIndexOf = nativeLastIndexOf;
  }
  return work;
}
