/**
 * @fileoverview Reads citations of the Revised Statutes out of the wording: `R.S. § 1979`,
 * `section 1979 of the Revised Statutes`. OLRC links none of them.
 * @module services/us-code/uslm/revised-statutes
 */

import { LEVEL, PART, provisionSections } from './law-links.js';

/** A place that names a section or a title of the Revised Statutes. */
export interface RevisedStatutesCitation {
  /** Offset of its first word. */
  readonly at: number;
  /**
   * As printed: `§ 1979`, `section 1979`, `title LXII`. A number without a mark comes with the name
   * beside it, `R.S. 1979`.
   */
  readonly provision: string;
  /** Its sections, as `provisionSections` writes them. Absent for a title. */
  readonly sections?: string;
}

/** Stretch of a text. */
interface Stretch {
  readonly end: number;
  readonly start: number;
}

/* ------------------------------------ Name ------------------------------------ */

/** `Revised Statues` is printed as well. */
const NAME =
  /(?<![A-Za-z.\u{2013}-])(?:R\. ?S\.|(?:United States )?(?:Rev\. ?Stat\.|Revised Statut?es?))(?: of (?:the United States|18\d\d))?(?! of |[A-Za-z])/gu;
const STATE =
  'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New (?:Hampshire|Jersey|Mexico|York)|(?:North|South) (?:Carolina|Dakota)|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|Tennessee|Texas|Utah|Vermont|Virginia|Washington|Wisconsin|Wyoming|Puerto Rico|Guam';
const STATE_ABBREVIATION = String.raw`Ala|Ariz|Ark|Cal|Calif|Colo|Conn|Del|D\. ?C|Fla|Ga|Haw|Ida|Ill|Ind|Kans?|Ky|La|Mass|Md|Me|Mich|Minn|Miss|Mo|Mont|N\. ?(?:C|D|H|J|M|Y|Dak|Mex)|Nebr?|Nev|Okla?|Oreg?|Or|Pa|P\. ?R|R\. ?I|S\. ?(?:C|D|Dak)|Tenn|Tex|Va|Vt|Wash|Wis|Wyo`;
/** `Haw. Rev. Stat.`, `Oregon R.S.`. In `Louisiana. R.S.` a sentence ends with the state. */
const NAMES_A_STATE = new RegExp(
  String.raw`(?<![A-Za-z])(?:${STATE}|(?:${STATE_ABBREVIATION})\.) $`,
  'u',
);
const LONGEST_STATE = 16;

/** Where a text names the Revised Statutes of the United States, and not those of a state. */
export function findRevisedStatutes(text: string): Stretch[] {
  return Array.from(text.matchAll(NAME), ({ 0: name, index: start }) => ({
    start,
    end: start + name.length,
  })).filter(
    ({ start }) => !NAMES_A_STATE.test(text.slice(Math.max(0, start - LONGEST_STATE), start)),
  );
}

/* ------------------------------------ Numbers in words ------------------------------------ */

const ONES =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const BELOW_HUNDRED = `(?:(?:${TENS.join('|')})(?:-(?:${ONES.slice(0, 9).join('|')}))?|${ONES.toReversed().join('|')})`;
/** `forty-one hundred and ninety-eight` */
const IN_WORDS = `${BELOW_HUNDRED}(?: hundred(?:(?: and)? ${BELOW_HUNDRED})?)?(?![a-z-])`;
const EACH_IN_WORDS = new RegExp(`(?<![a-z-])${IN_WORDS}`, 'gu');

function belowHundred(words: string): number {
  const [first = '', second = ''] = words.split('-');
  const tens = TENS.indexOf(first) + 2;
  return tens < 2 ? ONES.indexOf(first) + 1 : tens * 10 + ONES.indexOf(second) + 1;
}

function toDigits(words: string): string {
  const [first = '', second] = words.split(/ hundred(?: and)? ?/);
  if (second === undefined) return String(belowHundred(first));
  return String(belowHundred(first) * 100 + (second === '' ? 0 : belowHundred(second)));
}

/* ------------------------------------ Sections ------------------------------------ */

/**
 * Every section has one to four digits and at most two letters. `48.105`, `14:30`, and `18–1–101`
 * are sections of state codes. A number before `Stat.` or `U.S.C.` is a volume or a title.
 */
const NUMBER = String.raw`\d{1,4}[A-Za-z]{0,2}(?![\dA-Za-z:]|\.\d| Stat\b| U\.S\.C\.)`;
/** Most numbers read from one list, and most labels of one number. The longest list has 45. */
const MOST_NUMBERS = 200;
const MOST_LABELS = 20;
/** The mark of a footnote can stand behind the comma. */
const JOINT = String.raw`(?:,(?:\[\^\w+\])? (?:and |or )?| and | or | to | through |\u{2013})`;

/** What a number carries: labels, and words in parentheses when the list goes on after them. */
const WITH_LABELS = String.raw`(?:${PART}| \((?:part|pars?\.)\)){0,${MOST_LABELS}}(?: ?\((?![^()]*U\.S\.C)[^()]{1,80}\)(?=${JOINT}${NUMBER}))?`;
/** `§ 1979`, `, § 1979`, ` 1979`, ` Title LXI, §§ 4972 to 5132`, and the next cell of a table. */
const AFTER_NAME = new RegExp(
  String.raw`(?:(?:,? ?|,? ${LEVEL},? )(?:\u{a7}+|[Ss]ec(?:tions?|s?\.)) ?| \| Section |(?<bare> ))(?<list>${NUMBER}${WITH_LABELS}(?:${JOINT}(?:${NUMBER}|${PART})${WITH_LABELS}){0,${MOST_NUMBERS}})`,
  'uy',
);
/** `R.S. 1963, § 41.360`, `Rev. Stat. 1973, ch. 110`: the year of a compilation. */
const FOLLOWS_A_YEAR = /^,? (?:\u{a7}|ch?\.)/u;

const WITH_ASIDES = String.raw`(?: ?\([^()]{1,80}\)| ?\[[^[\]]{1,80}\])*(?:,? inclusive)?`;
const TITLE = String.raw`(?:[\dA-Z]+\b|${IN_WORDS})`;
/**
 * `section 1979 of the `, `section 5 of title LXII of the `, `section 3709, `, `titles 52 and 53 of
 * the `, and in a quotation `205 of the `.
 */
const BEFORE_NAME = new RegExp(
  String.raw`(?:(?:(?:\b[Ss]ections?|\u{a7}+) ?|(?<bare>\u{201c}))(?<list>(?:${NUMBER}|${IN_WORDS})${WITH_ASIDES}(?:${JOINT}(?:${NUMBER}|${IN_WORDS}|${PART})${WITH_ASIDES})*)(?:(?: and other sections)?(?: of ${LEVEL})*,? of (?:the )?|(?<comma>, ))|\b(?:${LEVEL} of )?[Tt]itles? ${TITLE}(?:${JOINT}${TITLE})*(?: \([^()]{1,40}\))? of (?:the )?)$`,
  'u',
);
const JOINT_TO_NAME = /(?: and other sections)?(?:,? of (?:the )?|, )$/;
/** Characters before the name in which its section is looked for. */
const LOOK_BACK = 240;

/** Sections of a printed list, without what stands in parentheses and brackets. */
function sectionsOf(list: string): string | undefined {
  const numbers = list
    .replace(EACH_IN_WORDS, toDigits)
    .replace(/\([^()]*\)/g, '()')
    .replace(/ ?\[[^[\]]*\]|,? inclusive/g, '');
  return provisionSections(`\u{a7}\u{a7} ${numbers}`);
}

/** A citation, and whether only a comma holds it to the name. */
type Reading = RevisedStatutesCitation & { readonly isLoose?: boolean };

function readAfter(text: string, { end, start }: Stretch): Reading | undefined {
  AFTER_NAME.lastIndex = end;
  const match = AFTER_NAME.exec(text);
  const { bare, list = '' } = match?.groups ?? {};
  if (!match) return;
  const rest = text.slice(AFTER_NAME.lastIndex, AFTER_NAME.lastIndex + 5);
  if (bare && FOLLOWS_A_YEAR.test(rest)) return;
  // `under the Revised Statutes, section 5 of this Act`, `the Revised Statutes 30 days after`
  const isSpelledOut = !text.startsWith('R', start) || text.startsWith('Rev', start);
  if (isSpelledOut && (bare ? /^ [a-z]/ : /^ of /).test(rest)) return;
  const words = match[0].replace(/^[,| ]+/, '');
  return {
    at: start,
    provision: bare ? text.slice(start, AFTER_NAME.lastIndex) : words,
    ...withSections(list),
  };
}

function readBefore(text: string, { end, start }: Stretch): Reading | undefined {
  const lead = text.slice(Math.max(0, start - LOOK_BACK), start);
  const match = BEFORE_NAME.exec(lead);
  if (!match) return;
  const { bare = '', comma, list } = match.groups ?? {};
  const at = start - match[0].length + bare.length;
  return {
    at,
    provision: bare ? text.slice(at, end) : match[0].replace(JOINT_TO_NAME, ''),
    ...(list !== undefined && withSections(list)),
    ...(comma && { isLoose: true }),
  };
}

function withSections(list: string): Pick<RevisedStatutesCitation, 'sections'> {
  const sections = sectionsOf(list);
  return sections === undefined ? {} : { sections };
}

/**
 * Places where a text cites the Revised Statutes, in order. A mention that names no section and no
 * title is not one.
 */
export function readRevisedStatutes(text: string): RevisedStatutesCitation[] {
  const citations: RevisedStatutesCitation[] = [];
  for (const name of findRevisedStatutes(text)) {
    // The short form follows other numbers: `Section 61, R.S. 2032`.
    const before = text.startsWith('R.', name.start) ? undefined : readBefore(text, name);
    const reading = before && !before.isLoose ? before : (readAfter(text, name) ?? before);
    // A dash that is left in a number makes it a section of another code.
    if (reading && !reading.sections?.includes('\u{2013}')) {
      const { at, provision, sections } = reading;
      citations.push({ at, provision, ...(sections && { sections }) });
    }
  }
  return citations;
}
