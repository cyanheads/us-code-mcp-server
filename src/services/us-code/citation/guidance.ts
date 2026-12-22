/**
 * @fileoverview What a caller is told when a citation is not simply found. These strings are part
 * of the tool's output.
 * @module services/us-code/citation/guidance
 */

const SECTION_SIGN = '\u{a7}';

/** `1 reference`, `138 references`. */
function count(n: number, singular: string): string {
  return `${n} ${n === 1 ? singular : `${singular}s`}`;
}

/** Revision notes print an old section as `41:5`, or `46 App.:688`. */
function revisionNotes(code: string, number: string, notes: number): string {
  return `${count(notes, 'revision note')} ${notes === 1 ? 'lists' : 'list'} the old ${SECTION_SIGN} ${number}: call uscode_search_sections with in: "notes", query: "\\"${code}:${number}\\"", note_topics: ["historicalAndRevision"].`;
}

function printedInside(printed: string, label: string, missing: string): string {
  const absent = missing && ` No ${missing} was found in ${printed}.`;
  return `The text of ${label} is returned; ${printed} is printed inside it.${absent}`;
}

export const guidance = {
  ambiguousSection(citation: string, choices: readonly { key: string; heading: string }[]): string {
    const list = choices.map(({ key, heading }) => `${key} (${heading})`).join('; ');
    return `${citation} names ${choices.length} provisions. Use the key of the one you want: ${list}.`;
  },

  ambiguousSubdivision(citation: string, label: string, total: number): string {
    return `${total} provisions are labelled ${label} in ${citation}. Use the key to select one.`;
  },

  /** `missing` holds the labels after `printed` that were not found. */
  enclosing(printed: string, label: string, missing: string): string {
    return `OLRC does not mark ${printed} separately. ${printedInside(printed, label, missing)}`;
  },

  misplaced(first: string, markedAs: string, printed: string, label: string, missing: string) {
    return `OLRC's markup has ${first} in another place, as ${markedAs}. ${printedInside(printed, label, missing)}`;
  },

  noSuchLabel(
    section: string,
    label: string,
    deepest: string,
    siblings: readonly string[],
  ): string {
    const first = siblings[0] ?? '';
    const last = siblings.at(-1) ?? first;
    const span = siblings.length > 1 ? `${first}\u{2026}${last}` : first;
    return `${section} has no ${label}. ${deepest} contains ${span}.`;
  },

  noLabels(deepest: string, label: string): string {
    return `${deepest} has no labelled parts and does not print ${label}.`;
  },

  placeholder(section: string, status: string, pointsTo: readonly string[]): string {
    const article = /^[aeiou]/i.test(status) ? 'an' : 'a';
    const target = pointsTo.length
      ? ` It points to ${pointsTo.join(', ')}. Labels can change on transfer; read that section's amendments note.`
      : '';
    return `${section} is ${article} ${status} placeholder with no text.${target}`;
  },

  noSuchSection(
    title: string,
    number: string,
    nearest: readonly string[],
    references: number,
  ): string {
    const near = nearest.length
      ? ` Nearest: ${nearest.length > 1 ? SECTION_SIGN.repeat(2) : SECTION_SIGN} ${nearest.join(', ')}.`
      : '';
    const cited = references
      ? ` ${count(references, 'reference')} inside the Code still ${references === 1 ? 'cites' : 'cite'} it; call uscode_find_references with this citation.`
      : '';
    return `No ${SECTION_SIGN} ${number} in title ${title}.${near}${cited}`;
  },

  oldNumber(title: string, number: string, notes: number): string {
    return `Title ${title} has been re-enacted with new numbers. ${revisionNotes(title, number, notes)}`;
  },

  maybeRange(title: string, from: string, to: string): string {
    return `If you meant a range, write ${title} U.S.C. ${SECTION_SIGN}${SECTION_SIGN} ${from} to ${to}.`;
  },

  reservedTitle: 'Title 53 is reserved and has no sections.',

  /** `notes` revision notes list the old number, under a key such as `46 App.:688`. */
  noSuchAppendix(title: string, section: string | undefined, notes: number): string {
    // OLRC: "omitted from the Code upon the completion of the enactment of Title 46 into positive law".
    const gone =
      title === '46'
        ? 'The title 46 appendix was eliminated when title 46 was enacted into positive law.'
        : `The current Code has no appendix to title ${title}.`;
    if (section === undefined || notes === 0) return gone;
    return `${gone} ${revisionNotes(`${title} App.`, section, notes)}`;
  },

  noSuchTitle: 'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',

  title50Appendix(number: string): string {
    return `The title 50 appendix was eliminated and its sections moved into title 50. Call uscode_search_sections with in: "notes", query: "\\"section ${number} of the former Appendix\\"".`;
  },

  title5Appendix:
    'The acts of the title 5 appendix were re-enacted in title 5. Call uscode_search_sections with in: "names" and the act\'s name.',

  appendixItem(appendixKey: string): string {
    return `That appendix item cannot be addressed by number. Call uscode_browse_titles with unit ${appendixKey}.`;
  },

  note: 'The citation points to a note under this section. Notes are listed; pass notes with a topic or number to read one.',

  etSeq(parentKey: string): string {
    return `Only the first section is returned. Call uscode_browse_titles with unit ${parentKey} for what follows.`;
  },

  edition(parenthetical: string): string {
    return `${parenthetical} was set aside. The text is current through the release point.`;
  },

  leftover(tail: string, citation: string): string {
    return `"${tail}" after ${citation} could not be read. Send each provision as its own citation.`;
  },

  regulation:
    'That is a regulation or Federal Register citation. This server covers the United States Code only.',

  noTitleNumber(number: string): string {
    if (/^\d+[-\u{2013}]\d+$/u.test(number)) {
      return `For a public law, write Pub. L. ${number} and call uscode_find_references. For a section, add the title number.`;
    }
    return `Add the title number, for example 42 U.S.C. ${SECTION_SIGN} ${number}.`;
  },

  sectionOfAct(input: string): string {
    return `That cites a section of an act. Call uscode_find_references with "${input}" to find where it is codified.`;
  },

  unknownForm:
    'Not read as a citation. To find a law by name, call uscode_search_sections with in: "names"; for a section of that law, then call uscode_find_references with its law value and the section, for example "Pub. L. 93-112, § 504". To search by words, use in: "text".',

  /** A chapter, rule, plan, act section, or key that names nothing. */
  noSuchUnit(parentKey: string | undefined): string {
    return `Nothing in the Code has this address. Call uscode_browse_titles with ${parentKey === undefined ? 'no unit to list the titles' : `unit ${parentKey} to see what it holds`}.`;
  },

  hierarchyUnit(key: string): string {
    return `Call uscode_browse_titles with unit ${key} to list what it holds.`;
  },
} as const;
