import { describe, expect, it } from 'vitest';
import { elementLines, foldable, lineReader, splitLine } from '@/lib/xmlView';

const show = (text, state) => splitLine(text, state).pieces.map(({ kind, from, to }) => `${kind}:${text.slice(from, to)}`);

describe('xmlView', () => {
  it('tells tags, attribute names, values and text apart, and loses nothing', () => {
    expect(show('  <a x="1">t &amp; u</a>')).toEqual(['text:  ', 'tag:<a', 'text: ', 'name:x', 'sign:=', 'value:"1"', 'tag:>', 'text:t &amp; u', 'tag:</a', 'tag:>']);
    for (const text of ['<a b=c d', '< <<>>', '<?xml version="1.0"?>', "<a t='x>y'/>", '<!-- <b> --><c/>', '<![CDATA[<x>]]>', 'a > b', '<é/>']) {
      expect(splitLine(text).pieces.map(({ from, to }) => text.slice(from, to)).join('')).toBe(text);
    }
  });
  it('carries comments and wrapped tags over lines', () => {
    const lines = ['<a', '  x="1"', '  y="2">', '<!-- one', '<b> --><c/>'];
    const read = lineReader(lines);
    expect(read(1)[1].kind).toBe('name');
    expect(read(4)[0]).toEqual({ kind: 'comment', from: 0, to: 7 });
    expect([...elementLines(lines)]).toEqual([['a', [0]], ['c', [4]]]);
  });
  it('finds what can be folded', () => {
    expect([...foldable(['<a>', '  <b>', '    <c/>', '  </b>', '  <d/>', '</a>'])].sort()).toEqual([[0, 4], [1, 2]]);
  });
});
