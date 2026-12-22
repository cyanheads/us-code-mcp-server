/**
 * @fileoverview Tests for citations of public laws and of acts before 1957.
 * @module tests/services/us-code/citation/parse-law-citation.test
 */

import { describe, expect, it } from 'vitest';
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

  it.each([
    ['June 6, 1934, ch. 404, § 10(b)', '10', ['(b)']],
    ['Pub. L. 111-203, title IX, § 922(b)(1)', '922', ['title IX', '(b)(1)']],
    ['section 901(a) of title IX of Pub. L. 92-318', '901', ['(a)', 'title IX']],
    ['Pub. L. 116-260, div. BB, title I, § 103', '103', ['div. BB', 'title I']],
    ['title IX of Pub. L. 92-318', undefined, ['title IX']],
  ])('sets aside the parts of %j that the index does not address', (input, section, setAside) => {
    const read = parseLawCitation(input);
    expect(read?.section).toBe(section);
    expect(read?.setAside).toEqual(setAside);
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
    ['nothing', ''],
  ])('refuses %s', (_what, input) => {
    expect(parseLawCitation(input)).toBeUndefined();
  });
});
