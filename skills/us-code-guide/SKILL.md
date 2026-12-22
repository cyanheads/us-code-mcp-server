---
name: us-code-guide
description: Trace United States Code law with the uscode_* tools. Use when going from an act's name or section to where it is codified, bringing an old or transferred citation up to date, finding what a law changed or repealed, looking for earlier wording or an effective date, quoting a provision, or concluding that nothing else cites a section.
license: Apache-2.0
metadata:
  author: cyanheads
  version: "1.0"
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
| Section of a law | `Pub. L. 93-112, § 504` | The act's own numbering, as in "section 504 of the Rehabilitation Act" |
| Note number | `3` | `notes` on `uscode_get_section`, `note.number` on search and reference rows. It belongs to that one section |

## Gates

### Before quoting or citing

- **An act's section number is not a Code section number.** Section 10(b) of the Securities Exchange Act is 15 U.S.C. § 78j(b), and section 504 of the Rehabilitation Act is 29 U.S.C. § 794. Convert it with the act-to-Code workflow; never put the act's number after a title number.
- **On `ambiguous`, compare the units before choosing.** Congress enacted 28 U.S.C. § 1932 twice and 8 U.S.C. § 1182(t) twice. Pick by heading and text, then use the key, and say in the citation which one is meant.
- **Civil Rules and Supplemental Rules share numbers.** `Fed. R. Civ. P. 5` is the general rule on serving papers. The Social Security rule 5 has to be asked for as `Social Security Supplemental Rule 5`, an admiralty rule by its letter.
- **Quote only `text`.** Footnotes, notes, and words in square brackets are OLRC's. A subdivision's `context` carries lead-in and closing words that can reverse or limit it ("whichever is greater", "except that"), so read it before stating what a paragraph provides.
- **`positiveLaw: false` on a numbered title** makes the text prima facie evidence of the law. When exact wording is in dispute, cite the Statutes at Large pages in `sourceCreditLaws` too.
- **An effective date is usually in a note, not in the text.** Read the `effectiveDate` and `effectiveDateOfAmendment` notes before saying that a provision applied on a given date.
- **A provision can live only in a note.** The Torture Victim Protection Act of 1991 is a note under 28 U.S.C. § 1350. It is cited as `28 U.S.C. § 1350 note` and found with `in: "notes"`.

### Before concluding something is absent

- **"Nothing cites this section"** holds for section citations inside the Code only. The list has OLRC's links and the citations read from wording. It misses `section 5 of such Act`, a citation inside a footnote, and a section in the middle of a cited range. Follow `nextOffset` to the end, and check the notice for citations of the section as a whole when the target was a subdivision.
- **"This law changed nothing"** needs a look at the notice first: a law left out of the release point, or later than it, has not been applied yet. A law that only made freestanding provisions shows up in notes, not in source credits.
- **A name with no hit** may be a nickname. OLRC does not print `HIPAA` or `Obamacare` as names. Search the act's formal title (`Patient Protection and Affordable Care Act`), or search the acronym in `text`.
- **A name hit without `law`** (the Administrative Procedure Act) has no law OLRC credits in that note. Take it from a `historicalAndRevision` note of a section beneath, not from the source credit: when a title is re-enacted as a whole, the credit names the re-enacting law (Pub. L. 89–554 for 5 U.S.C. § 551).
- **A name with a year or `Amendments` that you did not ask for is an amending law.** `Clean Water Act` returns the Clean Water Act of 1977, Pub. L. 95–217, and that law with § 404 returns nothing. Search the short name in `text` instead: the Code prints where the act is, `Clean Water Act [33 U.S.C. 1251 et seq.]`. The notes of 33 U.S.C. § 1251 name it, the Federal Water Pollution Control Act, June 30, 1948, ch. 758, and § 404 of that law is 33 U.S.C. § 1344.
- **The `law` on a name can be the law that named the act, not the act.** The Sherman Act returns Pub. L. 94–435 of 1976. When its date is far from the act's, take the law from the first entry of the section's source credit.

## Workflows

**From a section of an act to the Code.** Search the act's name with `in: "names"` and take `law`. Call `uscode_find_references` with that law and the section, `June 6, 1934, ch. 404, § 10`, and `in: "source_credit"`: it returns 15 U.S.C. § 78j. The subdivision usually keeps its letter, so § 10(b) is § 78j(b); confirm it in the text. With more than one row, read `cites` before choosing. Either the subsections were codified apart (Pub. L. 111–148, § 1501(a) is 42 U.S.C. § 18091 and § 1501(b) is 26 U.S.C. § 5000A), or the law has divisions that each use the number (Pub. L. 116–260, § 101 returns sections from seven of them). An amending law numbers its own sections, not those of the act it amends.

**Everything a law did.** Call `uscode_find_references` with the law and no section, and read rows by `foundIn`:

| `foundIn` | The law |
|:--|:--|
| `source_credit` | enacted, amended, or renumbered the section |
| `heading` | repealed or moved it, and the number is still empty |
| `note` | is described there, has a freestanding provision set out there, or repealed an earlier section with that number (`priorProvisions`) |
| `text` | is only mentioned |

An answer without `heading` rows can still be a repeal: Pub. L. 117–228 repealed the old 28 U.S.C. § 1738C and enacted a new one, so the repeal is only in that section's `priorProvisions` note. Then read the `amendments` notes of the `source_credit` sections, which say subsection by subsection what changed.

**Bring an old citation up to date.** `uscode_get_section` on `50 U.S.C. § 403-1(i)(1)` returns a transferred placeholder whose `pointsTo` is 50 U.S.C. § 3024. Read § 3024 with its `amendments` notes before giving a pinpoint: subsections were redesignated after the move, and the old (i)(1) is (h)(1) today. A repealed section can point on as well: 16 U.S.C. § 470f points to 54 U.S.C. § 306108. A number can also have been given to a different section: 10 U.S.C. § 332 today is about friendly foreign countries, and its `priorProvisions` note says that the earlier § 332, on the use of the militia, is § 252 now. Read that note whenever the citation is older than the first law in the source credit, or the text does not fit what the citing document says. For a number with no placeholder, make the search that `guidance` hands over; it finds the revision note that lists the old number.

**What a provision said before.** Read its `amendments` notes. When a note ends in "Prior to amendment, … read as follows", that is the former text. `priorProvisions` covers a different section that had the number earlier. When neither quotes the words, this source does not have them: name the law and its Statutes at Large page from `sourceCreditLaws`, where the change is printed.

**Who else relies on a definition or an exemption.** Call `uscode_find_references` on the subdivision with `in: "text"`. Repeat without the subdivision when the notice counts citations of the whole section. `subdivision` on each row, joined to the row's citation, is the pinpoint of the citing words. To report only what OLRC itself tagged, keep the rows whose `basis` is `link`: in title 26 that drops nearly all of the title's citations to itself.
