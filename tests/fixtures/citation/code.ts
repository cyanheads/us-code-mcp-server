/**
 * @fileoverview Provisions of the United States Code, cut from OLRC's XML of release point
 * 119-162not155 for the citation tests. Headings and words are as published. Whatever a test does
 * not need is left out: a part given as a bare label has words here that are not repeated, and a
 * provision without a `body` has text that no test reads, unless its status says it is a placeholder.
 * @module tests/fixtures/citation/code
 */

import type { FixtureUnit } from '../../helpers/citation-lookup.js';

/** Sections of which a test only needs the number and the heading. */
function sections(title: string, rows: readonly (readonly [string, string])[]): FixtureUnit[] {
  return rows.map(([num, heading]) => ({
    kind: 'section',
    identifier: `/us/usc/t${title}/s${num}`,
    num,
    heading,
  }));
}

const TITLE_1: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t1',
  num: '1',
  heading: 'GENERAL PROVISIONS',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t1/ch1',
      num: '1',
      heading: 'RULES OF CONSTRUCTION',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t1/s1',
          num: '1',
          heading: 'Words denoting number, gender, and so forth',
          body: {
            text: 'In determining the meaning of any Act of Congress, unless the context indicates otherwise—\nwords importing the singular include and apply to several persons, parties, or things;\nwords importing the plural include the singular;\nwords importing the masculine gender include the feminine as well;\nwords used in the present tense include the future as well as the present;\nthe words “insane” and “insane person” shall include every idiot, insane person, and person non compos mentis;\nthe words “person” and “whoever” include corporations, companies, associations, firms, partnerships, societies, and joint stock companies, as well as individuals;\n“officer” includes any person authorized by law to perform the duties of the office;\n“signature” or “subscription” includes a mark when the person making the same intended it as such;\n“oath” includes affirmation, and “sworn” includes affirmed;\n“writing” includes printing and typewriting and reproductions of visual symbols by photographing, multigraphing, mimeographing, manifolding, or otherwise.',
          },
        },
        { kind: 'section', identifier: '/us/usc/t1/s7', num: '7', heading: 'Marriage' },
      ],
    },
  ],
};

const TITLE_2: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t2',
  num: '2',
  heading: 'THE CONGRESS',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t2/ch1',
      num: '1',
      heading: 'ELECTION OF SENATORS AND REPRESENTATIVES',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t2/s2a',
          num: '2a',
          heading:
            'Reapportionment of Representatives; time and manner; existing decennial census figures as basis; statement by President; duty of clerk',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t2/s3 /us/usc/t2/s4',
          num: '3, 4',
          heading: 'Omitted',
          status: 'omitted',
          pointsTo: ['2 U.S.C. § 2a'],
        },
      ],
    },
  ],
};

const TITLE_5: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t5',
  num: '5',
  heading: 'GOVERNMENT ORGANIZATION AND EMPLOYEES',
  units: [
    {
      kind: 'part',
      identifier: '/us/usc/t5/ptI',
      num: 'I',
      heading: 'THE AGENCIES GENERALLY',
      units: [
        {
          kind: 'chapter',
          identifier: '/us/usc/t5/ptI/ch5',
          num: '5',
          heading: 'ADMINISTRATIVE PROCEDURE',
          units: [
            {
              kind: 'subchapter',
              identifier: '/us/usc/t5/ptI/ch5/schII',
              num: 'II',
              heading: 'ADMINISTRATIVE PROCEDURE',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t5/s552',
                  num: '552',
                  heading:
                    'Public information; agency rules, opinions, orders, records, and proceedings',
                  body: {
                    parts: [
                      {
                        label: 'a',
                        parts: [
                          {
                            label: '4',
                            parts: [
                              {
                                label: 'B',
                                text: 'On complaint, the district court of the United States in the district in which the complainant resides, or has his principal place of business, or in which the agency records are situated, or in the District of Columbia, has jurisdiction to enjoin the agency from withholding agency records and to order the production of any agency records improperly withheld from the complainant. In such a case the court shall determine the matter de novo, and may examine the contents of such agency records in camera to determine whether such records or any part thereof shall be withheld under any of the exemptions set forth in subsection (b) of this section, and the burden is on the agency to sustain its action. In addition to any other matters to which a court accords substantial weight, a court shall accord substantial weight to an affidavit of an agency concerning the agency’s determination as to technical feasibility under paragraph (2)(C) and subsection (b) and reproducibility under paragraph (3)(B).',
                              },
                            ],
                          },
                          {
                            label: '6',
                            parts: [
                              {
                                label: 'A',
                                parts: [
                                  {
                                    label: 'i',
                                    text: 'determine within 20 days (excepting Saturdays, Sundays, and legal public holidays) after the receipt of any such request whether to comply with such request and shall immediately notify the person making such request of—',
                                  },
                                  {
                                    label: 'ii',
                                    text: 'make a determination with respect to any appeal within twenty days (excepting Saturdays, Sundays, and legal public holidays) after the receipt of such appeal. If on appeal the denial of the request for records is in whole or in part upheld, the agency shall notify the person making such request of the provisions for judicial review of that determination under paragraph (4) of this subsection.',
                                  },
                                  {
                                    label: 'I',
                                    text: 'that the agency may make one request to the requester for information and toll the 20-day period while it is awaiting such information that it has reasonably requested from the requester under this section; or',
                                  },
                                  {
                                    label: 'II',
                                    text: 'if necessary to clarify with the requester issues regarding fee assessment. In either case, the agency’s receipt of the requester’s response to the agency’s request for information or clarification ends the tolling period.',
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        label: 'b',
                        text: 'This section does not apply to matters that are—',
                        parts: [
                          '1',
                          '2',
                          '3',
                          '4',
                          '5',
                          {
                            label: '6',
                            text: 'personnel and medical files and similar files the disclosure of which would constitute a clearly unwarranted invasion of personal privacy;',
                          },
                          {
                            label: '7',
                            text: 'records or information compiled for law enforcement purposes, but only to the extent that the production of such law enforcement records or information (A) could reasonably be expected to interfere with enforcement proceedings, (B) would deprive a person of a right to a fair trial or an impartial adjudication, (C) could reasonably be expected to constitute an unwarranted invasion of personal privacy, (D) could reasonably be expected to disclose the identity of a confidential source, including a State, local, or foreign agency or authority or any private institution which furnished information on a confidential basis, and, in the case of a record or information compiled by criminal law enforcement authority in the course of a criminal investigation or by an agency conducting a lawful national security intelligence investigation, information furnished by a confidential source, (E) would disclose techniques and procedures for law enforcement investigations or prosecutions, or would disclose guidelines for law enforcement investigations or prosecutions if such disclosure could reasonably be expected to risk circumvention of the law, or (F) could reasonably be expected to endanger the life or physical safety of any individual;',
                          },
                          '8',
                          '9',
                        ],
                        closing:
                          'Any reasonably segregable portion of a record shall be provided to any person requesting such record after deletion of the portions which are exempt under this subsection. The amount of information deleted, and the exemption under which the deletion is made, shall be indicated on the released portion of the record, unless including that indication would harm an interest protected by the exemption in this subsection under which the deletion is made. If technically feasible, the amount of the information deleted, and the exemption under which the deletion is made, shall be indicated at the place in the record where such deletion is made.',
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const APPENDIX_5: FixtureUnit = {
  kind: 'appendix',
  identifier: '/us/usc/t5a',
  num: '5a',
  heading: 'Title 5—APPENDIX',
  units: [
    {
      kind: 'compiledAct',
      key: '/us/usc/t5a/~1',
      heading: 'FEDERAL ADVISORY COMMITTEE ACT',
      units: [
        {
          kind: 'section',
          key: '/us/usc/t5a/~1/~1',
          num: '1',
          heading: 'Transferred',
          status: 'transferred',
        },
      ],
    },
    {
      kind: 'compiledAct',
      key: '/us/usc/t5a/~2',
      heading: 'INSPECTOR GENERAL ACT OF 1978',
      units: [
        {
          kind: 'section',
          key: '/us/usc/t5a/~2/~1',
          num: '1',
          heading: 'Transferred',
          status: 'transferred',
        },
      ],
    },
    {
      kind: 'reorganizationPlans',
      identifier: '/us/usc/t5a/reorgPlans',
      heading: 'REORGANIZATION PLANS',
      units: [
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1939/I',
          heading: 'REORGANIZATION PLAN NO. I OF 1939',
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1940/III',
          heading: 'REORGANIZATION PLAN NO. III OF 1940',
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1970/1',
          heading: 'REORGANIZATION PLAN NO. 1 OF 1970',
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1970/2',
          heading: 'REORGANIZATION PLAN NO. 2 OF 1970',
        },
        {
          kind: 'reorganizationPlan',
          identifier: '/us/usc/t5a/reorgPlan/1970/3',
          heading: 'REORGANIZATION PLAN NO. 3 OF 1970',
        },
      ],
    },
  ],
};

const TITLE_6: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t6',
  num: '6',
  heading: 'DOMESTIC SECURITY',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t6/ch1',
      num: '1',
      heading: 'HOMELAND SECURITY ORGANIZATION',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t6/ch1/schX',
          num: 'X',
          heading: 'CONSTRUCTION',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t6/s512',
              num: '512',
              heading: 'Construction',
              body: {
                text: 'Nothing in this chapter, or the amendments made by this chapter, affects the authority of the National Institute of Standards and Technology or the Department of Commerce relating to the development and promulgation of standards or guidelines under paragraphs (1) and (2) of section 278g–3(a) of title 15.',
              },
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_8: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t8',
  num: '8',
  heading: 'ALIENS AND NATIONALITY',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t8/ch12',
      num: '12',
      heading: 'IMMIGRATION AND NATIONALITY',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t8/ch12/schI',
          num: 'I',
          heading: 'GENERAL PROVISIONS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t8/s1101',
              num: '1101',
              heading: 'Definitions',
              body: {
                parts: [
                  {
                    label: 'a',
                    text: 'As used in this chapter—',
                    parts: [
                      {
                        label: '15',
                        text: 'The term “immigrant” means every alien except an alien who is within one of the following classes of nonimmigrant aliens—',
                        parts: [
                          {
                            label: 'H',
                            text: 'an alien (i) [(a) Repealed. Pub. L. 106–95, § 2(c), Nov. 12, 1999, 113 Stat. 1316] (b) subject to section 1182(j)(2) of this title, who is coming temporarily to the United States to perform services (other than services described in subclause (a) during the period in which such subclause applies and other than services described in subclause (ii)(a) or in subparagraph (O) or (P)) in a specialty occupation described in section 1184(i)(1) of this title or as a fashion model, who meets the requirements for the occupation specified in section 1184(i)(2) of this title or, in the case of a fashion model, is of distinguished merit and ability, and with respect to whom the Secretary of Labor determines and certifies to the Attorney General that the intending employer has filed with the Secretary an application under section 1182(n)(1) of this title, or (b1) who is entitled to enter the United States under and in pursuance of the provisions of an agreement listed in section 1184(g)(8)(A) of this title, who is engaged in a specialty occupation described in section 1184(i)(3) of this title, and with respect to whom the Secretary of Labor determines and certifies to the Secretary of Homeland Security and the Secretary of State that the intending employer has filed with the Secretary of Labor an attestation under section 1182(t)(1) of this title, or (c) who is coming temporarily to the United States to perform services as a registered nurse, who meets the qualifications described in section 1182(m)(1) of this title, and with respect to whom the Secretary of Labor determines and certifies to the Attorney General that an unexpired attestation is on file and in effect under section 1182(m)(2) of this title for the facility (as defined in section 1182(m)(6) of this title) for which the alien will perform the services; or (ii)(a) having a residence in a foreign country which he has no intention of abandoning who is coming temporarily to the United States to perform agricultural labor or services, as defined by the Secretary of Labor in regulations and including agricultural labor defined in section 3121(g) of title 26, agriculture as defined in section 203(f) of title 29, and the pressing of apples for cider on a farm, of a temporary or seasonal nature, or (b) having a residence in a foreign country which he has no intention of abandoning who is coming temporarily to the United States to perform other temporary service or labor if unemployed persons capable of performing such service or labor cannot be found in this country, but this clause shall not apply to graduates of medical schools coming to the United States to perform services as members of the medical profession; or (iii) having a residence in a foreign country which he has no intention of abandoning who is coming temporarily to the United States as a trainee, other than to receive graduate medical education or training, in a training program that is not designed primarily to provide productive employment; and the alien spouse and minor children of any such alien specified in this paragraph if accompanying him or following to join him;',
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t8/ch12/schII',
          num: 'II',
          heading: 'IMMIGRATION',
          units: [
            {
              kind: 'part',
              identifier: '/us/usc/t8/ch12/schII/ptII',
              num: 'II',
              heading: 'Admission Qualifications for Aliens; Travel Control of Citizens and Aliens',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t8/s1182',
                  num: '1182',
                  heading: 'Inadmissible aliens',
                  body: {
                    parts: [
                      {
                        label: 't',
                        heading: 'Nonimmigrant professionals; labor attestations',
                        parts: [
                          {
                            label: '1',
                            text: 'No alien may be admitted or provided status as a nonimmigrant under section 1101(a)(15)(H)(i)(b1) of this title or section 1101(a)(15)(E)(iii) of this title in an occupational classification unless the employer has filed with the Secretary of Labor an attestation stating the following:',
                            parts: ['A', 'B', 'C', 'D'],
                          },
                          '2',
                          '3',
                          '4',
                        ],
                      },
                      {
                        label: 't',
                        heading: 'Foreign residence requirement',
                        parts: [
                          {
                            label: '1',
                            text: 'Except as provided in paragraph (2), no person admitted under section 1101(a)(15)(Q)(ii)(I) of this title, or acquiring such status after admission, shall be eligible to apply for nonimmigrant status, an immigrant visa, or permanent residence under this chapter until it is established that such person has resided and been physically present in the person’s country of nationality or last residence for an aggregate of at least 2 years following departure from the United States.',
                          },
                          '2',
                        ],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_10: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t10',
  num: '10',
  heading: 'ARMED FORCES',
  units: [
    {
      kind: 'subtitle',
      identifier: '/us/usc/t10/stA',
      num: 'A',
      heading: 'General Military Law',
      units: [
        {
          kind: 'part',
          identifier: '/us/usc/t10/stA/ptI',
          num: 'I',
          heading: 'ORGANIZATION AND GENERAL MILITARY POWERS',
          units: [
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptI/ch3',
              num: '3',
              heading: 'GENERAL POWERS AND FUNCTIONS',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t10/s130g',
                  key: '/us/usc/t10/s130g~1',
                  num: '130g',
                  heading: 'Oversight of sensitive activities of the Department of Defense.',
                  body: {
                    parts: [
                      { label: 'a', heading: 'Requirement.—' },
                      { label: 'b', heading: 'Notification.—' },
                      { label: 'c', heading: 'Procedures.—' },
                      { label: 'd', heading: 'Sensitive Activities Defined.—' },
                    ],
                  },
                },
                {
                  kind: 'section',
                  identifier: '/us/usc/t10/s130g',
                  key: '/us/usc/t10/s130g~2',
                  num: '130g',
                  heading:
                    'Notification requirements for waivers issued under Department of Defense guidance related to autonomy in weapon systems',
                  body: {
                    parts: [
                      { label: 'a', heading: 'In General.—' },
                      { label: 'b', heading: 'Elements.—', parts: ['1', '2', '3'] },
                      { label: 'c', heading: 'Form.—' },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          kind: 'part',
          identifier: '/us/usc/t10/stA/ptII',
          num: 'II',
          heading: 'PERSONNEL',
          units: [
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptII/ch47',
              num: '47',
              heading: 'UNIFORM CODE OF MILITARY JUSTICE',
              units: [
                {
                  kind: 'subchapter',
                  identifier: '/us/usc/t10/stA/ptII/ch47/schX',
                  num: 'X',
                  heading: 'PUNITIVE ARTICLES',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t10/s929a',
                      num: '929a',
                      heading: 'Art. 129a. Omitted',
                      status: 'unknown',
                    },
                  ],
                },
              ],
            },
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptII/ch73',
              num: '73',
              heading: 'ANNUITIES BASED ON RETIRED OR RETAINER PAY',
              units: [
                {
                  kind: 'subchapter',
                  identifier: '/us/usc/t10/stA/ptII/ch73/schII',
                  num: 'II',
                  heading: 'SURVIVOR BENEFIT PLAN',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t10/s1448',
                      num: '1448',
                      heading: 'Application of Plan',
                      body: {
                        parts: [
                          {
                            label: 'a',
                            heading: 'General Rules for Participation in the Plan.—',
                            parts: [
                              {
                                label: '2',
                                heading: 'Participants in the plan.—',
                                text: 'The Plan applies to the following persons, who shall be participants in the Plan:',
                                parts: [
                                  { label: 'A', heading: 'Standard annuity participants.—' },
                                  {
                                    label: 'B',
                                    heading: 'Reserve-component annuity participants.—',
                                    text: 'A person who (i) is eligible to participate in the Plan under paragraph (1)(B), and (ii) is married or has a dependent child when he is notified under section 12731(d) of this title that he has completed the years of service required for eligibility for reserve-component retired pay, unless the person elects (with his spouse’s concurrence, if required under paragraph (3)) not to participate in the Plan before the end of the 90-day period beginning on the date on which he receives that notification.',
                                  },
                                ],
                                closing:
                                  'A person who elects under subparagraph (B) not to participate in the Plan remains eligible, upon reaching 60 years of age and otherwise becoming entitled to retired pay, to participate in the Plan in accordance with eligibility under paragraph (1)(A).',
                              },
                            ],
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          kind: 'part',
          identifier: '/us/usc/t10/stA/ptIV',
          num: 'IV',
          heading: 'SERVICE, SUPPLY, AND PROPERTY',
          units: [
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptIV/ch165',
              num: '165',
              heading: 'ACCOUNTABILITY AND RESPONSIBILITY',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t10/s2786',
                  num: '2786',
                  heading:
                    'Department of Defense payments by electronic transfers of funds: exercise of authority for waivers',
                  body: {
                    text: 'With respect to any Federal payment of funds covered by section 3332(f) of title 31 (relating to electronic funds transfers) for which payment is made or authorized by the Department of Defense, the waiver authority provided in paragraph (2)(A)(i) of that section shall be exercised by the Secretary of Defense. The Secretary of Defense shall carry out the authority provided under the preceding sentence in consultation with the Secretary of the Treasury.',
                  },
                },
              ],
            },
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptIV/ch169',
              num: '169',
              heading: 'MILITARY CONSTRUCTION AND MILITARY FAMILY HOUSING',
              units: [
                {
                  kind: 'subchapter',
                  identifier: '/us/usc/t10/stA/ptIV/ch169/schV',
                  num: 'V',
                  heading:
                    'OVERSIGHT OF LANDLORDS AND PROTECTIONS AND RESPONSIBILITIES FOR TENANTS OF PRIVATIZED MILITARY HOUSING',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t10/s2890',
                      num: '2890',
                      heading: 'Rights and responsibilities of tenants of housing units',
                    },
                    {
                      kind: 'section',
                      identifier: '/us/usc/t10/s2890a',
                      num: '2890a',
                      heading: 'Renumbered § 2851a',
                      status: 'renumbered',
                    },
                    {
                      kind: 'section',
                      identifier: '/us/usc/t10/s2891',
                      num: '2891',
                      heading: 'Requirements relating to contracts for provision of housing units',
                      body: {
                        parts: [
                          { label: 'a', heading: 'In General.—' },
                          { label: 'b', heading: 'Exclusion of Certain Employees.—' },
                          { label: 'c', heading: 'Dispute Resolution Process.—' },
                          { label: 'd', heading: 'Responsibility for Certain Medical Costs.—' },
                          { label: 'e', heading: 'Responsibility for Relocation Costs.—' },
                          { label: 'f', heading: 'Maintenance Work Order System.—' },
                          { label: 'g', heading: 'Applicability of Disability Laws.—' },
                          { label: 'h', heading: 'Implementation.—' },
                        ],
                      },
                    },
                    ...sections('10', [
                      ['2891a', 'Requirements relating to management of housing units'],
                      [
                        '2891b',
                        'Considerations of eligible entity housing history in contracts for privatized military housing',
                      ],
                      ['2891c', 'Transparency regarding finances and performance metrics'],
                      ['2892', 'Maintenance work order system for housing units'],
                      ['2892a', 'Access by tenants to historical maintenance information'],
                      [
                        '2892b',
                        'Prohibition on requirement to disclose personally identifiable information in requests for certain maintenance',
                      ],
                      [
                        '2893',
                        'Treatment of incentive fees for landlords of housing units for failure to remedy health or environmental hazards',
                      ],
                    ]),
                  ],
                },
              ],
            },
            {
              kind: 'chapter',
              identifier: '/us/usc/t10/stA/ptIV/ch171',
              num: '171',
              heading: 'REPEALED',
              status: 'repealed',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t10/s2891 /us/usc/t10/s2892',
                  num: '2891, 2892',
                  heading:
                    'Repealed. Pub. L. 104–106, div. A, title X, § 1061(b)(1), Feb. 10, 1996, 110 Stat. 442',
                  status: 'repealed',
                },
              ],
            },
          ],
        },
        {
          kind: 'part',
          identifier: '/us/usc/t10/stA/ptV',
          num: 'V',
          heading: 'ACQUISITION',
          units: [
            {
              kind: 'subpart',
              identifier: '/us/usc/t10/stA/ptV/sptA',
              num: 'A',
              heading: 'General',
              units: [
                {
                  kind: 'chapter',
                  identifier: '/us/usc/t10/stA/ptV/sptA/ch201',
                  num: '201',
                  heading: 'DEFINITIONS',
                  units: [
                    {
                      kind: 'subchapter',
                      identifier: '/us/usc/t10/stA/ptV/sptA/ch201/schI',
                      num: 'I',
                      heading: 'DEFINITIONS RELATING TO DEFENSE ACQUISITION SYSTEM GENERALLY',
                      units: [
                        {
                          kind: 'section',
                          identifier: '/us/usc/t10/s3002',
                          num: '3002',
                          heading: 'Federal Acquisition Regulation',
                          body: {
                            text: 'In this part, the term “Federal Acquisition Regulation” means the Federal Acquisition Regulation issued pursuant to section 1303(a)(1) of title 41.',
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const APPENDIX_11: FixtureUnit = {
  kind: 'appendix',
  identifier: '/us/usc/t11a',
  num: '11a',
  heading: 'Title 11—APPENDIX',
  units: [
    {
      kind: 'courtRules',
      key: '/us/usc/t11a/~1',
      heading: 'FEDERAL RULES OF BANKRUPTCY PROCEDURE',
      units: [
        {
          kind: 'courtRule',
          identifier: '/us/usc/rule1001',
          num: '1001',
          heading: 'Scope; Title; Citations; References to a Specific Form',
        },
        {
          kind: 'part',
          identifier: '/us/usc/ptVII',
          num: 'VII',
          heading: 'ADVERSARY PROCEEDINGS',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/ptVII/rule7012',
              num: '7012',
              heading:
                'Defenses; Effect of a Motion; Motion for Judgment on the Pleadings and Other Procedural Matters',
              body: {
                parts: [
                  { label: 'a', heading: 'Time to Serve.' },
                  {
                    label: 'b',
                    heading:
                      'Applicability of Civil Rule 12(b)–(i). Fed. R. Civ. P. 12(b)–(i) applies in an adversary proceeding. A responsive pleading must state whether the party does or does not consent to the entry of final orders or judgment by the bankruptcy court.',
                    text: '',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_15: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t15',
  num: '15',
  heading: 'COMMERCE AND TRADE',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t15/ch2B',
      num: '2B',
      heading: 'SECURITIES EXCHANGES',
      units: [
        ...sections('15', [
          ['78a', 'Short title'],
          ['78b', 'Necessity for regulation'],
          ['78c', 'Definitions and application'],
          ['78c–1', 'Swap agreements'],
          ['78c–2', 'Securities-related derivatives'],
          ['78c–3', 'Clearing for security-based swaps'],
          ['78c–4', 'Security-based swap execution facilities'],
          ['78c–5', 'Segregation of assets held as collateral in security-based swap transactions'],
          ['78d', 'Securities and Exchange Commission'],
          ['78d–1', 'Delegation of functions by Commission'],
          ['78d–2', 'Transfer of functions with respect to assignment of personnel to chairman'],
          ['78d–3', 'Appearance and practice before the Commission'],
          ['78d–4', 'Additional duties of Inspector General'],
          [
            '78d–5',
            'Deadline for completing enforcement investigations and compliance examinations and inspections',
          ],
          ['78d–6', 'Report and certification of internal supervisory controls'],
          ['78d–7', 'Triennial report on personnel management'],
          ['78d–8', 'Annual financial controls audit'],
          ['78d–9', 'Report on oversight of national securities associations'],
          ['78e', 'Transactions on unregistered exchanges'],
          ['78f', 'National securities exchanges'],
          ['78g', 'Margin requirements'],
          ['78h', 'Restrictions on borrowing and lending by members, brokers, and dealers'],
          ['78i', 'Manipulation of security prices'],
          ['78j', 'Manipulative and deceptive devices'],
          ['78j–1', 'Audit requirements'],
          [
            '78j–2',
            'Position limits and position accountability for security-based swaps and large trader reporting',
          ],
          ['78j–3', 'Compensation committees'],
          ['78j–4', 'Recovery of erroneously awarded compensation policy'],
          ['78k', 'Trading by members of exchanges, brokers, and dealers'],
          ['78pp', 'Investor Advisory Committee'],
          ['78qq', 'Small Business Capital Formation Advisory Committee'],
        ]),
      ],
    },
  ],
};

const TITLE_16: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t16',
  num: '16',
  heading: 'CONSERVATION',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t16/ch1',
      num: '1',
      heading: 'NATIONAL PARKS, MILITARY PARKS, MONUMENTS, AND SEASHORES',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t16/ch1/schXXXI',
          num: 'XXXI',
          heading: 'CAPITOL REEF NATIONAL PARK',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t16/s273d',
              num: '273d',
              heading: 'Administration, protection, and development',
              body: {
                parts: [
                  { label: 'a', heading: 'Authority of Secretary' },
                  { label: 'b', heading: 'Easements and rights-of-way' },
                  {
                    label: 'c',
                    heading: 'Report by Secretary',
                    text: 'Within three years from December 18, 1971, the Secretary of the Interior shall report to the President, in accordance with subsections 3(c) and 3(d) of the Wilderness Act [16 U.S.C. 1132 (c) and (d)], his recommendations as to the suitability or nonsuitability of any area within the park for preservation as wilderness, and any designation of any such area as a wilderness shall be in accordance with said Wilderness Act [16 U.S.C. 1131 et seq.].',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t16/ch34',
      num: '34',
      heading: 'RURAL ENVIRONMENTAL CONSERVATION PROGRAM',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t16/s1510',
          num: '1510',
          heading:
            'Repealed. Pub. L. 104–127, title III, § 336(d)(1), Apr. 4, 1996, 110 Stat. 1006',
          status: 'repealed',
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t16/ch35',
      num: '35',
      heading: 'ENDANGERED SPECIES',
      units: [
        ...sections('16', [
          ['1531', 'Congressional findings and declaration of purposes and policy'],
          ['1532', 'Definitions'],
          ['1533', 'Determination of endangered species and threatened species'],
          ['1534', 'Land acquisition'],
          ['1535', 'Cooperation with States'],
          ['1536', 'Interagency cooperation'],
          ['1537', 'International cooperation'],
          ['1537a', 'Convention implementation'],
          ['1538', 'Prohibited acts'],
          ['1539', 'Exceptions'],
          ['1540', 'Penalties and enforcement'],
          ['1541', 'Endangered plants'],
          ['1542', 'Authorization of appropriations'],
          ['1543', 'Construction with Marine Mammal Protection Act of 1972'],
          ['1544', 'Annual cost analysis by Fish and Wildlife Service'],
        ]),
      ],
    },
  ],
};

const TITLE_18: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t18',
  num: '18',
  heading: 'CRIMES AND CRIMINAL PROCEDURE',
  units: [
    {
      kind: 'part',
      identifier: '/us/usc/t18/ptI',
      num: 'I',
      heading: 'CRIMES',
      units: [
        {
          kind: 'chapter',
          identifier: '/us/usc/t18/ptI/ch47',
          num: '47',
          heading: 'FRAUD AND FALSE STATEMENTS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t18/s1001',
              num: '1001',
              heading: 'Statements or entries generally',
              body: {
                parts: [
                  {
                    label: 'a',
                    text: 'Except as otherwise provided in this section, whoever, in any matter within the jurisdiction of the executive, legislative, or judicial branch of the Government of the United States, knowingly and willfully—',
                    parts: [
                      {
                        label: '1',
                        text: 'falsifies, conceals, or covers up by any trick, scheme, or device a material fact;',
                      },
                      {
                        label: '2',
                        text: 'makes any materially false, fictitious, or fraudulent statement or representation; or',
                      },
                      {
                        label: '3',
                        text: 'makes or uses any false writing or document knowing the same to contain any materially false, fictitious, or fraudulent statement or entry;',
                      },
                    ],
                    closing:
                      'shall be fined under this title, imprisoned not more than 5 years or, if the offense involves international or domestic terrorism (as defined in section 2331), imprisoned not more than 8 years, or both. If the matter relates to an offense under chapter 109A, 109B, 110, or 117, or section 1591, then the term of imprisonment imposed under this section shall be not more than 8 years.',
                  },
                  {
                    label: 'b',
                    text: 'Subsection (a) does not apply to a party to a judicial proceeding, or that party’s counsel, for statements, representations, writings or documents submitted by such party or counsel to a judge or magistrate in that proceeding.',
                  },
                  {
                    label: 'c',
                    text: 'With respect to any matter within the jurisdiction of the legislative branch, subsection (a) shall apply only to—',
                    parts: [
                      {
                        label: '1',
                        text: 'administrative matters, including a claim for payment, a matter related to the procurement of property or services, personnel or employment practices, or support services, or a document required by law, rule, or regulation to be submitted to the Congress or any office or officer within the legislative branch; or',
                      },
                      {
                        label: '2',
                        text: 'any investigation or review, conducted pursuant to the authority of any committee, subcommittee, commission or office of the Congress, consistent with applicable rules of the House or Senate.',
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
        {
          kind: 'chapter',
          identifier: '/us/usc/t18/ptI/ch110',
          num: '110',
          heading: 'SEXUAL EXPLOITATION AND OTHER ABUSE OF CHILDREN',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t18/s2252',
              num: '2252',
              heading:
                'Certain activities relating to material involving the sexual exploitation of minors',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t18/s2252A',
              num: '2252A',
              heading:
                'Certain activities relating to material constituting or containing child pornography',
              body: {
                parts: [
                  {
                    label: 'a',
                    text: 'Any person who—',
                    parts: [
                      {
                        label: '1',
                        text: 'knowingly mails, or transports or ships using any means or facility of interstate or foreign commerce or in or affecting interstate or foreign commerce by any means, including by computer, any child pornography;',
                      },
                      '2',
                      '3',
                      '4',
                      '5',
                      '6',
                      '7',
                    ],
                    closing: 'shall be punished as provided in subsection (b).',
                  },
                  'b',
                  'c',
                  { label: 'd', heading: 'Affirmative Defense.—' },
                  { label: 'e', heading: 'Admissibility of Evidence.—' },
                  { label: 'f', heading: 'Civil Remedies.—' },
                  { label: 'g', heading: 'Child Exploitation Enterprises.—' },
                ],
              },
            },
            {
              kind: 'section',
              identifier: '/us/usc/t18/s2253',
              num: '2253',
              heading: 'Criminal forfeiture',
            },
          ],
        },
      ],
    },
  ],
};

const APPENDIX_18: FixtureUnit = {
  kind: 'appendix',
  identifier: '/us/usc/t18a',
  num: '18a',
  heading: 'Title 18—APPENDIX',
  units: [
    {
      kind: 'level',
      key: '/us/usc/t18a/~1',
      heading: 'UNLAWFUL POSSESSION OR RECEIPT OF FIREARMS',
      units: [
        {
          kind: 'section',
          key: '/us/usc/t18a/~1/~1',
          num: '1201 to 1203',
          heading: 'Repealed. Pub. L. 99–308, § 104(b), May 19, 1986, 100 Stat. 459',
          status: 'repealed',
        },
      ],
    },
    {
      kind: 'compiledAct',
      identifier: '/us/usc/t18a/pl/91/538',
      heading: 'INTERSTATE AGREEMENT ON DETAINERS',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s1',
          num: '1',
          heading: 'Short title',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s2',
          num: '2',
          heading: 'Enactment into law of Interstate Agreement on Detainers',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s3',
          num: '3',
          heading:
            'Definition of term “Governor” for purposes of United States and District of Columbia',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s4',
          num: '4',
          heading: 'Definition of term “appropriate court”',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s5',
          num: '5',
          heading:
            'Enforcement and cooperation by courts, departments, agencies, officers, and employees of United States and District of Columbia',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s6',
          num: '6',
          heading: 'Regulations, forms, and instructions',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s7',
          num: '7',
          heading: 'Reservation of right to alter, amend, or repeal',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s8',
          num: '8',
          heading: 'Effective Date',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/91/538/s9',
          num: '9',
          heading: 'Special Provisions when United States is a Receiving State',
        },
      ],
    },
    {
      kind: 'compiledAct',
      identifier: '/us/usc/t18a/pl/96/456',
      heading: 'CLASSIFIED INFORMATION PROCEDURES ACT',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s1',
          num: '1',
          heading: 'Definitions',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s2',
          num: '2',
          heading: 'Pretrial conference',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s3',
          num: '3',
          heading: 'Protective orders',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s4',
          num: '4',
          heading: 'Discovery of classified information by defendants',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s5',
          num: '5',
          heading: 'Notice of defendant’s intention to disclose classified information',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s6',
          num: '6',
          heading: 'Procedure for cases involving classified information',
          body: {
            parts: [
              { label: 'a', heading: 'Motion for Hearing.—' },
              { label: 'b', heading: 'Notice.—' },
              {
                label: 'c',
                heading: 'Alternative Procedure for Disclosure of Classified Information.—',
              },
              { label: 'd', heading: 'Sealing of Records of In Camera Hearings.—' },
              {
                label: 'e',
                heading:
                  'Prohibition on Disclosure of Classified Information by Defendant, Relief for Defendant When United States Opposes Disclosure.—',
              },
              { label: 'f', heading: 'Reciprocity.—' },
            ],
          },
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s7',
          num: '7',
          heading: 'Interlocutory appeal',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s9',
          num: '9',
          heading: 'Security procedures',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s9A',
          num: '9A',
          heading:
            'Coordination requirements relating to the prosecution of cases involving classified information',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t18a/pl/96/456/s10',
          num: '10',
          heading: 'Identification of information related to the national defense',
        },
      ],
    },
    {
      kind: 'courtRules',
      identifier: '/us/usc/t18a/courtRules/Crim',
      heading: 'FEDERAL RULES OF CRIMINAL PROCEDURE',
      units: [
        {
          kind: 'title',
          identifier: '/us/usc/t18a/courtRules/Crim/tIV',
          num: 'IV',
          heading: 'ARRAIGNMENT AND PREPARATION FOR TRIAL',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t18a/courtRules/Crim/rule11',
              num: '11',
              heading: 'Pleas',
              body: {
                parts: [
                  { label: 'a', heading: 'Entering a Plea.' },
                  {
                    label: 'b',
                    heading: 'Considering and Accepting a Guilty or Nolo Contendere Plea.',
                  },
                  { label: 'c', heading: 'Plea Agreement Procedure.' },
                  { label: 'd', heading: 'Withdrawing a Guilty or Nolo Contendere Plea.' },
                  { label: 'e', heading: 'Finality of a Guilty or Nolo Contendere Plea.' },
                  {
                    label: 'f',
                    heading:
                      'Admissibility or Inadmissibility of a Plea, Plea Discussions, and Related Statements.',
                  },
                  { label: 'g', heading: 'Recording the Proceedings.' },
                  { label: 'h', heading: 'Harmless Error.' },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_25: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t25',
  num: '25',
  heading: 'INDIANS',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t25/ch1',
      num: '1',
      heading: 'BUREAU OF INDIAN AFFAIRS',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t25/s1',
          num: '1',
          heading: 'Commissioner of Indian Affairs',
          body: {
            text: 'There shall be in the Department of the Interior a Commissioner of Indian Affairs, who shall be appointed by the President, by and with the advice and consent of the Senate.',
          },
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t25/ch46',
      num: '46',
      heading: 'INDIAN SELF-DETERMINATION AND EDUCATION ASSISTANCE',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t25/ch46/schI',
          num: 'I',
          heading: 'INDIAN SELF-DETERMINATION',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t25/s5329',
              num: '5329',
              heading: 'Contract or grant specifications',
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_26: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t26',
  num: '26',
  heading: 'INTERNAL REVENUE CODE',
  units: [
    {
      kind: 'subtitle',
      identifier: '/us/usc/t26/stA',
      num: 'A',
      heading: 'Income Taxes',
      units: [
        {
          kind: 'chapter',
          identifier: '/us/usc/t26/stA/ch1',
          num: '1',
          heading: 'NORMAL TAXES AND SURTAXES',
          units: [
            {
              kind: 'subchapter',
              identifier: '/us/usc/t26/stA/ch1/schF',
              num: 'F',
              heading: 'Exempt Organizations',
              units: [
                {
                  kind: 'part',
                  identifier: '/us/usc/t26/stA/ch1/schF/ptI',
                  num: 'I',
                  heading: 'GENERAL RULE',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t26/s501',
                      num: '501',
                      heading: 'Exemption from tax on corporations, certain trusts, etc.',
                      body: {
                        parts: [
                          { label: 'a', heading: 'Exemption from taxation' },
                          {
                            label: 'b',
                            heading:
                              'Tax on unrelated business income and certain other activities',
                          },
                          {
                            label: 'c',
                            heading: 'List of exempt organizations',
                            text: 'The following organizations are referred to in subsection (a):',
                            parts: [
                              '1',
                              '2',
                              {
                                label: '3',
                                text: 'Corporations, and any community chest, fund, or foundation, organized and operated exclusively for religious, charitable, scientific, testing for public safety, literary, or educational purposes, or to foster national or international amateur sports competition (but only if no part of its activities involve the provision of athletic facilities or equipment), or for the prevention of cruelty to children or animals, no part of the net earnings of which inures to the benefit of any private shareholder or individual, no substantial part of the activities of which is carrying on propaganda, or otherwise attempting, to influence legislation (except as otherwise provided in subsection (h)), and which does not participate in, or intervene in (including the publishing or distributing of statements), any political campaign on behalf of (or in opposition to) any candidate for public office.',
                              },
                              '4',
                              '5',
                              '6',
                              '7',
                              '8',
                              '9',
                              '10',
                              '11',
                              '12',
                              '13',
                              '14',
                              '15',
                              '16',
                              '17',
                              '18',
                              '19',
                              '20',
                              '21',
                              '22',
                              '23',
                              '24',
                              '25',
                              '26',
                              '27',
                              '28',
                              { label: '29', heading: 'CO–OP health insurance issuers.—' },
                            ],
                          },
                          { label: 'd', heading: 'Religious and apostolic organizations' },
                          { label: 'e', heading: 'Cooperative hospital service organizations' },
                          {
                            label: 'f',
                            heading:
                              'Cooperative service organizations of operating educational organizations',
                          },
                          { label: 'g', heading: 'Definition of agricultural' },
                          {
                            label: 'h',
                            heading: 'Expenditures by public charities to influence legislation',
                          },
                          {
                            label: 'i',
                            heading: 'Prohibition of discrimination by certain social clubs',
                          },
                          {
                            label: 'j',
                            heading: 'Special rules for certain amateur sports organizations',
                          },
                          {
                            label: 'k',
                            heading: 'Treatment of certain organizations providing child care',
                          },
                          {
                            label: 'l',
                            heading: 'Government corporations exempt under subsection (c)(1)',
                          },
                          {
                            label: 'm',
                            heading:
                              'Certain organizations providing commercial-type insurance not exempt from tax',
                          },
                          { label: 'n', heading: 'Charitable risk pools' },
                          {
                            label: 'o',
                            heading:
                              'Treatment of hospitals participating in provider-sponsored organizations',
                          },
                          {
                            label: 'p',
                            heading: 'Suspension of tax-exempt status of terrorist organizations',
                          },
                          {
                            label: 'q',
                            heading: 'Special rules for credit counseling organizations',
                          },
                          { label: 'r', heading: 'Additional requirements for certain hospitals' },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
            {
              kind: 'subchapter',
              identifier: '/us/usc/t26/stA/ch1/schG',
              num: 'G',
              heading: 'Corporations Used to Avoid Income Tax on Shareholders',
              units: [
                {
                  kind: 'part',
                  identifier: '/us/usc/t26/stA/ch1/schG/ptI',
                  num: 'I',
                  heading: 'CORPORATIONS IMPROPERLY ACCUMULATING SURPLUS',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t26/s537',
                      num: '537',
                      heading: 'Reasonable needs of the business',
                      body: {
                        parts: [
                          { label: 'a', heading: 'General rule' },
                          {
                            label: 'b',
                            heading: 'Special rules',
                            parts: [
                              { label: '1', heading: 'Section 303 redemption needs' },
                              {
                                label: '2',
                                heading: 'Excess business holdings redemption needs',
                                text: 'The term “excess business holdings redemption needs” means the amount needed (or reasonably anticipated to be needed) to redeem from a private foundation stock which—',
                                parts: [
                                  'A',
                                  {
                                    label: 'B',
                                    text: 'constituted excess business holdings on May 26, 1969, or would have constituted excess business holdings as of such date if there were taken into account (i) stock received pursuant to a will or trust described in subparagraph (A), and (ii) the reduction in the total outstanding stock of the corporation which would have resulted solely from the redemption of stock held by the private foundation.',
                                  },
                                ],
                              },
                              { label: '3', heading: 'Obligations incurred to make redemptions' },
                              { label: '4', heading: 'Product liability loss reserves' },
                              { label: '5', heading: 'No inference as to prior taxable years' },
                            ],
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      kind: 'subtitle',
      identifier: '/us/usc/t26/stD',
      num: 'D',
      heading: 'Miscellaneous Excise Taxes',
      units: [
        {
          kind: 'chapter',
          identifier: '/us/usc/t26/stD/ch32',
          num: '32',
          heading: 'MANUFACTURERS EXCISE TAXES',
          units: [
            {
              kind: 'subchapter',
              identifier: '/us/usc/t26/stD/ch32/schF',
              num: 'F',
              heading: 'Special Provisions Applicable to Manufacturers Tax',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4219',
                  num: '4219',
                  heading:
                    'Application of tax in case of sales by other than manufacturer or importer',
                },
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4220...4225',
                  num: '4220 to 4225',
                  heading:
                    'Repealed. Pub. L. 85–859, title I, § 119(a), Sept. 2, 1958, 72 Stat. 1282',
                  status: 'repealed',
                },
              ],
            },
            {
              kind: 'subchapter',
              identifier: '/us/usc/t26/stD/ch32/schG',
              num: 'G',
              heading: 'Exemptions, Registration, Etc.',
              units: [
                ...sections('26', [
                  ['4221', 'Certain tax-free sales'],
                  ['4222', 'Registration'],
                  ['4223', 'Special rules relating to further manufacture'],
                ]),
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4224',
                  num: '4224',
                  heading:
                    'Repealed. Pub. L. 89–44, title I, § 101(b)(5), June 21, 1965, 79 Stat. 136',
                  status: 'repealed',
                },
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4225',
                  num: '4225',
                  heading: 'Exemption of articles manufactured or produced by Indians',
                },
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4226',
                  num: '4226',
                  heading:
                    'Repealed. Pub. L. 94–455, title XIX, § 1904(a)(4), Oct. 4, 1976, 90 Stat. 1811',
                  status: 'repealed',
                },
              ],
            },
          ],
        },
        {
          kind: 'chapter',
          identifier: '/us/usc/t26/stD/ch38',
          key: '/us/usc/t26/stD/ch38~1',
          num: '38',
          heading: 'REPEALED',
          status: 'repealed',
        },
        {
          kind: 'chapter',
          identifier: '/us/usc/t26/stD/ch38',
          key: '/us/usc/t26/stD/ch38~2',
          num: '38',
          heading: 'ENVIRONMENTAL TAXES',
          units: [
            {
              kind: 'subchapter',
              identifier: '/us/usc/t26/stD/ch38/schA',
              num: 'A',
              heading: 'Tax on Petroleum',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t26/s4611',
                  num: '4611',
                  heading: 'Imposition of tax',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_28: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t28',
  num: '28',
  heading: 'JUDICIARY AND JUDICIAL PROCEDURE',
  units: [
    {
      kind: 'part',
      identifier: '/us/usc/t28/ptV',
      num: 'V',
      heading: 'PROCEDURE',
      units: [
        {
          kind: 'chapter',
          identifier: '/us/usc/t28/ptV/ch123',
          num: '123',
          heading: 'FEES AND COSTS',
          units: [
            ...sections('28', [
              ['1930', 'Bankruptcy fees'],
              ['1931', 'Disposition of filing fees'],
            ]),
            {
              kind: 'section',
              identifier: '/us/usc/t28/s1932',
              key: '/us/usc/t28/s1932~1',
              num: '1932',
              heading: 'Judicial Panel on Multidistrict Litigation',
              body: {
                text: 'The Judicial Conference of the United States shall prescribe from time to time the fees and costs to be charged and collected by the Judicial Panel on Multidistrict Litigation.',
              },
            },
            {
              kind: 'section',
              identifier: '/us/usc/t28/s1932',
              key: '/us/usc/t28/s1932~2',
              num: '1932',
              heading: 'Revocation of earned release credit',
              notes: [
                {
                  topic: 'codification',
                  heading: 'Codification',
                  text: 'Another section 1932 was added to this chapter.',
                },
              ],
              body: {
                text: 'In any civil action brought by an adult convicted of a crime and confined in a Federal correctional facility, the court may order the revocation of such earned good time credit under section 3624(b) of title 18, United States Code, that has not yet vested, if, on its own motion or the motion of any party, the court finds that—',
                parts: [
                  { label: '1', text: 'the claim was filed for a malicious purpose;' },
                  {
                    label: '2',
                    text: 'the claim was filed solely to harass the party against which it was filed; or',
                  },
                  {
                    label: '3',
                    text: 'the claimant testifies falsely or otherwise knowingly presents false evidence or information to the court.',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};

const APPENDIX_28: FixtureUnit = {
  kind: 'appendix',
  identifier: '/us/usc/t28a',
  num: '28a',
  heading: 'Title 28—APPENDIX',
  units: [
    {
      kind: 'courtRules',
      identifier: '/us/usc/t28a/courtRules/App',
      heading: 'FEDERAL RULES OF APPELLATE PROCEDURE',
      units: [
        {
          kind: 'title',
          identifier: '/us/usc/t28a/courtRules/App/tII',
          num: 'II',
          heading: 'APPEAL FROM A JUDGMENT OR ORDER OF A DISTRICT COURT',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/App/rule4',
              num: '4',
              heading: 'Appeal as of Right—When Taken',
            },
          ],
        },
        {
          kind: 'level',
          key: '/us/usc/t28a/courtRules/App/~8',
          heading: 'APPENDIX OF FORMS',
          units: [
            {
              kind: 'level',
              identifier: '/us/usc/t28a/courtRules/App/1A',
              num: '1A',
              heading: 'Notice of Appeal to a Court of Appeals From a Judgment of a District Court',
              body: {
                text: 'United States District Court for the ____ District of ______\nDocket Number ____\nA.B., Plaintiff\nv.\nF Notice of Appeal\nC.D., Defendant\n___(name all parties taking the appeal)* appeal to the United States Court of Appeals for the ___ Circuit from the final judgment entered on _________(state the date the judgment was entered).\n(s)____________\nAttorney for ______\nAddress: ________\n[Note to inmate filers: If you are an inmate confined in an institution and you seek the timing benefit of Fed. R. App. P. 4(c)(1), complete Form 7 (Declaration of Inmate Filing) and file that declaration with this Notice of Appeal.]\n*See Rule 3(c) for permissible ways of identifying appellants.',
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'courtRules',
      identifier: '/us/usc/t28a/courtRules/Civil',
      heading: 'FEDERAL RULES OF CIVIL PROCEDURE',
      units: [
        {
          kind: 'title',
          identifier: '/us/usc/t28a/courtRules/Civil/tII',
          num: 'II',
          heading: 'COMMENCING AN ACTION; SERVICE OF PROCESS, PLEADINGS, MOTIONS, AND ORDERS',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/rule5',
              key: '/us/usc/t28a/courtRules/Civil/rule5~1',
              num: '5',
              heading: 'Serving and Filing Pleadings and Other Papers',
              body: {
                parts: [
                  { label: 'a', heading: 'Service: When Required.' },
                  { label: 'b', heading: 'Service: How Made.' },
                  { label: 'c', heading: 'Serving Numerous Defendants.' },
                  { label: 'd', heading: 'Filing.' },
                ],
              },
            },
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/rule6',
              key: '/us/usc/t28a/courtRules/Civil/rule6~1',
              num: '6',
              heading: 'Computing and Extending Time; Time for Motion Papers',
            },
          ],
        },
        {
          kind: 'title',
          identifier: '/us/usc/t28a/courtRules/Civil/tIII',
          num: 'III',
          heading: 'PLEADINGS AND MOTIONS',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/rule12',
              num: '12',
              heading:
                'Defenses and Objections: When and How Presented; Motion for Judgment on the Pleadings; Consolidating Motions; Waiving Defenses; Pretrial Hearing',
              body: {
                parts: [
                  { label: 'a', heading: 'Time to Serve a Responsive Pleading.' },
                  {
                    label: 'b',
                    heading: 'How to Present Defenses.',
                    text: 'Every defense to a claim for relief in any pleading must be asserted in the responsive pleading if one is required. But a party may assert the following defenses by motion:',
                    parts: [
                      '1',
                      '2',
                      '3',
                      '4',
                      '5',
                      {
                        label: '6',
                        text: 'failure to state a claim upon which relief can be granted; and',
                      },
                      '7',
                    ],
                  },
                  { label: 'c', heading: 'Motion for Judgment on the Pleadings.' },
                  { label: 'd', heading: 'Result of Presenting Matters Outside the Pleadings.' },
                  { label: 'e', heading: 'Motion for a More Definite Statement.' },
                  { label: 'f', heading: 'Motion to Strike.' },
                  { label: 'g', heading: 'Joining Motions.' },
                  { label: 'h', heading: 'Waiving and Preserving Certain Defenses.' },
                  { label: 'i', heading: 'Hearing Before Trial.' },
                ],
              },
            },
          ],
        },
        {
          kind: 'level',
          key: '/us/usc/t28a/courtRules/Civil/~13',
          heading:
            'SUPPLEMENTAL RULES FOR ADMIRALTY OR MARITIME CLAIMS AND ASSET FORFEITURE ACTIONS',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/ruleC',
              num: 'C',
              heading: 'In Rem Actions: Special Provisions',
              body: {
                parts: [
                  { label: '1', heading: 'When Available.' },
                  { label: '2', heading: 'Complaint.' },
                  { label: '3', heading: 'Judicial Authorization and Process.' },
                  { label: '4', heading: 'Notice.' },
                  { label: '5', heading: 'Ancillary Process.' },
                  {
                    label: '6',
                    heading: 'Responsive Pleading; Interrogatories.',
                    parts: [{ label: 'a', parts: ['i'] }, 'ii'],
                  },
                  'b',
                ],
              },
            },
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/ruleE',
              num: 'E',
              heading: 'Actions in Rem and Quasi in Rem: General Provisions',
              body: {
                parts: [
                  { label: '1', heading: 'Applicability.' },
                  { label: '2', heading: 'Complaint; Security.' },
                  { label: '3', heading: 'Process.' },
                  {
                    label: '4',
                    heading:
                      'Execution of Process; Marshal’s Return; Custody of Property; Procedures for Release.',
                    parts: [
                      'a',
                      'b',
                      'c',
                      'd',
                      'e',
                      {
                        label: 'f',
                        text: 'Procedure for Release From Arrest or Attachment. Whenever property is arrested or attached, any person claiming an interest in it shall be entitled to a prompt hearing at which the plaintiff shall be required to show why the arrest or attachment should not be vacated or other relief granted consistent with these rules. This subdivision shall have no application to suits for seamen’s wages when process is issued upon a certification of sufficient cause filed pursuant to Title 46, U.S.C. §§ 603 and 604 [^1] or to actions by the United States for forfeitures for violation of any statute of the United States.',
                      },
                    ],
                  },
                  { label: '5', heading: 'Release of Property.' },
                  { label: '6', heading: 'Reduction or Impairment of Security.' },
                  { label: '7', heading: 'Security on Counterclaim.' },
                  { label: '8', heading: 'Restricted Appearance.' },
                  {
                    label: '9',
                    heading: 'Disposition of Property; Sales.',
                    parts: [{ label: 'a', parts: ['i', 'A', 'B', 'C'] }, 'ii'],
                  },
                  { label: 'b', parts: [{ label: '10', heading: 'Preservation of Property.' }] },
                ],
              },
            },
            {
              // The rule prints (1) to (9). The markup closes (4), and each number after it, early.
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/ruleG',
              num: 'G',
              heading: 'Forfeiture Actions in Rem',
              body: {
                parts: [
                  { label: '1', heading: 'Scope.' },
                  { label: '2', heading: 'Complaint.' },
                  { label: '3', heading: 'Judicial Authorization and Process.' },
                  { label: '4', heading: 'Notice.', parts: ['a', 'ii', 'iii', 'iv'] },
                  {
                    label: 'b',
                    parts: [
                      'i',
                      'ii',
                      'iii',
                      'iv',
                      'v',
                      { label: '5', heading: 'Responsive Pleadings.', parts: ['a'] },
                    ],
                  },
                  'ii',
                  'iii',
                  {
                    label: 'b',
                    parts: [
                      { label: '6', heading: 'Special Interrogatories.' },
                      'a',
                      'b',
                      'c',
                      {
                        label: '7',
                        heading:
                          'Preserving, Preventing Criminal Use, and Disposing of Property; Sales.',
                        parts: ['a', { label: 'b', parts: ['i', 'A', 'B', 'C', 'D'] }],
                      },
                    ],
                  },
                  'ii',
                  { label: 'iii', parts: ['iv', 'v'] },
                  {
                    label: 'c',
                    parts: [
                      { label: '8', heading: 'Motions.' },
                      'a',
                      { label: 'b', parts: ['i', 'ii'] },
                      { label: 'c', parts: ['i', 'A', 'B'] },
                    ],
                  },
                  { label: 'ii', parts: ['A', 'B'] },
                  { label: 'd', parts: ['i', 'ii'] },
                  { label: 'e', parts: ['i', 'ii', { label: '9', heading: 'Trial.' }] },
                ],
              },
            },
          ],
        },
        {
          kind: 'level',
          key: '/us/usc/t28a/courtRules/Civil/~14',
          heading: 'SUPPLEMENTAL RULES FOR SOCIAL SECURITY ACTIONS UNDER 42 U.S.C. § 405(g)',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/rule5',
              key: '/us/usc/t28a/courtRules/Civil/rule5~2',
              num: '5',
              heading: 'Presenting the Action for Decision',
            },
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Civil/rule6',
              key: '/us/usc/t28a/courtRules/Civil/rule6~2',
              num: '6',
              heading: 'Plaintiff’s Brief',
              body: {
                text: 'The plaintiff must file and serve on the Commissioner a brief for the requested relief within 30 days after the answer is filed or 30 days after entry of an order disposing of the last remaining motion filed under Rule 4(c), whichever is later.',
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'courtRules',
      identifier: '/us/usc/t28a/courtRules/Evid',
      heading: 'FEDERAL RULES OF EVIDENCE',
      units: [
        {
          kind: 'article',
          identifier: '/us/usc/t28a/courtRules/Evid/aVII',
          num: 'VII',
          heading: 'OPINIONS AND EXPERT TESTIMONY',
          units: [
            {
              kind: 'courtRule',
              identifier: '/us/usc/t28a/courtRules/Evid/rule702',
              num: '702',
              heading: 'Testimony by Expert Witnesses',
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_41: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t41',
  num: '41',
  heading: 'PUBLIC CONTRACTS',
  units: [
    {
      kind: 'subtitle',
      identifier: '/us/usc/t41/stI',
      num: 'I',
      heading: 'Federal Procurement Policy',
      units: [
        {
          kind: 'division',
          identifier: '/us/usc/t41/stI/dA',
          num: 'A',
          heading: 'General',
          units: [
            {
              kind: 'chapter',
              identifier: '/us/usc/t41/stI/dA/ch1',
              num: '1',
              heading: 'DEFINITIONS',
              units: [
                {
                  kind: 'subchapter',
                  identifier: '/us/usc/t41/stI/dA/ch1/schI',
                  num: 'I',
                  heading: 'SUBTITLE DEFINITIONS',
                  units: [
                    ...sections('41', [
                      ['101', 'Administrator'],
                      ['102', 'Commercial component'],
                      ['103', 'Commercial product'],
                    ]),
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_42: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t42',
  num: '42',
  heading: 'THE PUBLIC HEALTH AND WELFARE',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch1',
      num: '1',
      heading: 'THE PUBLIC HEALTH SERVICE',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch1/schI',
          num: 'I',
          heading: 'GENERALLY',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s1...1j',
              num: '1 to 1j',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s2',
              num: '2',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s3 /us/usc/t42/s4',
              num: '3, 4',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s5',
              num: '5',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s6...15a',
              num: '6 to 15a',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s16',
              num: '16',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s17...25e',
              num: '17 to 25e',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            ...sections('42', [
              ['26', 'Isolation of civilians for protection of military, air and naval forces'],
              ['27', 'Definitions'],
            ]),
            {
              kind: 'section',
              identifier: '/us/usc/t42/s28...43',
              num: '28 to 43',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s44 /us/usc/t42/s45',
              num: '44, 45',
              heading: 'Repealed. Oct. 31, 1951, ch. 654, § 1(45), 65 Stat. 703',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s46',
              num: '46',
              heading: 'Omitted',
              status: 'omitted',
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch1/schII',
          num: 'II',
          heading: 'PAY',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s61',
              num: '61',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s62',
              num: '62',
              heading: 'Repealed. Aug. 10, 1956, ch. 1041, § 53, 70A Stat. 641',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s63',
              num: '63',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s64',
              num: '64',
              heading: 'Repealed. Aug. 10, 1956, ch. 1041, § 53, 70A Stat. 641',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s64a...64c',
              num: '64a to 64c',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s65',
              num: '65',
              heading: 'Repealed. Aug. 10, 1956, ch. 1041, § 53, 70A Stat. 641',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s66...69',
              num: '66 to 69',
              heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s70',
              num: '70',
              heading: 'Repealed. Pub. L. 89–554, § 8(a), Sept. 6, 1966, 80 Stat. 655',
              status: 'repealed',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s70a',
              num: '70a',
              heading: 'Repealed. Dec. 28, 1945, ch. 597, § 4, 59 Stat. 662',
              status: 'repealed',
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch1A',
      num: '1A',
      heading: 'THE PUBLIC HEALTH SERVICE; SUPPLEMENTAL PROVISIONS',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t42/s71...71l',
          num: '71 to 71l',
          heading: 'Transferred',
          status: 'transferred',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t42/s71m',
          num: '71m',
          heading: 'Omitted',
          status: 'omitted',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t42/s71n...71q',
          num: '71n to 71q',
          heading: 'Transferred',
          status: 'transferred',
        },
        {
          kind: 'section',
          identifier: '/us/usc/t42/s71r',
          num: '71r',
          heading: 'Omitted',
          status: 'omitted',
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch2',
      num: '2',
      heading: 'SANITATION AND QUARANTINE',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t42/s81...87',
          num: '81 to 87',
          heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
          status: 'repealed',
        },
        ...sections('42', [
          ['88', 'Discharge of cargo of vessel in quarantine'],
          ['89', 'Quarantine warehouses; erection'],
        ]),
        {
          kind: 'section',
          identifier: '/us/usc/t42/s92...96',
          num: '92 to 96',
          heading: 'Repealed. July 1, 1944, ch. 373, title XIII, § 1313, 58 Stat. 714',
          status: 'repealed',
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch6A',
      num: '6A',
      heading: 'PUBLIC HEALTH SERVICE',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch6A/schXI',
          num: 'XI',
          heading: 'HEALTH MAINTENANCE ORGANIZATIONS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s300e',
              num: '300e',
              heading: 'Requirements of health maintenance organizations',
              body: {
                parts: [
                  {
                    label: 'a',
                    heading: '“Health maintenance organization” defined',
                    text: 'For purposes of this subchapter, the term “health maintenance organization” means a public or private entity which is organized under the laws of any State and which (1) provides basic and supplemental health services to its members in the manner prescribed by subsection (b), and (2) is organized and operated in the manner prescribed by subsection (c).',
                  },
                  {
                    label: 'b',
                    heading:
                      'Manner of supplying basic and supplemental health services to members',
                  },
                  { label: 'c', heading: 'Organizational requirements' },
                  {
                    label: 'd',
                    heading: 'Application of rules by certain health maintenance organizations',
                  },
                ],
              },
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch6A/schXIII',
          num: 'XIII',
          heading: 'PREVENTIVE HEALTH MEASURES WITH RESPECT TO BREAST AND CERVICAL CANCERS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s300l–1',
              num: '300l–1',
              heading: 'Requirement regarding medicaid',
              body: {
                text: 'The Secretary may not make a grant under section 300k of this title for a program in a State unless the State plan under title XIX of the Social Security Act [42 U.S.C. 1396 et seq.] for the State includes the screening procedures specified in subparagraphs (A) and (B) of section 300m(a)(2) of this title as medical assistance provided under the plan.',
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch7',
      num: '7',
      heading: 'SOCIAL SECURITY',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch7/schXVIII',
          num: 'XVIII',
          heading: 'HEALTH INSURANCE FOR AGED AND DISABLED',
          units: [
            {
              kind: 'part',
              identifier: '/us/usc/t42/ch7/schXVIII/ptB',
              num: 'B',
              heading: 'Supplementary Medical Insurance Benefits for Aged and Disabled',
              units: [
                {
                  kind: 'section',
                  identifier: '/us/usc/t42/s1395w–4',
                  num: '1395w–4',
                  heading: 'Payment for physicians’ services',
                  body: {
                    parts: [
                      {
                        label: 'c',
                        heading: 'Determination of relative values for physicians’ services',
                        parts: [
                          {
                            label: '1',
                            heading: 'Division of physicians’ services into components',
                          },
                          { label: '2', heading: 'Determination of relative values' },
                          { label: '3', heading: 'Component percentages' },
                          { label: '4', heading: 'Ancillary policies' },
                          { label: '5', heading: 'Coding' },
                          { label: '6', heading: 'No variation for specialists' },
                          {
                            label: '7',
                            heading: 'Phase-in of significant relative value unit (RVU) reductions',
                          },
                          { label: '8', heading: 'Global surgical packages' },
                        ],
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch7/schXIX',
          num: 'XIX',
          heading: 'GRANTS TO STATES FOR MEDICAL ASSISTANCE PROGRAMS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s1396a',
              num: '1396a',
              heading: 'State plans for medical assistance',
              body: {
                parts: [
                  {
                    label: 'a',
                    heading: 'Contents',
                    text: 'A State plan for medical assistance must—',
                    parts: [
                      {
                        label: '10',
                        text: 'provide—',
                        parts: [
                          {
                            label: 'A',
                            text: 'for making medical assistance available, including at least the care and services listed in paragraphs (1) through (5), (13)(B), (17), (21), (28), (29), and (30) of section 1396d(a) of this title, to—',
                            parts: [
                              {
                                label: 'ii',
                                text: 'at the option of the State, to [^4] any group or groups of individuals described in section 1396d(a) of this title (or, in the case of individuals described in section 1396d(a)(i) of this title, to [^4] any reasonable categories of such individuals) who are not individuals described in clause (i) of this subparagraph but—',
                                parts: [
                                  'I',
                                  'II',
                                  'III',
                                  'IV',
                                  'V',
                                  'VI',
                                  'VII',
                                  'VIII',
                                  'IX',
                                  'X',
                                  'XI',
                                  'XII',
                                  'XIII',
                                  'XIV',
                                  'XV',
                                  'XVI',
                                  'XVII',
                                  'XVIII',
                                  'XIX',
                                  'XX',
                                  'XXI',
                                  'XXII',
                                  'XXIII',
                                ],
                              },
                            ],
                          },
                        ],
                        closing:
                          'except that (I) the making available of the services described in paragraph (4), (14), or (16) of section 1396d(a) of this title to individuals meeting the age requirements prescribed therein shall not, by reason of this paragraph (10), require the making available of any such services, or the making available of such services of the same amount, duration, and scope, to individuals of any other ages, (II) the making available of supplementary medical insurance benefits under part B of subchapter XVIII to individuals eligible therefor (either pursuant to an agreement entered into under section 1395v of this title or by reason of the payment of premiums under such subchapter by the State agency on behalf of such individuals), or provision for meeting part or all of the cost of deductibles, cost sharing, or similar charges under part B of subchapter XVIII for individuals eligible for benefits under such part, shall not, by reason of this paragraph (10), require the making available of any such benefits, or the making available of services of the same amount, duration, and scope, to any other individuals, (III) the making available of medical assistance equal in amount, duration, and scope to the medical assistance made available to individuals described in clause (A) to any classification of individuals approved by the Secretary with respect to whom there is being paid, or who are eligible, or would be eligible if they were not in a medical institution, to have paid with respect to them, a State supplementary payment shall not, by reason of this paragraph (10), require the making available of any such assistance, or the making available of such assistance of the same amount, duration, and scope, to any other individuals not described in clause (A), (IV) the imposition of a deductible, cost sharing, or similar charge for any item or service furnished to an individual not eligible for the exemption under section 1396o(a)(2) or (b)(2) of this title shall not require the imposition of a deductible, cost sharing, or similar charge for the same item or service furnished to an individual who is eligible for such exemption, (V) the making available to pregnant women covered under the plan of services relating to pregnancy (including prenatal, delivery, and postpartum services) or to any other condition which may complicate pregnancy shall not, by reason of this paragraph (10), require the making available of such services, or the making available of such services of the same amount, duration, and scope, to any other individuals, provided such services are made available (in the same amount, duration, and scope) to all pregnant women covered under the State plan, (VI) with respect to the making available of medical assistance for hospice care to terminally ill individuals who have made a voluntary election described in section 1396d(o) of this title to receive hospice care instead of medical assistance for certain other services, such assistance may not be made available in an amount, duration, or scope less than that provided under subchapter XVIII, and the making available of such assistance shall not, by reason of this paragraph (10), require the making available of medical assistance for hospice care to other individuals or the making available of medical assistance for services waived by such terminally ill individuals, (VII) the medical assistance made available to an individual described in subsection (l)(1)(A) who is eligible for medical assistance only because of subparagraph (A)(i)(IV) or (A)(ii)(IX) shall be limited to medical assistance for services related to pregnancy (including prenatal, delivery, postpartum, and family planning services), medical assistance for services related to other conditions which may complicate pregnancy, and medical assistance for vaccines described in section 1396d(a)(4)(E) of this title and the administration of such vaccines during the period described in such section, (VIII), medical assistance for services related to other conditions which may complicate pregnancy, and medical assistance for vaccines described in section 1396d(a)(4)(E) of this title and the administration of such vaccines during the period described in such section, (VIII) the medical assistance made available to a qualified medicare beneficiary described in section 1396d(p)(1) of this title who is only entitled to medical assistance because the individual is such a beneficiary shall be limited to medical assistance for medicare cost-sharing (described in section 1396d(p)(3) of this title), subject to the provisions of subsection (n) and section 1396o(b) of this title, (IX) the making available of respiratory care services in accordance with subsection (e)(9) shall not, by reason of this paragraph (10), require the making available of such services, or the making available of such services of the same amount, duration, and scope, to any individuals not included under subsection (e)(9)(A), provided such services are made available (in the same amount, duration, and scope) to all individuals described in such subsection, (X) if the plan provides for any fixed durational limit on medical assistance for inpatient hospital services (whether or not such a limit varies by medical condition or diagnosis), the plan must establish exceptions to such a limit for medically necessary inpatient hospital services furnished with respect to individuals under one year of age in a hospital defined under the State plan, pursuant to section 1396r–4(a)(1)(A) of this title, as a disproportionate share hospital and subparagraph (B) (relating to comparability) shall not be construed as requiring such an exception for other individuals, services, or hospitals, (XI) the making available of medical assistance to cover the costs of premiums, deductibles, coinsurance, and other cost-sharing obligations for certain individuals for private health coverage as described in section 1396e of this title shall not, by reason of paragraph (10), require the making available of any such benefits or the making available of services of the same amount, duration, and scope of such private coverage to any other individuals, (XII) the medical assistance made available to an individual described in subsection (u)(1) who is eligible for medical assistance only because of subparagraph (F) shall be limited to medical assistance for COBRA continuation premiums (as defined in subsection (u)(2)), (XIII) the medical assistance made available to an individual described in subsection (z)(1) who is eligible for medical assistance only because of subparagraph (A)(ii)(XII) shall be limited to medical assistance for TB-related services (described in subsection (z)(2)) and medical assistance for vaccines described in section 1396d(a)(4)(E) of this title and the administration of such vaccines during the period described in such section, (XIV) the medical assistance made available to an individual described in subsection (aa) who is eligible for medical assistance only because of subparagraph (A)(10)(ii)(XVIII) shall be limited to medical assistance provided during the period in which such an individual requires treatment for breast or cervical cancer [^5] (XV) the medical assistance made available to an individual described in subparagraph (A)(i)(VIII) shall be limited to medical assistance described in subsection (k)(1) and medical assistance for vaccines described in section 1396d(a)(4)(E) of this title and the administration of such vaccines during the period described in such section, (XVI) the medical assistance made available to an individual described in subsection (ii) shall be limited to family planning services and supplies described in section 1396d(a)(4)(C) of this title including medical diagnosis and treatment services that are provided pursuant to a family planning service in a family planning setting and medical assistance for vaccines described in section 1396d(a)(4)(E) of this title and the administration of such vaccines during the period described in such section, (XVII) if an individual is described in subclause (IX) of subparagraph (A)(i) and is also described in subclause (VIII) of that subparagraph, the medical assistance shall be made available to the individual through subclause (IX) instead of through subclause (VIII), and (XVIII) the medical assistance made available to an uninsured individual (as defined in subsection (ss)) who is eligible for medical assistance only because of subparagraph (A)(ii)(XXIII) shall be limited to medical assistance for any in vitro diagnostic product described in section 1396d(a)(3)(B) of this title that is administered during any portion of the emergency period described in such section beginning on or after March 18, 2020 (and the administration of such product), any service described in section 1396o(a)(2)(G) of this title that is furnished during any such portion, any vaccine described in section 1396d(a)(4)(E) of this title (and the administration of such vaccine) that is furnished during any such portion, and testing and treatments for COVID–19, including specialized equipment and therapies (including preventive therapies), and, in the case of an individual who is diagnosed with or presumed to have COVID–19, during the period such individual has (or is presumed to have) COVID–19, the treatment of a condition that may seriously complicate the treatment of COVID–19, if otherwise covered under the State plan (or waiver of such plan), and (XIX) medical assistance shall be made available during the period described in section 1396d(a)(4)(E) of this title for vaccines described in such section and the administration of such vaccines, for any individual who is eligible for and receiving medical assistance under the State plan or under a waiver of such plan (other than an individual who is eligible for medical assistance consisting only of payment of premiums pursuant to subparagraph (E) or (F) or section 1396u–3 of this title), notwithstanding any provision of this subchapter or waiver under section 1315 of this title impacting such individual’s eligibility for medical assistance under such plan or waiver to coverage for a limited type of benefits and services that would not otherwise include coverage of a COVID–19 vaccine and its administration;',
                      },
                    ],
                    closing:
                      'Notwithstanding paragraph (5), if on January 1, 1965, and on the date on which a State submits its plan for approval under this subchapter, the State agency which administered or supervised the administration of the plan of such State approved under subchapter X (or subchapter XVI, insofar as it relates to the blind) was different from the State agency which administered or supervised the administration of the State plan approved under subchapter I (or subchapter XVI, insofar as it relates to the aged), the State agency which administered or supervised the administration of such plan approved under subchapter X (or subchapter XVI, insofar as it relates to the blind) may be designated to administer or supervise the administration of the portion of the State plan for medical assistance which relates to blind individuals and a different State agency may be established or designated to administer or supervise the administration of the rest of the State plan for medical assistance; and in such case the part of the plan which each such agency administers, or the administration of which each such agency supervises, shall be regarded as a separate plan for purposes of this subchapter (except for purposes of paragraph (10)). The provisions of paragraphs (9)(A), (31), and (33) and of section 1396b(i)(4) of this title shall not apply to a religious nonmedical health care institution (as defined in section 1395x(ss)(1) of this title).\nFor purposes of paragraph (10) any individual who, for the month of August 1972, was eligible for or receiving aid or assistance under a State plan approved under subchapter I, X, XIV, or XVI, or part A of subchapter IV and who for such month was entitled to monthly insurance benefits under subchapter II shall for purposes of this subchapter only be deemed to be eligible for financial aid or assistance for any month thereafter if such individual would have been eligible for financial aid or assistance for such month had the increase in monthly insurance benefits under subchapter II resulting from enactment of Public Law 92–336 not been applicable to such individual.\nThe requirement of clause (A) of paragraph (37) with respect to a State plan may be waived by the Secretary if he finds that the State has exercised good faith in trying to meet such requirement. For purposes of this subchapter, any child who meets the requirements of paragraph (1) or (2) of section 673(b) of this title shall be deemed to be a dependent child as defined in section 606 of this title and shall be deemed to be a recipient of aid to families with dependent children under part A of subchapter IV in the State where such child resides. Notwithstanding paragraph (10)(B) or any other provision of this subsection, a State plan shall provide medical assistance with respect to an alien who is not lawfully admitted for permanent residence or otherwise permanently residing in the United States under color of law only in accordance with section 1396b(v) of this title.',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch21',
      num: '21',
      heading: 'CIVIL RIGHTS',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch21/schI',
          num: 'I',
          heading: 'GENERALLY',
          units: [
            ...sections('42', [
              ['1981', 'Equal rights under the law'],
              ['1981a', 'Damages in cases of intentional discrimination in employment'],
              ['1982', 'Property rights of citizens'],
            ]),
            {
              kind: 'section',
              identifier: '/us/usc/t42/s1983',
              num: '1983',
              heading: 'Civil action for deprivation of rights',
              notes: [
                {
                  topic: 'codification',
                  heading: 'Codification',
                  text: 'R.S. § 1979 derived from act Apr. 20, 1871, ch. 22, § 1, 17 Stat. 13.',
                },
              ],
              body: {
                text: 'Every person who, under color of any statute, ordinance, regulation, custom, or usage, of any State or Territory or the District of Columbia, subjects, or causes to be subjected, any citizen of the United States or other person within the jurisdiction thereof to the deprivation of any rights, privileges, or immunities secured by the Constitution and laws, shall be liable to the party injured in an action at law, suit in equity, or other proper proceeding for redress, except that in any action brought against a judicial officer for an act or omission taken in such officer’s judicial capacity, injunctive relief shall not be granted unless a declaratory decree was violated or declaratory relief was unavailable. For the purposes of this section, any Act of Congress applicable exclusively to the District of Columbia shall be considered to be a statute of the District of Columbia.',
              },
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s1984',
              num: '1984',
              heading: 'Omitted',
              status: 'omitted',
            },
            {
              kind: 'section',
              identifier: '/us/usc/t42/s1985',
              num: '1985',
              heading: 'Conspiracy to interfere with civil rights',
              body: {
                parts: [
                  { label: '1', heading: 'Preventing officer from performing duties' },
                  {
                    label: '2',
                    heading: 'Obstructing justice; intimidating party, witness, or juror',
                  },
                  {
                    label: '3',
                    heading: 'Depriving persons of rights or privileges',
                    text: 'If two or more persons in any State or Territory conspire or go in disguise on the highway or on the premises of another, for the purpose of depriving, either directly or indirectly, any person or class of persons of the equal protection of the laws, or of equal privileges and immunities under the laws; or for the purpose of preventing or hindering the constituted authorities of any State or Territory from giving or securing to all persons within such State or Territory the equal protection of the laws; or if two or more persons conspire to prevent by force, intimidation, or threat, any citizen who is lawfully entitled to vote, from giving his support or advocacy in a legal manner, toward or in favor of the election of any lawfully qualified person as an elector for President or Vice President, or as a Member of Congress of the United States; or to injure any citizen in person or property on account of such support or advocacy; in any case of conspiracy set forth in this section, if one or more persons engaged therein do, or cause to be done, any act in furtherance of the object of such conspiracy, whereby another is injured in his person or property, or deprived of having and exercising any right or privilege of a citizen of the United States, the party so injured or deprived may have an action for the recovery of damages occasioned by such injury or deprivation, against any one or more of the conspirators.',
                  },
                ],
              },
            },
            ...sections('42', [
              ['1986', 'Action for neglect to prevent'],
              ['1987', 'Prosecution of violation of certain laws'],
              ['1988', 'Proceedings in vindication of civil rights'],
            ]),
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch21/schVI',
          num: 'VI',
          heading: 'EQUAL EMPLOYMENT OPPORTUNITIES',
          units: [
            ...sections('42', [
              ['2000e', 'Definitions'],
              ['2000e–1', 'Exemption'],
              ['2000e–2', 'Unlawful employment practices'],
              ['2000e–16c', 'Coverage of previously exempt State employees'],
              [
                '2000e–17',
                'Procedure for denial, withholding, termination, or suspension of Government contract subsequent to acceptance by Government of affirmative action plan of employer; time of acceptance of plan',
              ],
            ]),
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch21/schVII',
          num: 'VII',
          heading: 'REGISTRATION AND VOTING STATISTICS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s2000f',
              num: '2000f',
              heading:
                'Survey for compilation of registration and voting statistics; geographical areas; scope; application of census provisions; voluntary disclosure; advising of right not to furnish information',
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch21/schVIII',
          num: 'VIII',
          heading: 'COMMUNITY RELATIONS SERVICE',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s2000g',
              num: '2000g',
              heading:
                'Establishment of Service; Director of Service: appointment, term; personnel',
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch35',
      num: '35',
      heading: 'PROGRAMS FOR OLDER AMERICANS',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch35/schXI',
          num: 'XI',
          heading: 'ALLOTMENTS FOR VULNERABLE ELDER RIGHTS PROTECTION ACTIVITIES',
          units: [
            {
              kind: 'part',
              identifier: '/us/usc/t42/ch35/schXI/ptA',
              num: 'A',
              heading: 'State Provisions',
              units: [
                {
                  kind: 'subpart',
                  identifier: '/us/usc/t42/ch35/schXI/ptA/sptii',
                  num: 'ii',
                  heading: 'ombudsman programs',
                  units: [
                    {
                      kind: 'section',
                      identifier: '/us/usc/t42/s3058h',
                      num: '3058h',
                      heading: 'Regulations',
                      body: {
                        text: 'The Assistant Secretary shall issue and periodically update regulations respecting—',
                        parts: [
                          {
                            label: '1',
                            text: 'conflicts of interest by persons described in subparagraphs (A) and (B) of section 3058g(f)(1) of this title; and',
                          },
                          {
                            label: '2',
                            text: 'the relationships described in clauses (i) through (vi) of section 3058g(f)(1)(C) of this title.',
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch55',
      num: '55',
      heading: 'NATIONAL ENVIRONMENTAL POLICY',
      units: [
        {
          kind: 'section',
          identifier: '/us/usc/t42/s4321',
          num: '4321',
          heading: 'Congressional declaration of purpose',
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t42/ch165',
      num: '165',
      heading: 'INCREASING HOUSING SUPPLY',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch165/schII',
          num: 'II',
          heading: 'HOME-OWNERSHIP FOR MAIN STREET AMERICA',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s19521',
              num: '19521',
              heading: 'Homes are for people, not corporations',
            },
          ],
        },
        {
          kind: 'subchapter',
          identifier: '/us/usc/t42/ch165/schIII',
          num: 'III',
          heading: 'MISCELLANEOUS',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t42/s19531',
              num: '19531',
              heading: 'Severability',
            },
          ],
        },
      ],
    },
  ],
};

const TITLE_46: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t46',
  num: '46',
  heading: 'SHIPPING',
};

const TITLE_50: FixtureUnit = {
  kind: 'title',
  identifier: '/us/usc/t50',
  num: '50',
  heading: 'WAR AND NATIONAL DEFENSE',
  units: [
    {
      kind: 'chapter',
      identifier: '/us/usc/t50/ch15',
      num: '15',
      heading: 'NATIONAL SECURITY',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t50/ch15/schI',
          num: 'I',
          heading: 'COORDINATION FOR NATIONAL SECURITY',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t50/s403–1',
              num: '403–1',
              heading: 'Transferred',
              status: 'transferred',
              pointsTo: ['50 U.S.C. § 3024'],
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t50/ch44',
      num: '44',
      heading: 'NATIONAL SECURITY',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t50/ch44/schI',
          num: 'I',
          heading: 'COORDINATION FOR NATIONAL SECURITY',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t50/s3024',
              num: '3024',
              heading: 'Responsibilities and authorities of the Director of National Intelligence',
              notes: [
                {
                  topic: 'codification',
                  heading: 'Codification',
                  text: 'Section was formerly classified to section 403–1 of this title prior to editorial reclassification and renumbering as this section.',
                },
              ],
              body: {
                parts: [
                  { label: 'a', heading: 'Provision of intelligence' },
                  { label: 'b', heading: 'Access to intelligence' },
                  { label: 'c', heading: 'Budget authorities' },
                  {
                    label: 'd',
                    heading:
                      'Role of Director of National Intelligence in transfer and reprogramming of funds',
                  },
                  { label: 'e', heading: 'Tasking and other authorities' },
                  { label: 'f', heading: 'Intelligence information sharing' },
                  { label: 'g', heading: 'Analysis' },
                  { label: 'h', heading: 'Protection of intelligence sources and methods' },
                  {
                    label: 'i',
                    heading: 'Uniform procedures for classified information',
                    text: 'The Director of National Intelligence, subject to the direction of the President, shall—',
                    parts: [
                      {
                        label: '1',
                        text: 'establish uniform standards and procedures for the grant of access to sensitive compartmented information to any officer or employee of any agency or department of the United States and to employees of contractors of those agencies or departments;',
                      },
                      '2',
                      '3',
                      '4',
                      '5',
                      '6',
                    ],
                  },
                  { label: 'j', heading: 'Coordination with foreign governments' },
                  { label: 'k', heading: 'Enhanced personnel management' },
                  { label: 'l', heading: 'Additional authority with respect to personnel' },
                  { label: 'm', heading: 'Acquisition and other authorities' },
                  {
                    label: 'n',
                    heading: 'Consideration of views of elements of intelligence community',
                  },
                  {
                    label: 'o',
                    heading:
                      'Certain Responsibilities of Director of National Intelligence Relating to National Intelligence Program',
                  },
                  { label: 'p', heading: 'Acquisitions of major systems' },
                  { label: 'q', heading: 'Performance of common services' },
                  { label: 'r', heading: 'Pay authority for critical positions' },
                  {
                    label: 's',
                    heading: 'Award of rank to members of the Senior National Intelligence Service',
                  },
                  { label: 't', heading: 'Conflict of interest regulations' },
                  { label: 'u', heading: 'Authority to establish positions in excepted service' },
                  {
                    label: 'v',
                    heading:
                      'Nuclear Proliferation Assessment Statements intelligence community addendum',
                  },
                  { label: 'w', heading: 'Requirements for intelligence community contractors' },
                  { label: 'x', heading: 'Fundraising' },
                  {
                    label: 'y',
                    heading:
                      'Analyses and impact statements regarding proposed investment into the United States',
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    {
      kind: 'chapter',
      identifier: '/us/usc/t50/ch51',
      num: '51',
      heading: 'WAR CLAIMS',
      units: [
        {
          kind: 'subchapter',
          identifier: '/us/usc/t50/ch51/schII',
          num: 'II',
          heading: 'TITLE II OF WAR CLAIMS ACT OF 1948',
          units: [
            {
              kind: 'section',
              identifier: '/us/usc/t50/s4133',
              num: '4133',
              heading: 'Transfers and assignments',
              body: {
                text: 'The transfer or assignment for value of any property forming the subject matter of a claim under subsection (a) or (b) of section 4132 of this title subsequent to its damage, loss, or destruction shall not operate to extinguish any claim of the transferor otherwise compensable under either of such subsections. If a claim which could otherwise be allowed under subsection (a) or (b) of section 4132 of this title has been assigned for value prior to October 22, 1962, the assignee shall be the party entitled to claim thereunder.',
              },
            },
          ],
        },
      ],
    },
  ],
};

const APPENDIX_50: FixtureUnit = {
  kind: 'appendix',
  key: '/us/usc/t50a',
  num: '50a',
  heading: 'Title 50—APPENDIX',
};

/** Titles and appendices in document order. */
export const CODE: readonly FixtureUnit[] = [
  TITLE_1,
  TITLE_2,
  TITLE_5,
  APPENDIX_5,
  TITLE_6,
  TITLE_8,
  TITLE_10,
  APPENDIX_11,
  TITLE_15,
  TITLE_16,
  TITLE_18,
  APPENDIX_18,
  TITLE_25,
  TITLE_26,
  TITLE_28,
  APPENDIX_28,
  TITLE_41,
  TITLE_42,
  TITLE_46,
  TITLE_50,
  APPENDIX_50,
];
