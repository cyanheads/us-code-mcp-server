/**
 * @fileoverview Names the note that a hit or a reference stands in.
 * @module services/us-code/note-reference
 */

import type { NoteReference } from './types.js';

/** What a note is told apart by, as the columns of `notes` hold it. */
export interface NoteColumns {
  readonly heading: string | null;
  readonly number: number;
  readonly topic: string | null;
}

/** Leaves out a topic or a heading that the note does not have. */
export function noteReference({ heading, number, topic }: NoteColumns): NoteReference {
  return { number, ...(topic && { topic }), ...(heading && { heading }) };
}
