// How formatted XML is shown: what each piece of a line is, which lines can be folded, and where elements are.

const STEPS = [[/\s+/y, 'text'], [/[/?]?>/y, 'tag'], [/[\w:.-]+(?=\s*=)/y, 'name'], [/=/y, 'sign'], [/"[^"]*"/y, 'value'], [/'[^']*'/y, 'value'], [/[^\s>]/y, 'text']];
const UNTIL = { comment: '-->', cdata: ']]>', '"': '"', "'": "'" };

/** One line in pieces: { pieces: [{ kind, from, to }], state }. `state` is what the line before ended inside of. */
export function splitLine(text, state = 'text') {
  const pieces = [];
  const add = (kind, from, to) => { if (to > from) pieces.push({ kind, from, to }); return to; };
  let i = 0;
  while (i < text.length) {
    if (UNTIL[state]) {
      const end = text.indexOf(UNTIL[state], i);
      const quoted = state.length === 1;
      const kind = quoted ? 'value' : state === 'cdata' ? 'text' : 'comment';
      if (end < 0) { add(kind, i, text.length); return { pieces, state }; }
      i = add(kind, i, end + UNTIL[state].length);
      state = quoted ? 'tag' : 'text';
    } else if (state === 'text') {
      const start = text.indexOf('<', i);
      if (start < 0) { add('text', i, text.length); break; }
      i = add('text', i, start);
      if (text.startsWith('<!--', i)) state = 'comment';
      else if (text.startsWith('<![CDATA[', i)) state = 'cdata';
      else { i = add('tag', i, i + /^<[/?!]?[\w:.-]*/.exec(text.slice(i))[0].length); state = 'tag'; }
    } else {
      const quote = text[i];
      if ((quote === '"' || quote === "'") && text.indexOf(quote, i + 1) < 0) { add('value', i, text.length); return { pieces, state: quote }; }
      for (const [step, kind] of STEPS) {
        step.lastIndex = i;
        const found = step.exec(text);
        if (!found) continue;
        if (kind === 'tag') state = 'text';
        i = add(kind, i, i + found[0].length);
        break;
      }
    }
  }
  return { pieces, state };
}

/** Gives the pieces of line `i`. Lines are read once, from the top, and only as far as asked for. */
export function lineReader(lines) {
  const done = [];
  let state = 'text';
  return (i) => {
    while (done.length <= i && done.length < lines.length) {
      const line = splitLine(lines[done.length], state);
      done.push(line.pieces);
      state = line.state;
    }
    return done[i] ?? [];
  };
}

/** The lines that have more deeply indented lines below them: Map of line → last line inside. */
export function foldable(lines) {
  const ends = new Map();
  const open = []; // [line, indent]
  const close = (indent, at) => { while (open.length && open.at(-1)[1] >= indent) { const [line] = open.pop(); if (at - 1 > line) ends.set(line, at - 1); } };
  lines.forEach((text, i) => { const indent = text.length - text.trimStart().length; close(indent, i); open.push([i, indent]); });
  close(0, lines.length);
  return ends;
}

/** On which line each element starts: Map of name → lines, in order. */
export function elementLines(lines) {
  const found = new Map();
  const read = lineReader(lines);
  lines.forEach((text, i) => {
    for (const { kind, from, to } of read(i)) {
      const name = kind === 'tag' && /^<([\w:.-]+)$/.exec(text.slice(from, to))?.[1];
      if (name) { if (!found.has(name)) found.set(name, []); found.get(name).push(i); }
    }
  });
  return found;
}
