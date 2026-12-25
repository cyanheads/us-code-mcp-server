---
name: us-code-guide
description: Trace United States Code law with the uscode_* tools. Use when going from an act's name or section to where it is codified, bringing an old or transferred citation up to date, finding what a law changed or repealed, looking for earlier wording or an effective date, quoting a provision, or concluding that nothing else cites a section.
license: Apache-2.0
metadata:
  author: cyanheads
  version: "1.3"
---

## Scope

The general and permanent statutes of the United States as the Office of the Law Revision Counsel (OLRC) publishes them: 53 titles, the federal court rules, reorganization plans, and OLRC's notes. Keyless.

- One edition at a time, the release point each answer names. There is no text as of a past date.
- Not here: regulations, cases, bills, and laws or parts of laws that were never codified and have no note.

## Identifiers

| Value | Form | Comes from |
|:--|:--|:--|
| Citation | `42 U.S.C. § 1983(b)`, `Fed. R. Civ. P. 12(b)(6)` | A document, or any row |
| Key | `/us/usc/t28/s1932~2`, `/us/usc/t26/s501/c/3` | Every row and every outline entry. Copy it whole: `~2` tells two units with one number apart |
| Law | `Pub. L. 111–148`, `June 6, 1934, ch. 404` | `law` on a `names` hit, `sourceCreditLaws` on a section |
| Section of a law | `Clean Air Act § 111`, `Pub. L. 93-112, § 504`, `R.S. § 1979` | The act's own numbering, as in "section 504 of the Rehabilitation Act". `R.S.` is the Revised Statutes; many of their sections stand only in notes. A state code is refused |
| Note number | `3` | `notes` on `uscode_get_section`, `note.number` on search and reference rows. It belongs to that one section |
| Set of court rules | `Fed. R. Evid.` | Its name limits a search (`within`) or is browsed (`unit`) |

## Gates

### Before quoting or citing

- **An act's section number is usually not a Code section number.** Section 10(b) of the Securities Exchange Act is 15 U.S.C. § 78j(b), and section 504 of the Rehabilitation Act is 29 U.S.C. § 794. Convert it with the act-to-Code workflow; never put the act's number after a title number. The exception is an act codified directly into a positive-law title, such as the Copyright Act (17 U.S.C. § 107) or the Gun Control Act of 1968 (18 U.S.C. § 922), including an act that OLRC names without a law, such as the Administrative Procedure Act (5 U.S.C. § 706) or the Federal Tort Claims Act (28 U.S.C. § 2680): when the number matches a section in that positive-law title tied to the act, `uscode_find_references` refuses and gives the Code section, with the public-law target where there is one, so you can choose.
- **On `ambiguous`, compare the units before choosing.** Congress enacted 28 U.S.C. § 1932 twice and 8 U.S.C. § 1182(t) twice. Pick by heading and text, then use the key, and say in the citation which one is meant.
- **Civil Rules and Supplemental Rules share numbers.** `Fed. R. Civ. P. 5` is the general rule on serving papers. Ask for the Social Security rule 5 by a name that says so, such as `Social Security Supplemental Rule 5`, and for an admiralty rule by its letter.
- **`status: current` does not rule out a repeal, an amendment, or other dollar amounts.** When `guidance` names a note, read it before quoting. A note on adjusted amounts can give other figures than the text: 11 U.S.C. § 522(d)(1) prints $15,000, and its note 11 has $31,575 from April 1, 2025. `guidance` does not say that the text is out of date, so compare the note's date with the last law in the source credit.
- **For pinpoints and lists of citations, pass `detail: "text"`.** It returns the words, `context`, and `guidance` without the source credit and the list of notes. Use the default when you need `sourceCreditLaws` or the numbers of notes.
- **A citation with its heading or an advisory committee's note is checked.** A heading after a colon, a dash, or a period that is not the provision's refuses the citation and gives the real one: recheck the number. For `Fed. R. Evid. 702 advisory committee's note to 2000 amendment`, `guidance` gives the `notes` to pass.
- **Quote only `text`.** Footnotes, notes, and words in square brackets are OLRC's. A subdivision's `context` carries lead-in and closing words that can reverse or limit it ("whichever is greater", "except that"), so read it before stating what a paragraph provides.
- **`positiveLaw: false` on a numbered title** makes the text prima facie evidence of the law. When exact wording is in dispute, cite the Statutes at Large pages in `sourceCreditLaws` too.
- **An effective date is usually in a note, not in the text.** Read the `effectiveDate` and `effectiveDateOfAmendment` notes before saying that a provision applied on a given date.
- **A provision can live only in a note.** The Torture Victim Protection Act of 1991 is a note under 28 U.S.C. § 1350. It is cited as `28 U.S.C. § 1350 note`. `in: "text"` does not search notes; `in: "names"` or `in: "notes"` finds the act and gives the note's number.

### Before concluding something is absent

- **"Nothing cites this section"** holds for section citations inside the Code only. The list has OLRC's links and the citations read from wording, ranges included: read `cites` to see whether the section is named or stands inside a range. It misses `section 5 of such Act` and a citation inside a footnote. Follow `nextOffset` to the end, and check the notice for citations of the section as a whole when the target was a subdivision.
- **"This law changed nothing"** needs a look at the notice first: a law left out of the release point, or later than it, has not been applied yet. A law that only made freestanding provisions shows up in notes, not in source credits.
- **A name with no hit** may be a nickname. OLRC does not print `HIPAA` or `Obamacare` as names. Search the act's formal title (`Patient Protection and Affordable Care Act`), or search the acronym in `text`. An article in front is ignored, and a year that no name has is left out, which `notice` says: check that the law's year is the one meant. Send a name without quotation marks.
- **A name hit without `law`** (the Administrative Procedure Act) has no law OLRC credits in that note. With a Code section number (`Administrative Procedure Act § 706`), `uscode_find_references` gives the Code section. For the act's own numbers (`§ 10`), take the law from a `historicalAndRevision` note of a section beneath, not from the source credit: when a title is re-enacted as a whole, the credit names the re-enacting law (Pub. L. 89–554 for 5 U.S.C. § 551).
- **A name hit with a year or `Amendments` that you did not ask for can be a later amending law.** `Fair Labor Standards Act` returns the act itself, of 1938. `Resource Conservation and Recovery Act` returns the act of 1976, Pub. L. 94–580, which rewrote an older one, and `uscode_find_references` on `Resource Conservation and Recovery Act § 3001` returns nothing. `notice` then names the older law: `Pub. L. 89–272, § 3001` is 42 U.S.C. § 6921.

## Workflows

**From a section of an act to the Code.** Call `uscode_find_references` with the act's full name and section, `Securities Exchange Act of 1934, § 10(b)`, and `in: "source_credit"`: it returns 15 U.S.C. § 78j. The full name is answered at once, and a short form in parentheses behind it can stay (`Clean Air Act (CAA)`). A shortened name is refused with the laws whose names hold its words: check that the name in parentheses is the act you mean (`Wagner Act` gives the Wagner-Peyser Act). An acronym alone (`ERISA § 502`) leads nowhere in most cases. An ambiguous name is refused with targets to copy, and an act in a positive-law title whose section number also matches a Code section it enacted, amended, or belongs to (such as `Copyright Act § 107`) is refused with both the Code section and the public-law target. The subdivision usually keeps its letter, so § 10(b) is § 78j(b); confirm it in the text. With more than one row, read `cites` before choosing. Either the subsections were codified apart (Pub. L. 111–148, § 1501(a) is 42 U.S.C. § 18091 and § 1501(b) is 26 U.S.C. § 5000A), or the law has divisions that each use the number (Pub. L. 116–260, § 101 returns sections from seven of them). An amending law numbers its own sections, not those of the act it amends.

**Everything a law did.** Call `uscode_find_references` with the law and no section, and read rows by `foundIn`:

| `foundIn` | The law |
|:--|:--|
| `source_credit` | enacted, amended, or renumbered the section |
| `heading` | repealed it, and the number is still empty. A few headings also name a law that only renumbered the repealing provision, so read the heading. When the section was re-enacted elsewhere, `pointsTo` on `uscode_get_section` gives the place |
| `note` | is described there, has a freestanding provision set out there, or repealed an earlier section with that number (`priorProvisions`) |
| `text` | is only mentioned |

An answer without `heading` rows can still be a repeal: Pub. L. 117–228 repealed the old 28 U.S.C. § 1738C and enacted a new one, so the repeal is only in that section's `priorProvisions` note. Then read the `amendments` notes of the `source_credit` sections, which say subsection by subsection what changed.

**Bring an old citation up to date.** `uscode_get_section` on `50 U.S.C. § 403-1(i)(1)` returns a transferred placeholder whose `pointsTo` is 50 U.S.C. § 3024. Read § 3024 with its `amendments` notes before giving a pinpoint: subsections were redesignated after the move, and the old (i)(1) is (h)(1) today. A repealed section can point on as well: 16 U.S.C. § 470f points to 54 U.S.C. § 306108. A number can also have been given to a different section: 10 U.S.C. § 332 today is about friendly foreign countries, and `guidance` says that the earlier § 332, on the use of the militia, is § 252 now. `guidance` does not know of every earlier section, so read the `priorProvisions` note too whenever the citation is older than the first law in the source credit, or the text does not fit what the citing document says. For a number with no section, `guidance` names the one that has its text now, or hands over a search that finds the revision note listing the old number.

**What a provision said before.** Read its `amendments` notes. Where one says `read as follows`, the quotation after it is the former text. A `priorProvisions` note is about what came before the section: another section that had the number, or the place where similar provisions stood. When neither quotes the words, this source does not have them: name the law and its Statutes at Large page from `sourceCreditLaws`, where the change is printed.

**Who else relies on a definition or an exemption.** Call `uscode_find_references` on the subdivision with `in: "text"`. Repeat without the subdivision when the notice counts citations of the whole section. `subdivision` on each row, joined to the row's citation, is the pinpoint of the citing words. To report only what OLRC itself tagged, keep the rows whose `basis` is `link`: in title 26 that drops nearly all of the title's citations to itself.
