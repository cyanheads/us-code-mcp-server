/**
 * @fileoverview Reads the notes under a unit: amendments, effective dates, short titles, and the
 * rest of what OLRC prints after the text.
 * @module services/us-code/uslm/notes
 */

import { type RenderedText, renderText } from './render-text.js';
import { findChild, isFootnote, plainText, type UslmElement } from './uslm-node.js';

/** One note, rendered. */
export interface RenderedNote extends RenderedText {
  /** Topic of the cross heading it stands under: `editorialNotes`, `statutoryNotes`, … */
  readonly group?: string;
  readonly heading?: string;
  /** 1 for the unit's first note. */
  readonly number: number;
  /** OLRC's topic: `amendments`, `effectiveDate`, … */
  readonly topic?: string;
}

/** Every title opens with a note that only repeats the release point. */
const RELEASE_NOTE = /^Current through [\w\u{2013}-]+$/u;

/** Notes in the order printed, one at a time. Cross headings divide them and are not notes. */
export function* renderNotes(blocks: readonly UslmElement[]): Generator<RenderedNote> {
  let number = 0;
  let group: string | undefined;
  for (const block of blocks) {
    for (const note of block.name === 'notes' ? block.children : [block]) {
      if (typeof note === 'string' || isFootnote(note)) continue;
      const { role, topic } = note.attributes;
      if (role === 'crossHeading') {
        group = topic;
        continue;
      }
      const headingElement = findChild(note, 'heading');
      const heading = headingElement && plainText(headingElement);
      const rendered = renderText(
        note.children.filter((child) => child !== headingElement),
        headingElement && { footnotesFrom: [headingElement] },
      );
      if ((!rendered.text && !heading) || RELEASE_NOTE.test(rendered.text)) continue;
      yield {
        ...rendered,
        number: ++number,
        ...(topic && { topic }),
        ...(group && { group }),
        ...(heading && { heading }),
      };
    }
  }
}
