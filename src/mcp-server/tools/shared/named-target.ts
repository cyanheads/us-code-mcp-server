/**
 * @fileoverview Turns a target that gives a law by its name into that law, or says why it leads to
 * no one law.
 * @module mcp-server/tools/shared/named-target
 */

import {
  formatLaw,
  formatLawSection,
  formatSection,
} from '../../../services/us-code/citation/format-citation.js';
import { wereSetAside } from '../../../services/us-code/citation/guidance.js';
import {
  normalizeCitation,
  spellingOf,
} from '../../../services/us-code/citation/normalize-citation.js';
import {
  citeLaw,
  type LawCitation,
} from '../../../services/us-code/citation/parse-law-citation.js';
import { parseNamedLaw } from '../../../services/us-code/citation/parse-named-law.js';
import type { NameMatch, StoredName } from '../../../services/us-code/named-laws.js';
import type { UsCodeIndex } from '../../../services/us-code/us-code-index.js';

/** The law behind a name. */
export interface NamedTarget {
  readonly law: LawCitation;
  /** How the name was read. */
  readonly notices: readonly string[];
  /** Other laws that enacted the provisions where the name stands: this one may have changed them. */
  readonly olderLaws: readonly string[];
}

/** Why a name leads to no law, or to several. */
export interface RefusedName {
  readonly hint?: string;
  readonly message: string;
}

const COPY_ONE = 'Call again with one of the targets in the message.';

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

/** The laws among some rows, those with the section in a source credit if there are any. */
function choices(
  rows: readonly StoredName[],
  section: string | undefined,
  index: UsCodeIndex,
): { readonly credited: number; readonly list: string } {
  const laws = lawsOf(rows);
  const credited =
    section === undefined ? [] : laws.filter((law) => isCredited(law, section, index));
  const list = (credited.length > 0 ? credited : laws).map((law) => {
    const target = section === undefined ? formatLaw(law) : formatLawSection(law, section);
    return `"${target}" (${namesOf(rows.filter((row) => row.law === law))})`;
  });
  return { credited: credited.length, list: list.join('; ') };
}

/** For a name that OLRC gives without a law. */
function refuseWithoutLaw(
  { namesakes, reading, rows }: NameMatch,
  section: string | undefined,
  input: string,
  index: UsCodeIndex,
): RefusedName {
  const places = rows.map(({ note, unit }) => {
    const { citation, key = '' } = index.summary(unit) ?? {};
    return {
      note: index.notes(unit).find(({ id }) => id === note)?.number,
      unit: citation ?? key,
    };
  });
  const stands = places.map(({ note, unit }) =>
    note === undefined ? unit : `note ${note} of ${unit}`,
  );
  const { list } = choices(namesakes, section, index);
  const [first] = places;
  const note = first?.note === undefined ? '' : ` and ${first.note} in notes`;
  return {
    message: `OLRC gives no law with the name "${showName(reading.name, input, rows)}". It stands in ${stands.join(' and ')}.${list && ` With a year it is the name of ${list}.`}`,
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
  if (rows.length === 0) {
    const { list } = choices(namesakes, section, index);
    return {
      message: `OLRC gives no law the name "${name}".${list && ` With another year or without one: ${list}.`}`,
      ...(list && { hint: COPY_ONE }),
    };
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
    const target =
      law.section === undefined ? law.citation : formatLawSection(law.law, law.section);
    return {
      law,
      notices: [`${wereSetAside([showName(name, input)])}: only ${target} is looked up.`],
      olderLaws: [],
    };
  }
  const { codeTitle, readings, section } = named;
  if (codeTitle !== undefined && section !== undefined) {
    const path = readings[0]?.setAside.filter((part) => part.startsWith('(')).join('') ?? '';
    const cited = formatSection(codeTitle, section) + path;
    return {
      message: `"${input}" can mean ${cited}, or section ${section} of an act.`,
      hint: `Ask for "${cited}", or for the section of the act without the title, for example "Clean Air Act \u{a7} 111".`,
    };
  }
  const match = index.names.find(readings);
  return match && findNamed(match, section, input, index);
}
