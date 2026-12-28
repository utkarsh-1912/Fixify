// Formatting and checking XML, with extra checks for QuickFIX dictionaries and FIXatdl strategies.

const CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g; // not allowed in XML
const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s) => escapeText(s).replace(/"/g, '&quot;');

/** Replaces characters XML does not allow: SOH becomes |, others their code. */
export function cleanXml(raw) {
  let separators = 0;
  let others = 0;
  const text = String(raw || '').replace(CONTROL, (c) => {
    if (c === '\x01') { separators += 1; return '|'; }
    others += 1;
    return `[0x${c.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()}]`;
  });
  return { text, separators, others };
}

function parse(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const problem = doc?.getElementsByTagName('parsererror')[0];
  if (problem) throw new Error(problem.textContent.trim().split('\n').slice(0, 3).join(' '));
  if (!doc?.documentElement) throw new Error('There is no XML element in it.');
  return doc;
}

const ATTRIBUTES = /^(<[\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')){2,})(\s*\/?>)/;
/** Puts the attributes of a tag on lines of their own, when it has more than one. */
const wrapTag = (line, pad, indent) => line.replace(ATTRIBUTES, (_, open, attributes, end) =>
  [open, ...attributes.match(/[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*')/g).map((a) => pad + indent + a)].join('\n') + end.trim());

/** Indents XML that parses; throws with the parser's reason when it does not. */
export function formatStrict(raw, { indent = '  ', wrap = false } = {}) {
  const { text } = cleanXml(raw);
  const doc = parse(text.trim());
  const out = [];
  const declaration = text.trim().match(/^<\?xml[^>]*\?>/);
  if (declaration) out.push(declaration[0]);
  const write = (node, depth) => {
    const pad = indent.repeat(depth);
    const children = [...Array.from(node.childNodes || [])];
    if (node.nodeType === 1) {
      const tag = (end) => { const line = `<${node.nodeName}${Array.from(node.attributes).map((a) => ` ${a.name}="${escapeAttr(a.value)}"`).join('')}${end}`; return pad + (wrap ? wrapTag(line, pad, indent) : line); };
      if (!children.length) out.push(tag(' />'));
      else if (children.length === 1 && children[0].nodeType === 3) out.push(`${tag('>')}${escapeText(children[0].nodeValue.trim())}</${node.nodeName}>`);
      else { out.push(tag('>')); children.forEach((c) => write(c, depth + 1)); out.push(`${pad}</${node.nodeName}>`); }
    } else if (node.nodeType === 3) { if (node.nodeValue.trim()) out.push(pad + escapeText(node.nodeValue.trim())); }
    else if (node.nodeType === 8) out.push(`${pad}<!--${node.nodeValue}-->`);
    else if (node.nodeType === 4) out.push(`${pad}<![CDATA[${node.nodeValue}]]>`);
    else if (node.nodeType === 7 && node.nodeName !== 'xml') out.push(`${pad}<?${node.nodeName} ${node.nodeValue}?>`);
    else if (node.nodeType === 9) children.forEach((c) => write(c, depth));
  };
  write(doc, 0);
  return out.join('\n');
}

/** Indents by the look of the tags alone, so broken XML can still be read. */
export function formatLoose(raw, { indent = '  ', wrap = false } = {}) {
  let depth = 0;
  const out = [];
  let opened = ''; // the element the last line opened, if nothing came after it
  let begun = ''; // a tag that goes on over several lines
  const parts = cleanXml(raw).text.replace(/>\s*</g, '>\n<').split('\n');
  for (let i = 0; i < parts.length; i += 1) {
    let line = parts[i].trim();
    if (!line) continue;
    if (begun) line = `${begun} ${line}`;
    begun = '';
    if (/^<[\w:.-]+(\s[^>]*)?$/.test(line) && i + 1 < parts.length && !/^\s*</.test(parts[i + 1])) { begun = line; continue; }
    // Nothing between a tag and its closing tag: they stay on one line.
    if (opened && line.startsWith(`</${opened}`) && /^\s*>$/.test(line.slice(opened.length + 2))) { out[out.length - 1] += `</${opened}>`; depth -= 1; opened = ''; continue; }
    const closing = /^<\/.+?>$/.test(line);
    if (closing) depth = Math.max(0, depth - 1);
    const pad = indent.repeat(depth);
    out.push(pad + (wrap ? wrapTag(line, pad, indent) : line));
    opened = '';
    if (/^<[^!?/][^>]*?>$/.test(line) && !/\/>$/.test(line)) { depth += 1; opened = /^<([^\s>]+)/.exec(line)[1]; }
  }
  if (begun) out.push(indent.repeat(depth) + begun);
  return out.join('\n');
}

export const minifyXml = (raw) => cleanXml(raw).text.replace(/>\s*</g, '><').trim();

/** What is wrong with a document: { kind, errors, warnings, places }. `places` says which element a problem is about: its name, and how many of them come before it. Element names are compared without case or prefix. */
export function checkXml(raw) {
  const errors = [];
  const warnings = [];
  const places = new Map();
  let doc;
  try { doc = parse(cleanXml(raw).text.trim()); } catch (e) { return { kind: 'broken', errors: [e.message], warnings, places }; }
  const all = Array.from(doc.getElementsByTagName('*'));
  const counts = {};
  const order = new Map(all.map((el) => [el, { name: el.nodeName, before: (counts[el.nodeName] = (counts[el.nodeName] ?? -1) + 1) }]));
  const note = (list, text, el) => { list.push(text); if (el && !places.has(text)) places.set(text, order.get(el)); };
  const nameOf = (el) => (el.localName || el.nodeName).toLowerCase();
  const attr = (el, name) => Array.from(el.attributes).find((a) => a.name.toLowerCase() === name.toLowerCase())?.value || '';
  const within = (el, name) => all.filter((x) => { if (nameOf(x) !== name) return false; for (let p = x; p; p = p.parentNode) if (p === el) return true; return false; });
  const twice = (values, say) => {
    const again = new Map();
    values.forEach((v, i) => { if (v && !again.has(v) && values.indexOf(v) !== i) again.set(v, i); });
    again.forEach((i, v) => say(v, i));
  };
  const number = (v) => /^\d+$/.test(v) && Number(v) > 0;
  const root = nameOf(doc.documentElement);

  if (root === 'strategies' || all.some((el) => nameOf(el) === 'strategy')) {
    const strategies = all.filter((el) => nameOf(el) === 'strategy');
    if (!strategies.length) errors.push('There is no <Strategy> in it.');
    strategies.forEach((strategy, s) => {
      const where = `Strategy "${attr(strategy, 'name') || s + 1}"`;
      const parameters = within(strategy, 'parameter');
      const controls = within(strategy, 'control');
      const names = parameters.map((p) => attr(p, 'name'));
      const tags = parameters.map((p) => attr(p, 'fixTag') || attr(p, 'tag'));
      names.forEach((name, i) => {
        if (!name) note(errors, `${where}: parameter ${i + 1} has no name.`, parameters[i]);
        if (tags[i] && !number(tags[i])) note(errors, `${where}: parameter "${name || i + 1}" has the tag "${tags[i]}", which is not a number.`, parameters[i]);
      });
      twice(names, (n, i) => note(errors, `${where}: the parameter "${n}" is there twice.`, parameters[i]));
      twice(tags, (t, i) => note(warnings, `${where}: tag ${t} is used by more than one parameter.`, parameters[i]));
      const ids = controls.map((c) => attr(c, 'ID'));
      ids.forEach((id, i) => {
        if (!id) note(errors, `${where}: control ${i + 1} has no ID.`, controls[i]);
        const ref = attr(controls[i], 'parameterRef');
        if (ref && !names.includes(ref)) note(errors, `${where}: control "${id || i + 1}" points to the parameter "${ref}", which does not exist.`, controls[i]);
      });
      twice(ids, (id, i) => note(errors, `${where}: the control ID "${id}" is there twice.`, controls[i]));
    });
    return { kind: 'FIXatdl strategies', errors, warnings, places };
  }
  if (root === 'fix' || all.some((el) => nameOf(el) === 'fields')) {
    if (!all.some((el) => nameOf(el) === 'fields')) errors.push('There is no <fields> section in it.');
    const fields = all.filter((el) => nameOf(el) === 'field' && el.parentNode && nameOf(el.parentNode) === 'fields');
    const numbers = fields.map((f) => attr(f, 'number'));
    const names = fields.map((f) => attr(f, 'name'));
    fields.forEach((f, i) => {
      if (!numbers[i]) note(errors, `Field "${names[i] || i + 1}" has no number.`, f);
      else if (!number(numbers[i])) note(errors, `Field "${names[i] || i + 1}" has the number "${numbers[i]}", which is not a tag.`, f);
      if (!names[i]) note(errors, `Field ${numbers[i] || i + 1} has no name.`, f);
      else if (!/^[A-Za-z_]\w*$/.test(names[i])) note(warnings, `The name "${names[i]}" has spaces or symbols, so code generated from it will not work.`, f);
      if (!attr(f, 'type')) note(warnings, `Field "${names[i] || numbers[i] || i + 1}" has no type.`, f);
    });
    twice(numbers, (n, i) => note(errors, `Tag ${n} is defined twice.`, fields[i]));
    twice(names, (n, i) => note(errors, `The name "${n}" is used twice.`, fields[i]));
    return { kind: 'QuickFIX dictionary', errors, warnings, places };
  }
  return { kind: 'XML', errors, warnings, places };
}
