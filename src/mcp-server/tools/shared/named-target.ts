/**
 * @fileoverview Turns a target that gives a law by its name into that law, or says why it leads to
 * no one law, with the targets that can be meant.
 * @module mcp-server/tools/shared/named-target
 */

import {
  formatLaw,
  formatLawSection,
  formatSection,
} from '../../../services/us-code/citation/format-citation.js';
import {
  normalizeCitation,
  spellingOf,
} from '../../../services/us-code/citation/normalize-citation.js';
import {
  citeLaw,
  type LawCitation,
} from '../../../services/us-code/citation/parse-law-citation.js';
import {
  type NamedLaw,
  parseNamedLaw,
} from '../../../services/us-code/citation/parse-named-law.js';
import type {
  NameMatch,
  PositiveLawSection,
  StoredName,
} from '../../../services/us-code/named-laws.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';

/** The law behind a name. */
export interface NamedTarget {
  readonly law: LawCitation;
  /** How the name was read. */
  readonly notices: readonly string[];
  /** Other laws that enacted the provisions where the name stands: this one may have changed them. */
  readonly olderLaws: readonly string[];
  /** Words set aside alongside the law (e.g., an act's name written before a `Pub. L.`). */
  readonly setAside?: readonly string[];
}

/** Why a name leads to no law, or to several. */
export interface RefusedName {
  readonly hint?: string;
  readonly message: string;
}

const COPY_ONE = 'Call again with one of the targets in the message.';
const COPY_CODE_OR_LAW =
  'Call again with one of the targets in the message, or read the Code section with uscode_get_section.';
/** For names that only hold the words of the one asked for: another act can be meant. */
const COPY_MEANT =
  'If one of the names in the message is the act you mean, call again with its target. Otherwise give the full name of the act or its law.';
const COPY_MEANT_OR_READ =
  'If one of the names in the message is the act you mean, call again with its target, or read its Code section with uscode_get_section. Otherwise give the full name of the act or its law.';

/** Laws that are all given as targets when their names hold the words of a shortened one. */
const FEW_LAWS = 5;
/** Laws whose sections are looked up for it. Among more, a section with the number is chance. */
const MOST_LAWS = 20;

const subdivisionPath = (setAside: readonly string[]): string =>
  setAside.filter((part) => part.startsWith('(')).join('');

const lawsOf = (rows: readonly StoredName[]): string[] => [
  ...new Set(rows.flatMap(({ law }) => law ?? [])),
];

const namesOf = (rows: readonly StoredName[]): string =>
  [...new Set(rows.map(({ name }) => name))].join(', ');

/**
 * A name out of a citation that was read, whose dashes and quotation marks are folded: as OLRC prints
 * it where only those differ, and otherwise as it was written.
 */
export function showName(name: string, input: string, rows: readonly StoredName[] = []): string {
  const printed = rows.find((row) => normalizeCitation(row.name) === name)?.name;
  return printed ?? spellingOf(input).last(name);
}

/** Whether a source credit names a section of a law, which then enacted or amended the provision. */
export function isCredited(law: string, section: string, index: UsCodeIndex): boolean {
  return index.references.countToLaw({ law, section }, { foundIn: 'source_credit' }).total > 0;
}

/** A law, or its section, as a target to copy, with the names that some rows give it. */
function lawChoice(law: string, section: string | undefined, rows: readonly StoredName[]): string {
  const target = section === undefined ? formatLaw(law) : formatLawSection(law, section);
  return `"${target}" (${namesOf(rows.filter((row) => row.law === law))})`;
}

/** The laws among some rows, those with the section in a source credit if there are any. */
function choices(
  rows: readonly StoredName[],
  section: string | undefined,
  index: UsCodeIndex,
): { readonly count: number; readonly credited: number; readonly list: string } {
  const laws = lawsOf(rows);
  const credited =
    section === undefined ? [] : laws.filter((law) => isCredited(law, section, index));
  const shown = credited.length > 0 ? credited : laws;
  const list = shown.map((law) => lawChoice(law, section, rows)).join('; ');
  return { count: shown.length, credited: credited.length, list };
}

/**
 * A section of the Code as a target to copy, with the subdivision that was asked for. Behind it
 * stand its heading and, where the name was not given in full, the names that lead to it.
 */
function codeChoice(
  { citation, heading, key, names, repeated }: PositiveLawSection,
  setAside: readonly string[],
  { showNames }: { readonly showNames: boolean },
): string {
  const path = subdivisionPath(setAside);
  const keyPath = path === '' ? '' : `/${path.slice(1, -1).replaceAll(')(', '/')}`;
  const target = repeated ? `${key}${keyPath}` : `${citation}${path}`;
  return `"${target}" (${showNames ? `${names.join(', ')}: ` : ''}${heading})`;
}

/** For an act in a positive-law title whose section number can mean a Code section or a law's. */
function refusePositiveLaw(
  { namesakes, reading, rows }: NameMatch,
  section: string,
  input: string,
  sections: readonly PositiveLawSection[],
  index: UsCodeIndex,
): RefusedName {
  const code = sections.map((each) => codeChoice(each, reading.setAside, { showNames: false }));
  // A name without a law can still be the name of one with a year.
  const named = rows.some(({ law }) => law !== undefined) ? rows : namesakes;
  const { count, list } = choices(named, section, index);
  const laws = count > 1 ? `one of these laws: ${list}` : list;
  return {
    message: `"${input}" can mean ${code.join('; ')}${laws && `, or ${laws}`}.`,
    hint: COPY_CODE_OR_LAW,
  };
}

/** Where OLRC gives a name: a unit, and the number of the note there. */
interface Place {
  readonly note: number | undefined;
  readonly unit: string;
}

function placesOf(rows: readonly StoredName[], index: UsCodeIndex): Place[] {
  return rows.map(({ note, unit }) => {
    const { citation, key = '' } = index.summary(unit) ?? {};
    return {
      note: index.notes(unit).find(({ id }) => id === note)?.number,
      unit: citation ?? key,
    };
  });
}

/** `note 1 of 28 U.S.C. \u{a7} 2671`, and the same for each other place. */
const listPlaces = (places: readonly Place[]): string =>
  places
    .map(({ note, unit }) => (note === undefined ? unit : `note ${note} of ${unit}`))
    .join(' and ');

/** For a name that OLRC gives without a law. */
function refuseWithoutLaw(
  { namesakes, reading, rows }: NameMatch,
  section: string | undefined,
  input: string,
  index: UsCodeIndex,
): RefusedName {
  const places = placesOf(rows, index);
  const { list } = choices(namesakes, section, index);
  const [first] = places;
  const note = first?.note === undefined ? '' : ` and ${first.note} in notes`;
  return {
    message: `OLRC gives no law with the name "${showName(reading.name, input, rows)}". It stands in ${listPlaces(places)}.${list && ` With a year it is the name of ${list}.`}`,
    hint: list
      ? COPY_ONE
      : `To read which law the act was, call uscode_get_section with ${first?.unit} in citations${note}. Then ask for that law with the section.`,
  };
}

function findNamed(
  match: NameMatch,
  section: string | undefined,
  input: string,
  index: UsCodeIndex,
): NamedTarget | RefusedName {
  const { namesakes, reading, rows } = match;
  const name = showName(reading.name, input, rows);
  const sections =
    section === undefined
      ? []
      : index.names.positiveLawSections(rows.length > 0 ? rows : namesakes, section);
  if (rows.length === 0) {
    const code = sections.map((each) => codeChoice(each, reading.setAside, { showNames: true }));
    const list = [...code, choices(namesakes, section, index).list].filter(Boolean).join('; ');
    return {
      message: `OLRC gives no law the name "${name}".${list && ` With another year or without one: ${list}.`}`,
      ...(list && { hint: code.length > 0 ? COPY_CODE_OR_LAW : COPY_ONE }),
    };
  }
  if (section !== undefined && sections.length > 0) {
    return refusePositiveLaw(match, section, input, sections, index);
  }
  const [law, ...others] = lawsOf(rows);
  if (law === undefined) return refuseWithoutLaw(match, section, input, index);
  if (others.length > 0) {
    const { credited, list } = choices(rows, section, index);
    const which =
      section === undefined
        ? 'Ask for one of them'
        : credited === 0
          ? `No source credit has a § ${section} of any of them`
          : `${credited} of them ${credited === 1 ? 'has' : 'have'} a § ${section} in a source credit`;
    return {
      message: `"${name}" is the name of ${others.length + 1} laws. ${which}: ${list}.`,
      hint: COPY_ONE,
    };
  }
  const named = rows.filter((row) => row.law === law);
  const printed = namesOf(named);
  const asPrinted = printed === name ? '' : ` (${printed})`;
  if (section === undefined) {
    return {
      message: `"${name}"${asPrinted} is a name given with ${formatLaw(law)}, which can hold more than the act. Add a section to the name, or ask for "${formatLaw(law)}".`,
    };
  }
  const notices = [`"${name}" was looked up as ${formatLaw(law)}${asPrinted}.`];
  const { list } = choices(
    namesakes.filter((row) => row.law !== law),
    section,
    index,
  );
  if (list) notices.push(`With a year the name also belongs to ${list}.`);
  const unknown = namesOf(
    rows.filter((row) => !row.law && !named.some((each) => each.year === row.year)),
  );
  if (unknown) notices.push(`OLRC gives no law with ${unknown}.`);
  const enacting = new Set(named.flatMap(({ unit }) => index.names.enactingLaw(unit) ?? []));
  return {
    law: citeLaw(law, { section, setAside: [...reading.setAside] }),
    notices,
    olderLaws: [...enacting].filter((older) => older !== law),
  };
}

/**
 * Reads a target that nothing else reads. Undefined when it is no name and holds none, or names
 * nothing that the Code gives a name.
 */
export function readNamedTarget(
  input: string,
  index: UsCodeIndex,
): NamedTarget | RefusedName | undefined {
  const named = parseNamedLaw(input);
  if (!named) return;
  if (named.kind === 'with_law') {
    const { law, name } = named;
    return {
      law,
      notices: [],
      olderLaws: [],
      setAside: [showName(name, input)],
    };
  }
  const { codeTitle, readings, section } = named;
  if (codeTitle !== undefined && section !== undefined) {
    const path = subdivisionPath(readings[0]?.setAside ?? []);
    const cited = formatSection(codeTitle, section) + path;
    return {
      message: `"${input}" can mean ${cited}, or section ${section} of an act.`,
      hint: `Ask for "${cited}", or for the section of the act without the title, for example "Clean Air Act \u{a7} 111".`,
    };
  }
  const match = index.names.find(readings);
  return match && findNamed(match, section, input, index);
}

/**
 * The names among those with the words of a shortened one that OLRC gives without a law, and that
 * lead to no section of the Code. Each stands with its places, and none is a target.
 */
function listWithoutLaw(
  rows: readonly StoredName[],
  code: readonly PositiveLawSection[],
  index: UsCodeIndex,
): string {
  const known = new Set([
    ...rows.flatMap(({ law, name }) => (law === undefined ? [] : name)),
    ...code.flatMap(({ names }) => names),
  ]);
  const without = Map.groupBy(
    rows.filter(({ name }) => !known.has(name)),
    ({ name }) => name,
  );
  if (without.size > FEW_LAWS) return '';
  return [...without]
    .map(([name, places]) => `${name} (${listPlaces(placesOf(places, index))})`)
    .join('; ');
}

/** Says which of a few laws have the section in a source credit, unless all of them do. */
function tellCredited(laws: readonly string[], credited: readonly string[], section: string) {
  if (credited.length === laws.length) return '';
  if (credited.length === 0) {
    const which = laws.length === 1 ? 'this law' : 'any of these laws';
    return `No source credit has a \u{a7} ${section} of ${which}.`;
  }
  const have = credited.length === 1 ? 'has' : 'have';
  return `Only ${credited.map(formatLaw).join(' and ')} ${have} a \u{a7} ${section} in a source credit.`;
}

/**
 * For a name that no law has in any year: what the names that hold its words lead to. `Dodd-Frank
 * Act \u{a7} 922` is a guess at one of them, so none is looked up. Undefined when they lead nowhere.
 *
 * An acronym alone is often shared by chance, so its section has to be known: `IDEA \u{a7} 614` is no
 * section of the 21st Century IDEA.
 */
export function suggestNames(
  { readings, section }: Extract<NamedLaw, { readonly kind: 'name_only' }>,
  input: string,
  index: UsCodeIndex,
): RefusedName | undefined {
  const match = index.names.findByWords(readings);
  if (!match) return;
  const { isAcronym, reading, rows, words } = match;
  const named = lawsOf(rows);
  const asked = named.length <= MOST_LAWS ? section : undefined;
  const code = asked === undefined ? [] : index.names.positiveLawSections(rows, asked);
  const credited = asked === undefined ? [] : named.filter((law) => isCredited(law, asked, index));
  const laws = isAcronym && asked !== undefined ? credited : named;
  if (laws.length === 0 && code.length === 0) return;

  const leading = credited.length <= FEW_LAWS ? credited : [];
  const shown = laws.length <= FEW_LAWS ? [...new Set([...credited, ...laws])] : leading;
  const targets = [
    ...code.map((each) => codeChoice(each, reading.setAside, { showNames: true })),
    ...shown.map((law) => lawChoice(law, section, rows)),
  ];
  const said = [`OLRC gives no law the name "${showName(reading.name, input)}".`];
  if (targets.length > 0) said.push(`Names with these words: ${targets.join('; ')}.`);
  if (laws.length > FEW_LAWS) {
    const having =
      asked === undefined
        ? ''
        : credited.length === 0
          ? `, and no source credit has a \u{a7} ${asked} of any of them`
          : `, ${credited.length} of them with a \u{a7} ${asked} in a source credit`;
    said.push(
      `${laws.length} laws have names with these words${having}.`,
      `To list them all, call uscode_search_sections with in: "names", query: "${words}".`,
    );
  } else if (asked !== undefined && laws.length > 0) {
    said.push(tellCredited(laws, credited, asked));
  }
  const without = named.length <= MOST_LAWS && !isAcronym ? listWithoutLaw(rows, code, index) : '';
  if (without) said.push(`Without a law: ${without}.`);
  return {
    message: said.filter(Boolean).join(' '),
    ...(targets.length > 0 && { hint: code.length > 0 ? COPY_MEANT_OR_READ : COPY_MEANT }),
  };
}
