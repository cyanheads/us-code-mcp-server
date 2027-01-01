/**
 * @fileoverview Tests for citations of public laws and of acts before 1957.
 * @module tests/services/us-code/citation/parse-law-citation.test
 */

import { describe, expect, it } from 'vitest';
import { parseCitation } from '@/services/us-code/citation/parse-citation.js';
import { parseLawCitation } from '@/services/us-code/citation/parse-law-citation.js';

const INFLATION_REDUCTION_ACT = {
  citation: 'Pub. L. 117–228',
  law: '117-228',
  setAside: [],
};
const EXCHANGE_ACT = {
  citation: 'June 6, 1934, ch. 404',
  law: '1934-06-06/404',
  setAside: [],
};

describe('parseLawCitation', () => {
  it.each([
    'Pub. L. 117-228',
    'Pub. L. 117–228',
    'Pub.L. 117-228',
    'Public Law 117–228',
    'P.L. 117-228',
    'P. L. 117-228',
    'PL 117-228',
    'Pub. L. No. 117-228',
    'pub. l. 117-228.',
    '“Pub. L. 117-228”',
    '/us/pl/117/228',
  ])('reads the public law in %j', (input) => {
    expect(parseLawCitation(input)).toEqual(INFLATION_REDUCTION_ACT);
  });

  it.each([
    'June 6, 1934, ch. 404',
    'Act June 6, 1934, ch. 404',
    'act of June 6, 1934, ch. 404',
    'Act of June 6, 1934, ch. 404',
    'June 6, 1934, chapter 404',
    '/us/act/1934-06-06/ch404',
  ])('reads the act in %j', (input) => {
    expect(parseLawCitation(input)).toEqual(EXCHANGE_ACT);
  });

  it.each([
    ['Jan. 2, 1900', 'January 2, 1900', '1900-01-02/7', 'Jan. 2, 1900, ch. 7'],
    ['Feb. 2, 1900', 'February 2, 1900', '1900-02-02/7', 'Feb. 2, 1900, ch. 7'],
    ['Mar. 2, 1900', 'March 2, 1900', '1900-03-02/7', 'Mar. 2, 1900, ch. 7'],
    ['Apr. 2, 1900', 'April 2, 1900', '1900-04-02/7', 'Apr. 2, 1900, ch. 7'],
    ['May 2, 1900', 'May 2, 1900', '1900-05-02/7', 'May 2, 1900, ch. 7'],
    ['June 2, 1900', 'June 2, 1900', '1900-06-02/7', 'June 2, 1900, ch. 7'],
    ['July 2, 1900', 'July 2, 1900', '1900-07-02/7', 'July 2, 1900, ch. 7'],
    ['Aug. 2, 1900', 'August 2, 1900', '1900-08-02/7', 'Aug. 2, 1900, ch. 7'],
    ['Sept. 2, 1900', 'September 2, 1900', '1900-09-02/7', 'Sept. 2, 1900, ch. 7'],
    ['Oct. 2, 1900', 'October 2, 1900', '1900-10-02/7', 'Oct. 2, 1900, ch. 7'],
    ['Nov. 2, 1900', 'November 2, 1900', '1900-11-02/7', 'Nov. 2, 1900, ch. 7'],
    ['Dec. 2, 1900', 'December 2, 1900', '1900-12-02/7', 'Dec. 2, 1900, ch. 7'],
  ])('reads %s short and spelled out', (short, long, law, citation) => {
    const expected = { citation, law, setAside: [] };
    expect(parseLawCitation(`${short}, ch. 7`)).toEqual(expected);
    expect(parseLawCitation(`Act of ${long}, ch. 7`)).toEqual(expected);
  });

  it.each([
    ['Pub. L. 93-112', '93-112', 'Pub. L. 93–112'],
    ['Public Law 93-112', '93-112', 'Pub. L. 93–112'],
    ['P.L. 93-112', '93-112', 'Pub. L. 93–112'],
    ['PL 93-112', '93-112', 'Pub. L. 93–112'],
    ['/us/pl/93/112', '93-112', 'Pub. L. 93–112'],
    ['Aug. 14, 1935, ch. 531', '1935-08-14/531', 'Aug. 14, 1935, ch. 531'],
    ['Act of August 14, 1935, ch. 531', '1935-08-14/531', 'Aug. 14, 1935, ch. 531'],
    ['Act Aug. 14, 1935, ch. 531', '1935-08-14/531', 'Aug. 14, 1935, ch. 531'],
    ['/us/act/1935-08-14/ch531', '1935-08-14/531', 'Aug. 14, 1935, ch. 531'],
  ])('reads a section after %s and before it', (form, law, citation) => {
    const expected = { citation, law, section: '504', setAside: [] };
    expect(parseLawCitation(`${form}, § 504`)).toEqual(expected);
    expect(parseLawCitation(`section 504 of ${form}`)).toEqual(expected);
  });

  it('keeps the letters and the dash of a section number', () => {
    expect(parseLawCitation('Pub. L. 111-203, § 929A')?.section).toBe('929A');
    expect(parseLawCitation('section 2-101 of Pub. L. 111-203')?.section).toBe('2–101');
  });

  it('keeps the point in the section numbers of the Farm Credit Act', () => {
    const read = { citation: 'Pub. L. 92–181', law: '92-181', section: '4.14A', setAside: [] };
    expect(parseLawCitation('Pub. L. 92-181, § 4.14A')).toEqual(read);
    expect(parseLawCitation('section 4.14A(b) of title IV of Pub. L. 92-181.')).toEqual({
      ...read,
      setAside: ['(b)'],
      scope: { title: 'IV' },
    });
    expect(parseLawCitation('Pub. L. 92-181, § 4.')?.section).toBe('4');
    expect(parseLawCitation('Pub. L. 92-181, § 4.14.2')).toBeUndefined();
  });

  it.each([
    ['June 6, 1934, ch. 404, § 10(b)', '10', ['(b)']],
    ['Pub. L. 111-203, title IX, § 922(b)(1)', '922', ['(b)(1)'], { title: 'IX' }],
    ['section 901(a) of title IX of Pub. L. 92-318', '901', ['(a)'], { title: 'IX' }],
    ['Pub. L. 116-260, div. BB, title I, § 103', '103', [], { division: 'BB', title: 'I' }],
    ['title IX of Pub. L. 92-318', undefined, [], { title: 'IX' }],
    ['Pub. L. No. 88-352, tit. VII, § 703', '703', [], { title: 'VII' }],
    ['Pub. L. 111-203, tit. X, subtit. B, § 1021', '1021', ['subtit. B'], { title: 'X' }],
    ['Pub. L. 87-195, pt. III, § 642(a)(1)', '642', ['pt. III', '(a)(1)']],
    ['Pub. L. 111-203, subpt. 1, § 1021', '1021', ['subpt. 1']],
    [
      'Pub. L. 105-277, div. G, subdiv. A, title XIII, § 1314(b)',
      '1314',
      ['subdiv. A', '(b)'],
      { division: 'G', title: 'XIII' },
    ],
    ['June 6, 1934, ch. 404, title I, ch. III, § 10', '10', ['ch. III'], { title: 'I' }],
    ['June 6, 1934, ch. 404, chap. III, § 10', '10', ['chap. III']],
    [
      'Act of Oct. 14, 1940, ch. 876, title I, subch. V, § 504',
      '504',
      ['subch. V'],
      { title: 'I' },
    ],
    [
      'Act of Oct. 14, 1940, ch. 876, title I, subchap. III, § 301',
      '301',
      ['subchap. III'],
      { title: 'I' },
    ],
    ['Pub. L. 117-263, subchapter C, § 501', '501', ['subchapter C']],
    [
      'chapter 5 of title II of division B of Pub. L. 117-263, § 501',
      '501',
      ['chapter 5'],
      { title: 'II', division: 'B' },
    ],
  ])('sets aside the parts of %j that the index does not address', (...row) => {
    const [input, section, setAside, scope] = row;
    const read = parseLawCitation(input);
    expect(read?.scope).toEqual(scope);
    expect(read?.section).toBe(section);
    expect(read?.setAside).toEqual(setAside);
  });

  it.each([
    ['title VII of Pub. L. 88-352, § 703', '88-352', '703', 'VII', []],
    ['title VII of Pub. L. 88-352, § 703(a)', '88-352', '703', 'VII', ['(a)']],
    ['section 703 of Pub. L. 88-352, title VII', '88-352', '703', 'VII', []],
    ['title LXII of the Revised Statutes, § 5136', 'rs', '5136', 'LXII', []],
    ['tit. LXII of the Revised Statutes, § 5136', 'rs', '5136', 'LXII', []],
    ['title LXII of R.S. 5136', 'rs', '5136', 'LXII', []],
  ])('reads parts on both sides of the law in %j', (input, law, section, title, setAside) => {
    expect(parseLawCitation(input)).toMatchObject({ law, section, scope: { title }, setAside });
  });

  it('feeds parseCitation for law recognition and appendix acts with abbreviated divisions', () => {
    expect(parseCitation('Pub. L. No. 88-352, tit. VII, § 703')).toMatchObject({
      kind: 'unparsed',
      reason: 'law',
    });
    expect(parseCitation('Pub. L. 96-456, tit. I, § 4 (18 U.S.C. App.)')).toMatchObject({
      kind: 'appendix_act',
      law: '96-456',
      section: '4',
      title: '18a',
    });
  });

  it.each([
    'Pub. L. 93-112, § 504, as amended',
    'section 504 of Pub. L. 93-112, as amended',
    'Pub. L. 93-112, § 504 (1973), as amended',
  ])('reads past the closing words of %j', (input) => {
    expect(parseLawCitation(input)).toMatchObject({ law: '93-112', section: '504', setAside: [] });
  });

  it('refuses a second section on the other side of the law', () => {
    expect(parseLawCitation('section 504 of Pub. L. 93-112, § 505')).toBeUndefined();
    expect(parseLawCitation('section 5136 of R.S. 5137')).toBeUndefined();
  });

  it('reads past the date and the pages that close a full citation', () => {
    const read = { citation: 'Pub. L. 93–112', law: '93-112', section: '504', setAside: [] };
    expect(parseLawCitation('Pub. L. No. 93-112, § 504, 87 Stat. 355, 394 (1973)')).toEqual(read);
    expect(parseLawCitation('Pub. L. 93–112, § 504, Sept. 26, 1973, 87 Stat. 394')).toEqual(read);
    expect(parseLawCitation('Pub. L. 93-112, § 504 (1973)')).toEqual(read);
    expect(parseLawCitation('Pub. L. 93-112, § 504(a) (1973)')).toEqual({
      ...read,
      setAside: ['(a)'],
    });
  });

  it.each([
    'R.S. § 1979',
    'R. S. § 1979',
    'R.S.§1979',
    'R.S. 1979',
    'RS 1979',
    'R.S., § 1979',
    'Rev. Stat. § 1979',
    'Rev.Stat. § 1979',
    'Rev. Stat. § 1979 (1875)',
    'Rev. Stat. 1979 (1875)',
    'Revised Statutes § 1979',
    'Revised Statute 1979',
    'Revised Statutes, section 1979',
    'section 1979 of the Revised Statutes',
    '§ 1979 of the Revised Statutes',
    'Section 1979 of the Revised Statutes of the United States',
    'section 1979 of the Revised Statutes of 1878',
    'section 1979, Revised Statutes',
    '“r.s. § 1979.”',
  ])('reads a section of the Revised Statutes in %j', (input) => {
    expect(parseLawCitation(input)).toEqual({
      citation: 'R.S.',
      law: 'rs',
      section: '1979',
      setAside: [],
    });
  });

  it.each([
    ['R.S.', undefined, []],
    ['the Revised Statutes', undefined, []],
    ['title LXII of the Revised Statutes', undefined, []],
    ['section 5136 of title LXII of the Revised Statutes', '5136', []],
    ['R.S. § 1977A', '1977A', []],
    ['R.S. § 5240(a)', '5240', ['(a)']],
    ['R.S. 5240(a)(1)', '5240', ['(a)(1)']],
    // Both values of an entry in `sourceCreditLaws`, as OLRC prints the second.
    ['R.S. § 5191 (part)', '5191', ['(part)']],
    ['R.S., § 5240 (par.)', '5240', ['(par.)']],
    ['R.S. § 5240 (pars.)', '5240', ['(pars.)']],
  ])('reads the Revised Statutes in %j', (input, section, setAside) => {
    const read = parseLawCitation(input);
    expect(read).toMatchObject({ citation: 'R.S.', law: 'rs', setAside });
    expect(read?.section).toBe(section);
  });

  it.each([
    'Colo. Rev. Stat. § 18-1-101',
    'A.R.S. § 13-1105',
    'La. R.S. 14:30',
    'R.S. 14:30',
    'Rev. Stat. § 18-1-101',
    'R.S. § 48.105',
    'R.S. 1963, § 41.360',
    'section 5 of the Revised Statutes of the District of Columbia',
    'Revised Statutes of Missouri § 5',
    'R.S.D.C. § 752',
    'R.S. §§ 47, 48',
    'R.S. §§ 47-48',
    'R.S. 47, 48',
    'R.S. 47-48',
    'R.S. § 12345',
    'R.S. § 1979 and R.S. § 1980',
    'R.S. § 1979 et seq.',
    'RS',
  ])('refuses a state code, and more than one section: %s', (input) => {
    expect(parseLawCitation(input)).toBeUndefined();
  });

  it('reads a law behind a comma', () => {
    expect(parseLawCitation('section 504(a), Pub. L. 93-112')).toEqual({
      citation: 'Pub. L. 93–112',
      law: '93-112',
      section: '504',
      setAside: ['(a)'],
    });
  });

  it('reads a number beside the section as a subdivision, and not as a year', () => {
    expect(parseLawCitation('Pub. L. 93-112, § 504(1973)')?.setAside).toEqual(['(1973)']);
  });

  it.each([
    ['a bare number pair', '117-228'],
    ['a Congress without a number', 'Pub. L. 117'],
    ['two laws', 'Pub. L. 117-228 and Pub. L. 117-229'],
    ['the name of a law', 'Clean Air Act'],
    ['a section of the Code', '47 U.S.C. § 230'],
    ['a date without a chapter', 'June 6, 1934'],
    ['a day that no month has', 'June 61, 1934, ch. 404'],
    ['a word that is no month', 'Foo 6, 1934, ch. 404'],
    ['a path with a month that does not exist', '/us/act/1934-13-06/ch404'],
    ['a number that goes on', 'Pub. L. 117-228-1'],
    ['a private law', 'Priv. L. 117-1'],
    ['a periodless title abbreviation', 'Pub. L. 88-352, tit VII, § 703'],
    ['a periodless subtitle abbreviation', 'Pub. L. 111-203, subtit B, § 1021'],
    ['a periodless part abbreviation', 'Pub. L. 87-195, pt III, § 642(a)(1)'],
    ['a periodless subdivision abbreviation', 'Pub. L. 105-277, subdiv A, § 1314'],
    ['a periodless chapter abbreviation', 'June 6, 1934, ch. 404, ch III, § 10'],
    ['a periodless article abbreviation', 'Pub. L. 88-352, art 5, § 1'],
    ['nothing', ''],
  ])('refuses %s', (_what, input) => {
    expect(parseLawCitation(input)).toBeUndefined();
  });
});
