/**
 * @fileoverview Reads the topics of notes that callers give. OLRC writes `priorProvisions`, prints
 * "Prior Provisions" over the note, and callers write either, or `prior_provision`.
 * @module mcp-server/tools/shared/note-topics
 */

/**
 * What of a topic is compared: not letter case, spaces, `_`, `-`, or a closing `s`. No two topics of
 * OLRC are alike in the rest. Any other sign counts, so `effective%` is no topic.
 */
export function topicKey(topic: string): string {
  const letters = topic.toLowerCase().replace(/[\s_-]+/g, '');
  return letters.endsWith('s') ? letters.slice(0, -1) : letters;
}

/** Topics that a caller gave, each once. */
export interface GivenTopics {
  /** Those that notes have, in OLRC's spelling. */
  readonly known: readonly string[];
  /** Those that no note has, as given. */
  readonly unknown: readonly string[];
}

/** @param published every topic that a note of the index has. */
export function readTopics(given: readonly string[], published: readonly string[]): GivenTopics {
  const spellings = new Map(published.map((topic) => [topicKey(topic), topic]));
  const known = new Set<string>();
  const unknown = new Set<string>();
  for (const topic of given) {
    const spelling = spellings.get(topicKey(topic));
    if (spelling === undefined) unknown.add(topic);
    else known.add(spelling);
  }
  return { known: [...known], unknown: [...unknown] };
}
