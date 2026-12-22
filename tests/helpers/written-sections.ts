/**
 * @fileoverview Sections written for a test where the cut titles hold too little: words of an exact
 * length, marked parts, and notes.
 * @module tests/helpers/written-sections
 */

/** Words of exactly this many characters, without space around them. */
export function wordsOf(length: number, word = 'provision'): string {
  const words = `${word} `.repeat(Math.ceil(length / (word.length + 1))).slice(0, length - 1);
  return `${words.trimEnd().padEnd(length - 1, 's')}.`;
}

export interface WrittenNote {
  /** Elements of the note after its heading. */
  readonly content: string;
  readonly heading?: string;
  readonly topic: string;
}

export const note = (topic: string, words: string, heading?: string): WrittenNote => ({
  topic,
  content: `<p>${words}</p>`,
  ...(heading !== undefined && { heading }),
});

export interface WrittenSection {
  /** Elements in front of the marked parts. */
  readonly chapeau?: string;
  readonly heading?: string;
  readonly notes?: readonly WrittenNote[];
  readonly number: string;
  /** Words of each marked part, by label. */
  readonly parts?: Readonly<Record<string, string>>;
  readonly status?: string;
  /** Number of the title. */
  readonly title: string;
  /** Text of a section without marked parts. */
  readonly words?: string;
}

/** A section as OLRC marks it up. */
export function writeSection({
  chapeau = '',
  heading = 'Heading',
  notes = [],
  number,
  parts = {},
  status,
  title,
  words,
}: WrittenSection): string {
  const identifier = `/us/usc/t${title}/s${number}`;
  const marked = Object.entries(parts).map(
    ([label, text]) =>
      `<subsection identifier="${identifier}/${label}"><num value="${label}">(${label})</num><content> ${text}</content></subsection>`,
  );
  const printed = notes.map(
    (each) =>
      `<note topic="${each.topic}">${each.heading === undefined ? '' : `<heading>${each.heading}</heading>`}${each.content}</note>`,
  );
  return [
    `<section identifier="${identifier}"${status === undefined ? '' : ` status="${status}"`}>`,
    `<num value="${number}">\u{a7} ${number}.</num><heading> ${heading}</heading>`,
    chapeau,
    words === undefined ? '' : `<content>${words}</content>`,
    ...marked,
    printed.length === 0 ? '' : `<notes>${printed.join('')}</notes>`,
    '</section>',
  ].join('');
}
