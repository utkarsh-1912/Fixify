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

/** Indents XML that parses; throws with the parser's reason when it does not. */
export function formatStrict(raw) {
  const { text } = cleanXml(raw);
  const doc = parse(text.trim());
  const out = [];
  const declaration = text.trim().match(/^<\?xml[^>]*\?>/);
  if (declaration) out.push(declaration[0]);
  const write = (node, depth) => {
    const pad = '  '.repeat(depth);
    const children = [...Array.from(node.childNodes || [])];
    if (node.nodeType === 1) {
      const open = `${pad}<${node.nodeName}${Array.from(node.attributes).map((a) => ` ${a.name}="${escapeAttr(a.value)}"`).join('')}`;
      if (!children.length) out.push(`${open} />`);
      else if (children.length === 1 && children[0].nodeType === 3) out.push(`${open}>${escapeText(children[0].nodeValue.trim())}</${node.nodeName}>`);
      else { out.push(`${open}>`); children.forEach((c) => write(c, depth + 1)); out.push(`${pad}</${node.nodeName}>`); }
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
export function formatLoose(raw) {
  let depth = 0;
  const out = [];
  for (const part of cleanXml(raw).text.replace(/>\s*</g, '>\n<').split('\n')) {
    const line = part.trim();
    if (!line) continue;
    const closing = /^<\/.+?>$/.test(line);
    if (closing) depth = Math.max(0, depth - 1);
    out.push('  '.repeat(depth) + line);
    if (/^<[^!?/][^>]*?>$/.test(line) && !/\/>$/.test(line)) depth += 1;
  }
  return out.join('\n');
}

export const minifyXml = (raw) => cleanXml(raw).text.replace(/>\s*</g, '><').trim();

/** What is wrong with a document: { kind, errors, warnings }. Element names are compared without case or prefix. */
export function checkXml(raw) {
  const errors = [];
  const warnings = [];
  let doc;
  try { doc = parse(cleanXml(raw).text.trim()); } catch (e) { return { kind: 'broken', errors: [e.message], warnings }; }
  const all = Array.from(doc.getElementsByTagName('*'));
  const nameOf = (el) => (el.localName || el.nodeName).toLowerCase();
  const attr = (el, name) => Array.from(el.attributes).find((a) => a.name.toLowerCase() === name.toLowerCase())?.value || '';
  const within = (el, name) => all.filter((x) => { if (nameOf(x) !== name) return false; for (let p = x; p; p = p.parentNode) if (p === el) return true; return false; });
  const twice = (values, say) => new Set(values.filter((v, i) => v && values.indexOf(v) !== i)).forEach((v) => say(v));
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
        if (!name) errors.push(`${where}: parameter ${i + 1} has no name.`);
        if (tags[i] && !number(tags[i])) errors.push(`${where}: parameter "${name || i + 1}" has the tag "${tags[i]}", which is not a number.`);
      });
      twice(names, (n) => errors.push(`${where}: the parameter "${n}" is there twice.`));
      twice(tags, (t) => warnings.push(`${where}: tag ${t} is used by more than one parameter.`));
      const ids = controls.map((c) => attr(c, 'ID'));
      ids.forEach((id, i) => {
        if (!id) errors.push(`${where}: control ${i + 1} has no ID.`);
        const ref = attr(controls[i], 'parameterRef');
        if (ref && !names.includes(ref)) errors.push(`${where}: control "${id || i + 1}" points to the parameter "${ref}", which does not exist.`);
      });
      twice(ids, (id) => errors.push(`${where}: the control ID "${id}" is there twice.`));
    });
    return { kind: 'FIXatdl strategies', errors, warnings };
  }
  if (root === 'fix' || all.some((el) => nameOf(el) === 'fields')) {
    if (!all.some((el) => nameOf(el) === 'fields')) errors.push('There is no <fields> section in it.');
    const fields = all.filter((el) => nameOf(el) === 'field' && el.parentNode && nameOf(el.parentNode) === 'fields');
    const numbers = fields.map((f) => attr(f, 'number'));
    const names = fields.map((f) => attr(f, 'name'));
    fields.forEach((f, i) => {
      if (!numbers[i]) errors.push(`Field "${names[i] || i + 1}" has no number.`);
      else if (!number(numbers[i])) errors.push(`Field "${names[i] || i + 1}" has the number "${numbers[i]}", which is not a tag.`);
      if (!names[i]) errors.push(`Field ${numbers[i] || i + 1} has no name.`);
      if (!attr(f, 'type')) warnings.push(`Field "${names[i] || numbers[i] || i + 1}" has no type.`);
    });
    twice(numbers, (n) => errors.push(`Tag ${n} is defined twice.`));
    twice(names, (n) => errors.push(`The name "${n}" is used twice.`));
    return { kind: 'QuickFIX dictionary', errors, warnings };
  }
  return { kind: 'XML', errors, warnings };
}
