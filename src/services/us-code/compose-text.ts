/**
 * @fileoverview Composes characters in the words of a caller, so that a letter and its accent are
 * one character however they were typed.
 * @module services/us-code/compose-text
 */

/** The limit of Unicode's Stream-Safe Text Format is 30 marks, more than any language writes. */
const LONG_RUN_OF_MARKS = /(\p{M}{30})\p{M}+/gu;

/** The text in NFC, without the marks after the thirtieth on one letter. */
export function composeText(text: string): string {
  return text.replace(LONG_RUN_OF_MARKS, '$1').normalize('NFC');
}
