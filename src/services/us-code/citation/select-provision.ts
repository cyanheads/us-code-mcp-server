/**
 * @fileoverview Answers for units that were found: which of them a subdivision path selects, and
 * what to say when it selects none, or more than one.
 * @module services/us-code/citation/select-provision
 */

import type { CitationLookup } from './citation-lookup.js';
import { formatPath } from './format-citation.js';
import { guidance } from './guidance.js';
import { countUnmarked, findMisplaced } from './printed-labels.js';
import type { Resolution, ResolvedUnit } from './resolved-citation.js';
import {
  childIndices,
  matchPath,
  type OutlineEntry,
  type PathMatch,
  subdivisionKeys,
} from './subdivision.js';

/** Units that hold statutory text. The other kinds hold units. */
export const PROVISION_KINDS: ReadonlySet<string> = new Set([
  'courtRule',
  'reorganizationPlan',
  'section',
]);

/** Answer for units named without a path. */
export function answerUnits(
  lookup: CitationLookup,
  units: readonly ResolvedUnit[],
  citation: string,
): Resolution {
  if (units.length > 1) {
    const choices = units.map(({ unit }) => unit);
    return {
      outcome: 'ambiguous',
      units,
      guidance: [guidance.ambiguousSection(citation, choices)],
    };
  }
  const unit = units[0]?.unit;
  const isContainer = unit && !PROVISION_KINDS.has(unit.kind) && lookup.text(unit.id) === '';
  return {
    outcome: 'found',
    units,
    guidance: isContainer ? [guidance.hierarchyUnit(unit.key)] : [],
  };
}

/**
 * Answer for a path inside one or more units. The units that have the path win over those that
 * do not. When none has it, the closest level that exists is returned, and the text decides
 * whether the label is printed without markup, or marked in another place.
 */
export function answerPath(
  lookup: CitationLookup,
  candidates: readonly ResolvedUnit[],
  labels: readonly string[],
  citation: string,
  match: (outline: readonly OutlineEntry[]) => PathMatch,
): Resolution {
  const attempts = candidates.map((candidate) => {
    const outline = lookup.outline(candidate.unit.id);
    return { candidate, outline, match: match(outline) };
  });

  const found = attempts.flatMap(({ candidate, outline, match: { kind, indices } }) =>
    kind === 'found' ? indices.map((index) => subdivisionOf(candidate, outline, index)) : [],
  );
  if (found.length > 1) {
    return {
      outcome: 'ambiguous',
      units: found,
      guidance: [ambiguousPath(found, labels, citation)],
    };
  }
  if (found.length === 1) return { outcome: 'found', units: found, guidance: [] };

  const levels = attempts.flatMap(({ candidate, outline, match: past }) => {
    if (past.kind === 'found') return [];
    const text = lookup.text(candidate.unit.id);
    const parents = past.indices.length > 0 ? past.indices : [undefined];
    return parents.map((parent) => ({
      candidate,
      depth: past.depth,
      isPlaceholder: candidate.unit.status !== 'current' && text === '',
      outline,
      parent,
      text,
      unit: levelOf(candidate, outline, parent),
    }));
  });

  const printed = levels.map(({ depth, outline, parent, text }) =>
    countUnmarked(text, outline, parent, labels.slice(depth)),
  );
  const most = Math.max(...printed);
  if (most > 0) {
    const printing = levels.filter((_, position) => printed[position] === most);
    const lines = printing.map(({ depth, unit }) =>
      guidance.enclosing(
        formatPath(labels.slice(depth, depth + most)),
        nameOf(unit),
        formatPath(labels.slice(depth + most)),
      ),
    );
    return {
      outcome: 'enclosing_provision',
      units: printing.map(({ unit }) => unit),
      guidance: [...new Set(lines)],
    };
  }

  const misplaced = levels.flatMap(({ candidate, depth, outline, parent, text }) => {
    const missing = labels.slice(depth);
    const found = findMisplaced(text, outline, parent, missing);
    if (!found) return [];
    const { count, enclosing, markedAs } = found;
    const above = enclosing === undefined ? 0 : (outline[enclosing]?.[0].split('/').length ?? 0);
    const unit = levelOf(candidate, outline, enclosing);
    const line = guidance.misplaced(
      formatPath(missing.slice(0, 1)),
      formatPath(markedAs),
      formatPath(labels.slice(above, depth + count)),
      nameOf(unit),
      formatPath(labels.slice(depth + count)),
    );
    return [{ line, unit }];
  });
  if (misplaced.length > 0) {
    return {
      outcome: 'enclosing_provision',
      units: misplaced.map(({ unit }) => unit),
      guidance: [...new Set(misplaced.map(({ line }) => line))],
    };
  }

  const depth = Math.max(...levels.map((level) => level.depth));
  const deepest = levels.filter((level) => level.depth === depth);
  const live = deepest.filter(({ isPlaceholder }) => !isPlaceholder);
  const closest = live.length > 0 ? live : deepest;
  const isRepeated = new Set(closest.map(({ unit: { unit } }) => unit)).size > 1;
  const lines = closest.map(({ isPlaceholder, outline, parent, unit: { subdivision, unit } }) => {
    const name = isRepeated ? unit.key : (unit.citation ?? unit.key);
    if (isPlaceholder) {
      const targets = lookup.pointsTo(unit.id).map((target) => target.citation);
      return guidance.placeholder(name, unit.status, [...new Set(targets)]);
    }
    const level = subdivision?.label ?? name;
    const siblings = childIndices(outline, parent).map(
      (index) => `(${outline[index]?.[0].split('/').at(-1)})`,
    );
    return siblings.length > 0
      ? guidance.noSuchLabel(name, formatPath(labels), level, siblings)
      : guidance.noLabels(level, `(${labels[depth]})`);
  });
  return {
    outcome: 'subdivision_not_found',
    units: closest.map(({ unit }) => unit),
    guidance: [...new Set(lines)],
  };
}

/** A level of a unit, or the unit itself when no level is given. */
function levelOf(
  candidate: ResolvedUnit,
  outline: readonly OutlineEntry[],
  index: number | undefined,
): ResolvedUnit {
  return index === undefined ? candidate : subdivisionOf(candidate, outline, index);
}

function subdivisionOf(
  { matchedBy, unit }: ResolvedUnit,
  outline: readonly OutlineEntry[],
  index: number,
): ResolvedUnit {
  const [path, heading] = outline[index] as OutlineEntry;
  const key = subdivisionKeys(unit.key, outline)[index] as string;
  return {
    matchedBy,
    unit,
    subdivision: { index, key, label: formatPath(path), path, ...(heading && { heading }) },
  };
}

function ambiguousPath(
  found: readonly ResolvedUnit[],
  labels: readonly string[],
  citation: string,
): string {
  const units = new Set(found.map(({ unit }) => unit));
  const label = formatPath(labels);
  if (units.size === 1) return guidance.ambiguousSubdivision(citation, label, found.length);
  return guidance.ambiguousSection(
    citation + label,
    found.map(({ subdivision, unit }) => ({
      heading: subdivision?.heading ?? unit.heading,
      key: subdivision?.key ?? unit.key,
    })),
  );
}

/** Answer for units with the path a citation gave, which is often empty. */
export function select(
  lookup: CitationLookup,
  units: readonly ResolvedUnit[],
  path: readonly string[],
  citation: string,
): Resolution {
  if (path.length === 0) return answerUnits(lookup, units, citation);
  return answerPath(lookup, units, path, citation, (outline) => matchPath(outline, path));
}

/** `(c)(3)`, or the citation of a whole unit. */
export function nameOf({ subdivision, unit }: ResolvedUnit): string {
  return subdivision?.label ?? unit.citation ?? unit.key;
}
