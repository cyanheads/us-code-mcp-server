/**
 * @fileoverview What a caller is told when a citation is not simply found. These strings are part
 * of the tool's output.
 * @module services/us-code/citation/guidance
 */

import type { PrintedCommitteeNote } from './committee-note.js';
import { type RevisionSection, revisionQuery } from './revision-source.js';

const SECTION_SIGN = '\u{a7}';

/** `1 reference`, `138 references`. */
export function count(n: number, singular: string): string {
  return `${n} ${n === 1 ? singular : `${singular}s`}`;
}

/** Revision notes print an old section as `41:5`, or `46 App.:688`. */
function revisionNotes(code: string, number: string, notes: readonly RevisionSection[]): string {
  const source = `${/^\d/.test(code) ? 'the old' : code} ${SECTION_SIGN} ${number}`;
  if (notes.length > 10) {
    return `Revision notes under ${notes.length} sections list ${source}. Search results can include longer numbers. Call uscode_search_sections with in: "notes", query: ${JSON.stringify(revisionQuery(code, number))}, ${REVISION_TOPIC}.`;
  }
  const lines = [];
  for (const [isNote, entries] of Map.groupBy(notes, (entry) => entry.isNote)) {
    const citations = join(entries.map(({ citation }) => citation));
    lines.push(`Revision notes under ${citations} list ${isNote ? 'a note to ' : ''}${source}.`);
  }
  return lines.join(' ');
}

const REVISION_TOPIC = 'note_topics: ["historicalAndRevision"]';

/** `a`, `a and b`, or `a, b, and c`. */
function join(items: readonly string[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/** `note 1 (1937)`, `notes 2, 3, and 4 (1966)`. */
function nameNotes({ heading, numbers, year }: PrintedCommitteeNote): string {
  const [first, ...others] = numbers;
  const noun = others.length === 0 ? 'note' : 'notes';
  return `${noun} ${join([first, ...others].map(String))} (${year ?? heading})`;
}

/** `(Title IX) and "as amended" were set aside`, to begin a sentence with. */
export function wereSetAside(parts: readonly string[]): string {
  const named = parts.map((part) => (part.startsWith('(') ? part : `"${part}"`));
  return `${join(named)} ${parts.length === 1 ? 'was' : 'were'} set aside`;
}

interface NamedNote {
  readonly heading?: string;
  readonly number: number;
}

/** A sentence that names notes to read before quoting. */
interface NotesToRead {
  /** Reads the notes. Absent when the answer has their text. */
  readonly call: string | undefined;
  readonly notes: readonly NamedNote[];
  /** Whose notes they are. */
  readonly unit: string;
}

/** `note 1 (Repeal of Section), note 2` */
function listNotes(notes: readonly NamedNote[]): string {
  return notes
    .map(({ heading, number }) => `note ${number}${heading === undefined ? '' : ` (${heading})`}`)
    .join(', ');
}

function readBeforeQuoting({ call, notes }: Pick<NotesToRead, 'call' | 'notes'>): string {
  const next = call === undefined ? '' : `: ${call}`;
  return `Read ${notes.length === 1 ? 'it' : 'them'} before quoting${next}.`;
}

const someNotes = ({ length }: readonly NamedNote[]): string => (length === 1 ? 'a note' : 'notes');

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

  /** The labels after a printed parent may have keys of their own. */
  enclosing(printed: string, label: string, rest: string, keys: readonly string[] = []): string {
    const marked = keys.length ? ` OLRC marks ${rest} as ${join(keys)}.` : '';
    return `OLRC does not mark ${printed} separately. ${printedInside(printed, label, marked ? '' : rest)}${marked}`;
  },

  misplaced(first: string, markedAs: string, printed: string, label: string, missing: string) {
    return `OLRC's markup has ${first} in another place, as ${markedAs}. ${printedInside(printed, label, missing)}`;
  },

  /** For a label that follows the parts of a level instead of standing in one of them. */
  beside(label: string, part: string, markedAs: string, level: string): string {
    return `OLRC marks ${label} beside ${part} and not inside it, as ${markedAs}. The text of ${level} is returned and holds both.`;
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
    const advice =
      pointsTo.length > 1
        ? 'Check the notes of the listed sections before relying on the old labels.'
        : "Labels can change on transfer; read that section's amendments note.";
    const target = pointsTo.length ? ` It points to ${pointsTo.join(', ')}. ${advice}` : '';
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

  oldNumber(title: string, number: string, notes: readonly RevisionSection[]): string {
    return revisionNotes(title, number, notes);
  },

  /** `sections` carry the number's text today, as their amendment notes say. */
  renumbered(number: string, sections: readonly string[]): string {
    return `OLRC's notes say that an earlier ${SECTION_SIGN} ${number} was renumbered: it is now ${sections.join(' or ')}. Labels and wording can have changed since; read the amendments note there.`;
  },

  /** For a live section whose number another one had before. `sections` are where that one is now. */
  reusedNumber(number: string, sections: readonly string[]): string {
    return `An earlier ${SECTION_SIGN} ${number} was renumbered and is now ${sections.join(' or ')}. An older document that cites ${SECTION_SIGN} ${number} can mean that one.`;
  },

  maybeRange(title: string, from: string, to: string): string {
    return `If you meant a range, write ${title} U.S.C. ${SECTION_SIGN}${SECTION_SIGN} ${from} to ${to}.`;
  },

  reservedTitle: 'Title 53 is reserved and has no sections.',

  noSuchAppendix(
    title: string,
    section: string | undefined,
    notes: readonly RevisionSection[],
  ): string {
    // OLRC: "omitted from the Code upon the completion of the enactment of Title 46 into positive law".
    const gone =
      title === '46'
        ? 'The title 46 appendix was eliminated when title 46 was enacted into positive law.'
        : `The current Code has no appendix to title ${title}.`;
    if (section === undefined || notes.length === 0) return gone;
    return `${gone} ${revisionNotes(`${title} App.`, section, notes)}`;
  },

  noSuchTitle: 'The Code has titles 1 to 54. Call uscode_browse_titles with no unit to list them.',

  title50Appendix(number: string, notes: readonly RevisionSection[]): string {
    const lead = notes.length
      ? `The title 50 appendix was eliminated. ${revisionNotes('50 App.', number, notes)} Check separately for reclassification into title 50.`
      : 'The title 50 appendix was eliminated and its sections moved into title 50.';
    return `${lead} Call uscode_search_sections with in: "notes", query: "\\"section ${number} of the former Appendix\\"".`;
  },

  /** `acts` are the ones whose section with that number revision notes list. */
  title5Appendix(
    section: string | undefined,
    acts: readonly {
      readonly name: string;
      readonly short: string;
      readonly notes: readonly RevisionSection[];
    }[],
  ): string {
    const moved = 'The acts of the title 5 appendix were re-enacted in title 5.';
    const [act] = acts;
    if (!act || section === undefined) {
      return `${moved} Call uscode_search_sections with in: "names" and the act's name.`;
    }
    const number = `${SECTION_SIGN} ${section}`;
    const which =
      acts.length === 1
        ? `One of them had a ${number}, the ${act.name}, which revision notes call ${act.short}`
        : `Several had a ${number}, and the number after App. does not say which is meant. Revision notes call them ${join(acts.map(({ name, short }) => `${short} (${name})`))}`;
    const sources = acts.map(({ short, notes }) => revisionNotes(short, section, notes));
    return `${moved} ${which}. ${sources.join(' ')}`;
  },

  /** `notes` print the rules, in order. `note` prints the one that was asked for. */
  habeasRules(
    section: string,
    rule: string | undefined,
    note: number | undefined,
    notes: readonly number[],
  ): string {
    const set = `Rules Governing Section ${section} ${section === '2254' ? 'Cases' : 'Proceedings'}`;
    const place = `The Code prints the ${set} only in the notes of 28 U.S.C. ${SECTION_SIGN} ${section}, under headings that do not name them.`;
    const call = `call uscode_get_section with citations: ["28 U.S.C. ${SECTION_SIGN} ${section}"],`;
    const select = (numbers: readonly number[]) =>
      `notes: [${numbers.map((number) => `"${number}"`).join(', ')}].`;
    if (note !== undefined)
      return `${place} Rule ${rule} is in note ${note}: ${call} ${select([note])}`;
    if (notes.length === 0) return `${place} To read them, ${call} detail: "full", notes: ["all"].`;
    const what =
      rule === undefined
        ? 'To read them,'
        : `No note prints a Rule ${rule}. For the ones there are,`;
    return `${place} ${what} ${call} ${select(notes)}`;
  },

  appendixItem(appendixKey: string): string {
    return `That appendix item cannot be addressed by number. Call uscode_browse_titles with unit ${appendixKey}.`;
  },

  /**
   * Names the notes behind it too, since a note of the committee can be a heading without text. They
   * are read without the rule, which can leave no room for the last of them.
   */
  committeeNote({ heading, numbers }: PrintedCommitteeNote): string {
    const [first, ...behind] = numbers;
    const points = `The citation points to note ${first}, ${heading}.`;
    if (behind.length === 0) return `${points} Pass notes: ["${first}"] to read it.`;
    const [notes, follow, headings] =
      behind.length === 1
        ? ['Note', 'follows', 'another heading']
        : ['Notes', 'follow', 'other headings'];
    const selected = numbers.map((number) => `"${number}"`).join(', ');
    return `${points} ${notes} ${join(behind.map(String))} ${follow} it under ${headings}. Pass detail: "outline", notes: [${selected}] to read them.`;
  },

  /** `asked` is what no note matches: `of 1975`. Absent when the citation leaves the note open. */
  committeeNotes(
    rule: string,
    asked: string | undefined,
    printed: readonly PrintedCommitteeNote[],
  ): string {
    if (printed.length === 0) return `OLRC prints no advisory committee's note under ${rule}.`;
    const list = printed.map(nameNotes).join('; ');
    const next = 'Pass the number of one in notes to read it.';
    return asked === undefined
      ? `The advisory committee's notes under ${rule}: ${list}. ${next}`
      : `${rule} has no advisory committee's note ${asked}. The ones it has: ${list}. ${next}`;
  },

  noNotes(unit: string): string {
    return `The citation points to a note, and ${unit} has none. To search the notes of the whole Code, call uscode_search_sections with in: "notes".`;
  },

  note: 'The citation points to a note under this section. Pass notes with a topic or number to read one; detail: "auto" lists them.',

  etSeq(parentKey: string): string {
    return `Only the first section is returned. Call uscode_browse_titles with unit ${parentKey} for what follows.`;
  },

  /** Letters after a number that can be `et seq.` or belong to it. */
  followingOrNumber(code: string, number: string): string {
    return `"ff." can mean what follows ${SECTION_SIGN} ${number}, or be part of ${SECTION_SIGN} ${number}ff. Write ${code} ${SECTION_SIGN} ${number} et seq. or ${code} ${SECTION_SIGN} ${number}ff.`;
  },

  /** An edition, a name, or a remark, as written. */
  setAside(parts: readonly string[]): string {
    return `${wereSetAside(parts)}. The text is current through the release point.`;
  },

  /** For an edition: `isReused` when the note says the number was another section's. */
  priorProvisions(isReused: boolean): string {
    return isReused
      ? 'This number belonged to another section before, which the citation may mean: pass notes: ["priorProvisions"] to see where that section went.'
      : 'OLRC has a note on what came before this section: pass notes: ["priorProvisions"] to read it.';
  },

  /** `holds` is the provision that was asked for when `unit` is one around it. */
  unshownChanges({
    call,
    holds,
    notes,
    unit,
  }: NotesToRead & { readonly holds: string | undefined }): string {
    const changes = notes.length === 1 ? 'a change' : 'changes';
    const around = holds === undefined ? '' : `, which holds ${holds},`;
    return `OLRC marks ${changes} to ${unit}${around} that the text does not show: ${listNotes(notes)}. ${readBeforeQuoting({ call, notes })}`;
  },

  /** Says no more than that amounts can differ: some notes repeat the amounts of the text. */
  adjustedAmounts({ call, notes, unit }: NotesToRead): string {
    return `OLRC has ${someNotes(notes)} on adjusted amounts under ${unit}: ${listNotes(notes)}. Amounts in force can differ from the text. ${readBeforeQuoting({ call, notes })}`;
  },

  /** Does not say that the unit ends: some of these ends were repealed, or are of a former provision. */
  terminationDates({ call, notes, unit }: NotesToRead): string {
    return `OLRC has ${someNotes(notes)} on a termination date under ${unit}: ${listNotes(notes)}. ${readBeforeQuoting({ call, notes })}`;
  },

  leftover(tail: string, citation: string): string {
    return `"${tail}" after ${citation} could not be read. Send each provision as its own citation.`;
  },

  /** For words behind a citation that are not its heading. `isCiting` when they cite something. */
  otherHeading(
    words: string,
    citation: string,
    headings: readonly string[],
    isCiting: boolean,
  ): string {
    const real = headings.map((heading) => `"${heading}"`).join(' or ');
    const next = isCiting
      ? 'and send each provision as its own citation, without words behind it'
      : 'or send the citation alone to read it as it is now';
    return `"${words}" after ${citation} is not its heading, which is ${real}. A different heading can mean a wrong number or an older edition. Check the number, ${next}.`;
  },

  /** For a later item of a list. `choices` are in the Code, or none of them is. */
  openLevel(
    labels: string,
    citation: string,
    choices: readonly string[],
    areThere: boolean,
  ): string {
    const absent = areThere
      ? ''
      : `, ${choices.length > 2 ? 'none' : 'neither'} of which the Code has`;
    return `"${labels}" after ${citation} can mean ${choices.join(' or ')}${absent}. Send each provision as its own citation, with all of its labels.`;
  },

  /** For a range of subdivisions that is answered by one of its ends. */
  unmarkedRange: 'A range is listed only when OLRC marks both of its ends.',

  /** `between` are the sections around that place whose headings name no article. */
  noSuchArticle(
    article: string,
    nearest: readonly { readonly article: string; readonly citation: string }[],
    between: readonly string[],
  ): string {
    const near = nearest.map((each) => `art. ${each.article} (${each.citation})`);
    const lines = [`No heading in 10 U.S.C. ch. 47 prints article ${article}.`];
    if (near.length > 0) lines.push(`Nearest: ${near.join(', ')}.`);
    if (between.length > 0) {
      const stand = between.length === 1 ? 'stands' : 'stand';
      lines.push(
        `${join(between)} ${stand} between them and ${between.length === 1 ? 'names' : 'name'} no article: the heading of a repealed section has none.`,
      );
    }
    return lines.join(' ');
  },

  lead(lead: string, citation: string): string {
    return `"${lead}" before ${citation} could not be read, and it can change what is cited. Send the citation alone, or a key or citation for the other provision.`;
  },

  noRuleSet(rule: string): string {
    return `Name the set of rules: Fed. R. Civ. P. ${rule}, or the same with Fed. R. Crim. P., Fed. R. Evid., Fed. R. App. P., or Fed. R. Bankr. P.`;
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

  wholeLaw(law: string): string {
    return `That is a law, not a provision of the Code. Call uscode_find_references with "${law}" to list the sections it enacted, amended, or repealed.`;
  },

  unknownForm:
    'Not read as a citation. For a section of an act, call uscode_find_references with the full name of the act and the section, for example "Clean Air Act § 111". To find a law by name, call uscode_search_sections with in: "names"; to search by words, use in: "text".',

  /** A chapter, rule, plan, act section, or key that names nothing. */
  noSuchUnit(parentKey: string | undefined): string {
    return `Nothing in the Code has this address. Call uscode_browse_titles with ${parentKey === undefined ? 'no unit to list the titles' : `unit ${parentKey} to see what it holds`}.`;
  },

  hierarchyUnit(key: string): string {
    return `Call uscode_browse_titles with unit ${key} to list what it holds.`;
  },
} as const;
