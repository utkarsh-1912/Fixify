import { describe, it, expect, beforeAll } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { checkXml, cleanXml, formatLoose, formatStrict, minifyXml } from '@/lib/xmlTools';
import { SAMPLE_ATDL } from '@/lib/atdlSample';

beforeAll(() => { globalThis.DOMParser ??= DOMParser; });

describe('xmlTools', () => {
  it('replaces characters XML does not allow and counts them', () => {
    expect(cleanXml('a\x01b\x02')).toEqual({ text: 'a|b[0x02]', separators: 1, others: 1 });
  });
  it('strict formatting keeps the declaration and escaped characters', () => {
    expect(formatStrict('<?xml version="1.0"?><a x="1 &lt; 2 &amp; &quot;3&quot;"><b>P&amp;L</b><c/></a>'))
      .toBe('<?xml version="1.0"?>\n<a x="1 &lt; 2 &amp; &quot;3&quot;">\n  <b>P&amp;L</b>\n  <c />\n</a>');
    expect(() => formatStrict('<a><b></a>')).toThrow();
  });
  it('loose formatting indents broken XML too, and minify undoes it', () => {
    expect(formatLoose('<a><b>1</b><c/><d><e></e></d></a>')).toBe('<a>\n  <b>1</b>\n  <c/>\n  <d>\n    <e></e>\n  </d>\n</a>');
    expect(formatLoose('</x><a>')).toBe('</x>\n<a>');
    expect(minifyXml('<a>\n  <b>1</b>\n</a>')).toBe('<a><b>1</b></a>');
  });
  it('keeps an element without a value on one line', () => {
    expect(formatLoose('<a><hash type="x"></hash><hash>\n  </hash><b><b></b></b><c/></a>')).toBe('<a>\n  <hash type="x"></hash>\n  <hash></hash>\n  <b>\n    <b></b>\n  </b>\n  <c/>\n</a>');
    expect(formatLoose('<a><ns:h x="1" y="2"></ns:h></a>', { wrap: true })).toBe('<a>\n  <ns:h\n    x="1"\n    y="2"></ns:h>\n</a>');
    expect(formatLoose('<a></b><a/></a>')).toBe('<a>\n</b>\n<a/>\n</a>');
  });
  it('puts a tag that was spread over lines together again', () => {
    const wrapped = formatLoose('<a><b x="1" y="2"><c/></b></a>', { wrap: true });
    expect(formatLoose(wrapped, { wrap: true })).toBe(wrapped);
    expect(formatLoose(wrapped)).toBe('<a>\n  <b x="1" y="2">\n    <c/>\n  </b>\n</a>');
    expect(formatLoose('<a\n<b/>\n<c x')).toBe('<a\n<b/>\n<c x');
  });
  it('recognises FIXatdl with its real capital letters', () => {
    expect(checkXml(SAMPLE_ATDL)).toMatchObject({ kind: 'FIXatdl strategies', errors: [] });
    const { errors, warnings } = checkXml('<Strategies><Strategy name="S"><Parameter name="A" fixTag="70x"/><Parameter name="B" fixTag="7"/><Parameter name="B" fixTag="7"/><Control ID="c" parameterRef="Z"/></Strategy><Strategy name="T"><Parameter name="B" fixTag="7"/></Strategy></Strategies>');
    expect(errors).toHaveLength(3);
    expect(errors.join()).toMatch(/70x.*"B" is there twice.*"Z"/s);
    expect(warnings).toHaveLength(1);
  });
  it('checks a QuickFIX dictionary', () => {
    const { kind, errors, warnings } = checkXml('<fix><fields><field number="1" name="A" type="INT"/><field number="1" name="B"/><field name="C" type="INT"/></fields></fix>');
    expect(kind).toBe('QuickFIX dictionary');
    expect(errors).toEqual(['Field "C" has no number.', 'Tag 1 is defined twice.']);
    expect(warnings).toEqual(['Field "B" has no type.']);
    expect(checkXml('<a/>')).toMatchObject({ kind: 'XML', errors: [], warnings: [] });
    expect(checkXml('<a><b></a>').kind).toBe('broken');
  });
  it('says which element a problem is about, and warns about names that are not identifiers', () => {
    const { warnings, places } = checkXml('<fix><fields><field number="1" name="A" type="INT"/><field number="1" name="Trader &amp; Desk" type="INT"/></fields></fix>');
    expect(warnings[0]).toContain('"Trader & Desk" has spaces or symbols');
    expect(places.get('Tag 1 is defined twice.')).toEqual({ name: 'field', before: 1 });
  });
  it('indents as asked and can give every attribute its own line', () => {
    expect(formatLoose('<a><b x="1" y="2"/><c z="3"/></a>', { indent: '\t', wrap: true })).toBe('<a>\n\t<b\n\t\tx="1"\n\t\ty="2"/>\n\t<c z="3"/>\n</a>');
    expect(formatStrict('<a><b x="1" y="2">t</b></a>', { indent: '    ', wrap: true })).toBe('<a>\n    <b\n        x="1"\n        y="2">t</b>\n</a>');
  });
});
