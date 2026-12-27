// Reads FIXatdl 1.1 and 1.2 strategies, applies their rules and builds the FIX fields of an order. No React here.

function parseEditElement(el) {
  if (!el) return null;
  const ga = (node, ...names) => {
    for (const n of names) { const v = node.getAttribute(n); if (v !== null) return v; }
    return '';
  };

  const logicOp = ga(el, 'logicOperator');
  const childEdits = Array.from(el.children).filter(c => c.localName === 'Edit');

  return {
    field: ga(el, 'field'),
    operator: ga(el, 'operator'),
    value: ga(el, 'value'),
    field2: ga(el, 'field2'),
    logicOperator: logicOp || (childEdits.length > 0 ? 'AND' : ''),
    edits: childEdits.map(parseEditElement).filter(Boolean),
  };
}

export function parseATDL(xmlString) {
  if (!xmlString.trim()) return { strategies: [], errors: [], version: '' };
  let doc;
  try {
    const parser = new DOMParser();
    doc = parser.parseFromString(xmlString, 'application/xml');
    const pe = doc.querySelector('parsererror');
    if (pe) return { strategies: [], errors: ['XML Parse Error: ' + pe.textContent.slice(0, 300)], version: '' };
  } catch (e) { return { strategies: [], errors: ['Parse failed: ' + e.message], version: '' }; }

  // Detect FIXatdl version from namespace
  const rootNS = doc.documentElement ? (doc.documentElement.getAttribute('xmlns') || '') : '';
  const version = rootNS.includes('1-2') ? '1.2' : rootNS.includes('1-1') ? '1.1' : '1.x';
  const strategyIdentifierTag = doc.documentElement ? (doc.documentElement.getAttribute('strategyIdentifierTag') || '7620') : '7620';

  const findAll = (parent, localName) => {
    const r = [];
    const walk = n => {
      if (!n || n.nodeType !== 1) return;
      if (n.localName === localName) r.push(n);
      Array.from(n.children).forEach(walk);
    };
    Array.from(parent.children).forEach(walk);
    return r;
  };
  const ga = (el, ...names) => {
    for (const n of names) { const v = el.getAttribute(n); if (v !== null) return v; }
    return '';
  };

  const strategies = [];
  const warnings = [];
  let ses = findAll(doc.documentElement, 'Strategy');
  if (ses.length === 0 && doc.documentElement.localName === 'Strategy') ses = [doc.documentElement];

  for (const s of ses) {
    let regionsVal = ga(s, 'regions', 'Regions');
    if (!regionsVal) {
      const regionsEl = findAll(s, 'Regions')[0];
      if (regionsEl) {
        regionsVal = findAll(regionsEl, 'Region')
          .filter(r => (r.getAttribute('inclusion') || 'Include') !== 'Exclude')
          .map(r => r.getAttribute('name'))
          .filter(Boolean)
          .join(' ');
      }
    }

    let securityTypesVal = ga(s, 'securityTypes', 'SecurityTypes');
    if (!securityTypesVal) {
      const secTypesEl = findAll(s, 'SecurityTypes')[0];
      if (secTypesEl) {
        securityTypesVal = findAll(secTypesEl, 'SecurityType')
          .filter(st => (st.getAttribute('inclusion') || 'Include') !== 'Exclude')
          .map(st => st.getAttribute('name'))
          .filter(Boolean)
          .join(' ');
      }
    }

    const strat = {
      name: ga(s, 'name', 'Name'),
      version: ga(s, 'version', 'Version'),
      providerID: ga(s, 'providerID', 'ProviderID'),
      uiRep: ga(s, 'uiRep', 'UIRep') || ga(s, 'name', 'Name'),
      regions: regionsVal,
      securityTypes: securityTypesVal,
      description: '',
      parameters: [],
      groups: [],
      validationRules: [],
      subStrategies: [],
    };
    const descEl = findAll(s, 'Description')[0];
    if (descEl) strat.description = descEl.textContent.trim();

    // Parse parameters
    for (const p of findAll(s, 'Parameter')) {
      const t = ga(p, 'xsi:type', 'type') || 'String_t';
      const param = {
        name: ga(p, 'name'),
        type: t,
        fixTag: ga(p, 'fixTag', 'tag'),
        required: ga(p, 'use') === 'required' || ga(p, 'required') === 'true',
        defaultValue: ga(p, 'defaultVal', 'default', 'initValue'),
        minValue: ga(p, 'minValue', 'min'),
        maxValue: ga(p, 'maxValue', 'max'),
        constValue: ga(p, 'constValue', 'const'),
        trueWireValue: ga(p, 'trueWireValue'),
        falseWireValue: ga(p, 'falseWireValue'),
        description: '',
        enumPairs: [],
      };
      const dp = findAll(p, 'Description')[0];
      if (dp) param.description = dp.textContent.trim();
      findAll(p, 'EnumPair').forEach(ep =>
        param.enumPairs.push({ enumID: ga(ep, 'enumID'), wireValue: ga(ep, 'wireValue'), uiRep: ga(ep, 'uiRep') || ga(ep, 'enumID') })
      );
      strat.parameters.push(param);
    }

    // Parse sub-strategies
    for (const sub of findAll(s, 'SubStrategy')) {
      const subStrat = {
        name: ga(sub, 'name', 'Name'),
        uiRep: ga(sub, 'uiRep', 'UIRep') || ga(sub, 'name', 'Name'),
        description: '',
      };
      const subDesc = findAll(sub, 'Description')[0];
      if (subDesc) subStrat.description = subDesc.textContent.trim();
      strat.subStrategies.push(subStrat);
    }

    // Parse StrategyEdits (validation rules)
    for (const se of findAll(s, 'StrategyEdit')) {
      const editEl = findAll(se, 'Edit')[0];
      if (editEl) {
        strat.validationRules.push({
          errorMessage: ga(se, 'errorMessage') || 'Validation failed',
          edit: parseEditElement(editEl),
        });
      }
    }

    // Capture Integration / flow notes for feature coverage
    if (findAll(s, 'Integration').length) warnings.push(`Integration specifications defined inside strategy '${strat.name}'`);
    if (findAll(s, 'Activation').length || findAll(s, 'Condition').length) {
      warnings.push(`Dynamic activations/conditions defined inside strategy '${strat.name}'`);
    }

    const le = findAll(s, 'StrategyLayout')[0];
    strat.groups = le
      ? parseLayoutGroups(le, strat.parameters, findAll, ga, warnings)
      : [{
          label: 'Parameters', orientation: 'vertical', subGroups: [],
          collapsible: true, startCollapsed: false,
          controls: strat.parameters.map(p => ({
            id: p.name, paramRef: p.name, label: p.name,
            type: inferControlType(p.type, p.enumPairs),
            tooltip: p.description, initValue: p.defaultValue, param: p,
            stateRules: [],
            listItems: [],
          })),
        }];
    strategies.push(strat);
  }
  return { strategies, errors: [], warnings, version, strategyIdentifierTag };
}

function parseLayoutGroups(layoutEl, parameters = [], findAll, ga, warnings) {
  const proc = (el, depth = 0) => {
    const label = ga(el, 'title', 'label', 'name') || (depth === 0 ? 'Settings' : '');
    const collapsible = ga(el, 'collapsible') !== 'false';
    const startCollapsed = ga(el, 'collapsed') === 'true';
    const controls = [];
    const subGroups = [];
    for (const c of Array.from(el.children)) {
      if (c.localName === 'Control') {
        const pr = ga(c, 'parameterRef');
        const param = parameters.find(p => p.name === pr);
        const et = ga(c, 'xsi:type', 'type');
        const initPolicy = ga(c, 'initPolicy') || 'UseInitValue';

        // Parse list items
        const listItems = [];
        for (const child of Array.from(c.children)) {
          if (child.localName === 'ListItem') {
            listItems.push({
              enumID: ga(child, 'enumID'),
              uiRep: ga(child, 'uiRep') || ga(child, 'enumID'),
            });
          }
        }

        // Parse StateRule workflow rules
        const stateRules = [];
        for (const child of Array.from(c.children)) {
          if (child.localName === 'StateRule') {
            const editEl = findAll(child, 'Edit')[0];
            stateRules.push({
              enabled: ga(child, 'enabled') === 'true' ? true : ga(child, 'enabled') === 'false' ? false : undefined,
              visible: ga(child, 'visible') === 'true' ? true : ga(child, 'visible') === 'false' ? false : undefined,
              value: ga(child, 'value'),
              edit: editEl ? parseEditElement(editEl) : null,
            });
          }
        }

        controls.push({
          id: ga(c, 'ID', 'id') || pr,
          paramRef: pr,
          label: ga(c, 'label', 'Label') || pr || '',
          type: et ? mapCT(et) : (param ? inferControlType(param.type, param.enumPairs) : 'text'),
          initValue: initPolicy !== 'UseParamDef'
            ? (ga(c, 'initValue', 'defaultVal') || (param?.defaultValue || ''))
            : (param?.defaultValue || ''),
          tooltip: ga(c, 'tooltip', 'description') || (param?.description || ''),
          checkedValue: ga(c, 'checkedValue'),
          uncheckedValue: ga(c, 'uncheckedValue'),
          param,
          listItems,
          stateRules,
        });
      } else if (c.localName === 'StrategyPanel') {
        const n = proc(c, depth + 1);
        if (n) subGroups.push(n);
      }
    }
    return { label, orientation: ga(el, 'orientation') || 'vertical', controls, subGroups, collapsible, startCollapsed };
  };
  const groups = [];
  for (const c of Array.from(layoutEl.children)) {
    if (c.localName === 'StrategyPanel') groups.push(proc(c));
  }
  if (groups.length === 0) groups.push(proc(layoutEl));
  return groups;
}

function mapCT(t, paramName = '') {
  t = t.toLowerCase();
  if (t.includes('spinner'))     return 'spinner';
  if (t.includes('multiselect')) return 'multiselect';
  if (t.includes('hidden'))      return 'hidden';
  if (t.includes('monthyear'))   return 'monthyear';
  if (t.includes('localmktdate')) return 'date';
  if (t.includes('clock') || t.includes('time')) return 'time';
  if (t.includes('date'))        return 'date';
  if (t.includes('radiobutton') || t.includes('singleselectlist')) return 'radio';
  if (t.includes('checkbox'))    return 'checkbox';
  if (t.includes('dropdown') || t.includes('editablelist')) return 'select';
  if (t.includes('slider'))      return 'slider';
  return 'text';
}

function inferControlType(pt, ep, paramName = '') {
  if (ep && ep.length > 0) {
    if (/security|region|venue|type/i.test(paramName)) return 'select';
    return ep.length <= 4 ? 'radio' : 'select';
  }
  const t = (pt || '').toLowerCase();
  if (t.includes('bool'))        return 'checkbox';
  if (t.includes('utctimestamp') || (t.includes('time') && !t.includes('date'))) return 'time';
  if (t.includes('monthyear'))   return 'monthyear';
  if (t.includes('localmktdate') || t.includes('date')) return 'date';
  if (t.includes('multiplestringvalue') || t.includes('multiplecharvalue')) return 'multiselect';
  if (t.includes('float') || t.includes('price') || t.includes('qty') || t.includes('percent') || t.includes('int')) return 'spinner';
  return 'text';
}

export function isNumericParameter(param) {
  const t = (param?.type || '').toLowerCase();
  const n = (param?.name || '').toLowerCase();
  return /int|qty|quantity|price|percent|float|double|decimal/.test(t) || /qty|quantity|amount|price|percent/.test(n);
}

export function isIntegerParameter(param) {
  const t = (param?.type || '').toLowerCase();
  const n = (param?.name || '').toLowerCase();
  return /(^|\W)(int|qty|quantity)(\W|$)/.test(t) || /qty|quantity/.test(n);
}

function evaluateEdit(edit, values, isStateRule = false) {
  if (!edit) return true;
  const { field, operator, value, field2, logicOperator, edits } = edit;

  if (logicOperator) {
    const childEdits = edits || [];
    if (logicOperator === 'AND') {
      return childEdits.every(e => evaluateEdit(e, values, isStateRule));
    }
    if (logicOperator === 'OR') {
      return childEdits.some(e => evaluateEdit(e, values, isStateRule));
    }
    if (logicOperator === 'NOT') {
      return !evaluateEdit(childEdits[0], values, isStateRule);
    }
  }

  if (!field) return true;
  const val1 = values[field];
  const val2 = field2 ? values[field2] : value;

  const exists = val1 !== undefined && val1 !== '' && val1 !== null;
  if (operator === 'EX') return exists;
  if (operator === 'NX') return !exists;

  if (!exists) {
    // For state rules, if a field doesn't exist, comparisons fail (return false)
    // For validation rules, if optional field doesn't exist, we return true to pass validation
    return !isStateRule;
  }

  // Also check if field2 exists if field2 is specified
  if (field2) {
    const val2Exists = values[field2] !== undefined && values[field2] !== '' && values[field2] !== null;
    if (!val2Exists) {
      return !isStateRule;
    }
  }

  const v1 = parseFloat(val1);
  const v2 = parseFloat(val2);
  const isNumericComp = !isNaN(v1) && !isNaN(v2);

  switch (operator) {
    case 'EQ': return isNumericComp ? v1 === v2 : String(val1) === String(val2);
    case 'NE': return isNumericComp ? v1 !== v2 : String(val1) !== String(val2);
    case 'LT': return isNumericComp ? v1 < v2 : String(val1) < String(val2);
    case 'GT': return isNumericComp ? v1 > v2 : String(val1) > String(val2);
    case 'LE': return isNumericComp ? v1 <= v2 : String(val1) <= String(val2);
    case 'GE': return isNumericComp ? v1 >= v2 : String(val1) >= String(val2);
    default: return true;
  }
}

export function evaluateControlState(control, values) {
  let enabled = true;
  let visible = true;
  let overriddenValue = undefined;

  if (control.stateRules && control.stateRules.length > 0) {
    for (const rule of control.stateRules) {
      const match = evaluateEdit(rule.edit, values, true);
      if (match) {
        if (rule.enabled !== undefined) enabled = rule.enabled;
        if (rule.visible !== undefined) visible = rule.visible;
        if (rule.value) overriddenValue = rule.value === '{NULL}' ? '' : rule.value; // a rule without a value only shows or enables
      }
    }
  }

  return { enabled, visible, overriddenValue };
}

export function getEffectiveValues(strategy, rawValues) {
  if (!strategy) return rawValues;
  const effective = { ...rawValues };
  
  let changed = true;
  let iterations = 0;
  
  const walk = (g, currentValues) => {
    if (g.controls) {
      g.controls.forEach(c => {
        if (!c.paramRef) return;
        const { enabled, visible, overriddenValue } = evaluateControlState(c, currentValues);
        
        // If overridden, set to overridden value
        if (overriddenValue !== undefined) {
          const resolvedOverridden = getEnumID(c.param, overriddenValue);
          if (currentValues[c.paramRef] !== resolvedOverridden) {
            currentValues[c.paramRef] = resolvedOverridden;
            changed = true;
          }
        }
      });
    }
    if (g.subGroups) {
      g.subGroups.forEach(sg => walk(sg, currentValues));
    }
  };

  while (changed && iterations < 5) {
    changed = false;
    iterations++;
    if (strategy.groups) {
      strategy.groups.forEach(g => walk(g, effective));
    }
  }
  
  return effective;
}

export function getActiveParameters(strategy, values) {
  const activeSet = new Set();
  const walk = (g) => {
    if (g.controls) {
      g.controls.forEach(c => {
        if (c.paramRef) {
          const { visible, enabled } = evaluateControlState(c, values);
          if (visible && enabled) {
            activeSet.add(c.paramRef);
          }
        }
      });
    }
    if (g.subGroups) {
      g.subGroups.forEach(walk);
    }
  };
  if (strategy?.groups) {
    strategy.groups.forEach(walk);
  } else {
    if (strategy?.parameters) {
      strategy.parameters.forEach(p => activeSet.add(p.name));
    }
  }
  return activeSet;
}

function getEnumID(param, val) {
  if (!param || !param.enumPairs || param.enumPairs.length === 0) return val;
  const t = String(val);
  let f = param.enumPairs.find(e =>
    (e.enumID && e.enumID === t) ||
    (e.wireValue && e.wireValue === t) ||
    (e.uiRep && e.uiRep === t)
  );
  if (!f) {
    const tLower = t.toLowerCase();
    f = param.enumPairs.find(e =>
      (e.enumID && e.enumID.toLowerCase() === tLower) ||
      (e.wireValue && e.wireValue.toLowerCase() === tLower) ||
      (e.uiRep && e.uiRep.toLowerCase() === tLower)
    );
  }
  return f ? f.enumID : val;
}

export function getInitialValues(strategy) {
  const initialValues = {};
  if (strategy?.parameters) {
    strategy.parameters.forEach(p => {
      if (!p.constValue && p.defaultValue !== '') {
        initialValues[p.name] = getEnumID(p, p.defaultValue);
      }
    });
  }

  const walk = (g) => {
    if (g.controls) {
      g.controls.forEach(c => {
        if (c.paramRef) {
          const val = c.initValue !== undefined && c.initValue !== '' ? c.initValue : undefined;
          if (val !== undefined) {
            initialValues[c.paramRef] = getEnumID(c.param, val);
          }
        }
      });
    }
    if (g.subGroups) {
      g.subGroups.forEach(walk);
    }
  };

  if (strategy?.groups) {
    strategy.groups.forEach(walk);
  }
  return initialValues;
}

export function validateParameterValue(param, value) {
  if (!param) return '';
  const raw = String(value ?? '').trim();
  if (raw === '') return '';

  let valToValidate = raw;
  if (param.enumPairs && param.enumPairs.length > 0) {
    const f = param.enumPairs.find(e => e.enumID === raw || e.wireValue === raw || e.uiRep === raw);
    if (f) valToValidate = f.wireValue;
  }

  const minValue = param.minValue !== '' && param.minValue !== undefined ? parseFloat(param.minValue) : undefined;
  const maxValue = param.maxValue !== '' && param.maxValue !== undefined ? parseFloat(param.maxValue) : undefined;
  const numericField = minValue !== undefined || maxValue !== undefined || isNumericParameter(param);
  if (numericField) {
    if (!/^-?\d+(\.\d+)?$/.test(valToValidate)) return 'Must be a number';
    const num = Number(valToValidate);
    if (!Number.isFinite(num)) return 'Must be a number';
    const isInteger = isIntegerParameter(param);
    if (isInteger && !Number.isInteger(num)) return 'Must be an integer';
    if (minValue !== undefined && num < minValue) return 'Min: ' + param.minValue;
    if (maxValue !== undefined && num > maxValue) return 'Max: ' + param.maxValue;
    if (minValue === undefined && /qty|quantity/i.test(param.name) && num < 0) return 'Must be zero or positive';
  }
  return '';
}

export function buildFIX(strategy, values = {}, delimiter = '\u0001', selectedSubStrategy = '') {
  if (!strategy) return '';
  const parts = [];

  // Filter parameter visibility & enablement
  const visibleParams = new Set();
  const walk = (g) => {
    if (g.controls) {
      g.controls.forEach(c => {
        if (c.paramRef) {
          const { visible, enabled } = evaluateControlState(c, values);
          if (visible && enabled) {
            visibleParams.add(c.paramRef);
          }
        }
      });
    }
    if (g.subGroups) {
      g.subGroups.forEach(walk);
    }
  };

  if (strategy.groups) {
    strategy.groups.forEach(walk);
  } else {
    if (strategy.parameters) {
      strategy.parameters.forEach(p => visibleParams.add(p.name));
    }
  }

  for (const p of strategy.parameters || []) {
    if (p.constValue) { if (p.fixTag) parts.push(p.fixTag + '=' + p.constValue); continue; }
    if (!visibleParams.has(p.name)) continue;

    const v = values[p.name];
    if (v === undefined || v === '' || v === null) continue;

    const mapToken = (tok) => {
      const t = String(tok);
      if (p.enumPairs && p.enumPairs.length > 0) {
        let f = p.enumPairs.find(e =>
          (e.enumID && e.enumID === t) ||
          (e.wireValue && e.wireValue === t) ||
          (e.uiRep && e.uiRep === t)
        );
        if (!f) {
          const tLower = t.toLowerCase();
          f = p.enumPairs.find(e =>
            (e.enumID && e.enumID.toLowerCase() === tLower) ||
            (e.wireValue && e.wireValue.toLowerCase() === tLower) ||
            (e.uiRep && e.uiRep.toLowerCase() === tLower)
          );
        }
        return f ? (f.wireValue !== undefined && f.wireValue !== null ? f.wireValue : t) : t;
      }

      if (p.type && p.type.toLowerCase().includes('bool')) {
        const isTrue = tok === true || t === 'true' || t === 'Y' || t === '1' || t === 'yes' || t === 'on';
        return isTrue ? (p.trueWireValue || 'Y') : (p.falseWireValue || 'N');
      }

      return toWireTime(p, t);
    };

    let wv;
    const isMultiValue = p.type && (p.type.toLowerCase().includes('multiple') || p.type.toLowerCase().includes('multi'));
    if (p.enumPairs && p.enumPairs.length > 0) {
      if (Array.isArray(v)) {
        wv = v.map(mapToken).join(' ');
      } else if (isMultiValue && typeof v === 'string' && /\s/.test(v)) {
        wv = v.split(/\s+/).map(mapToken).join(' ');
      } else {
        wv = mapToken(v);
      }
    } else {
      wv = mapToken(v);
    }

    if (p.fixTag) parts.push(p.fixTag + '=' + wv);
  }

  if (selectedSubStrategy && !parts.some(p => p.startsWith('847='))) {
    parts.push('847=' + selectedSubStrategy);
  }

  return parts.join(delimiter);
}

const timeKind = (param) => {
  const t = (param?.type || '').toLowerCase();
  return t.includes('utctimestamp') || t.includes('tztimestamp') ? 'timestamp' : t.includes('date') ? 'date' : t.includes('timeonly') ? 'time' : null;
};

/** The form holds 09:30 and 2026-06-15; FIX wants 20260615-09:30:00, 09:30:00 and 20260615. */
export function toWireTime(param, text, today = new Date()) {
  const kind = timeKind(param);
  const seconds = /^\d\d:\d\d$/.test(text) ? `${text}:00` : text;
  if (kind === 'timestamp' && /^\d\d:\d\d:\d\d/.test(seconds)) return `${today.toISOString().slice(0, 10).replace(/-/g, '')}-${seconds}`;
  if (kind === 'time') return seconds;
  return kind === 'date' && /^\d{4}-\d\d-\d\d$/.test(text) ? text.replace(/-/g, '') : text;
}

function fromWireTime(param, text) {
  const kind = timeKind(param);
  if (kind === 'timestamp') return text.replace(/^\d{8}-/, '');
  return kind === 'date' && /^\d{8}$/.test(text) ? `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}` : text;
}

/** The tag=value pairs of a pasted message; values may hold spaces when the message has a separator. */
export function readPairs(text) {
  const separator = ['\u0001', '^A', '|', ';'].find((s) => text.includes(s)) || /\s+/;
  return text.trim().split(separator).map((part) => /^\s*(\d+)=([\s\S]*)$/.exec(part)).filter(Boolean).map((m) => [m[1], m[2].trim()]);
}

/** Form values from a message: { values, subStrategy }. Tags the strategy does not use are left out. */
export function valuesFromMessage(strategy, text) {
  const values = {};
  let subStrategy = null;
  for (const [tag, value] of readPairs(text)) {
    const param = strategy.parameters.find((p) => p.fixTag === tag);
    if (!param) { if (tag === '847') subStrategy = value; continue; }
    if (param.constValue) continue;
    if (param.enumPairs.length) values[param.name] = value.split(' ').map((v) => param.enumPairs.find((e) => e.wireValue === v || e.enumID === v)?.enumID ?? v).join(' ');
    else if (param.type.toLowerCase().includes('bool')) values[param.name] = value === (param.trueWireValue || 'Y') || ['Y', '1', 'true'].includes(value) ? param.trueWireValue || 'Y' : param.falseWireValue || 'N';
    else values[param.name] = fromWireTime(param, value);
  }
  return { values, subStrategy };
}

/** What stands in the way of sending: { fields: { name: text }, rules: [text] }. */
export function checkStrategy(strategy, values) {
  const active = getActiveParameters(strategy, values);
  const fields = {};
  for (const p of strategy.parameters) {
    if (p.constValue || !active.has(p.name)) continue;
    const empty = values[p.name] === undefined || values[p.name] === '' || values[p.name] === null;
    const problem = empty ? (p.required ? 'Required' : '') : validateParameterValue(p, values[p.name]);
    if (problem) fields[p.name] = problem;
  }
  return { fields, rules: strategy.validationRules.filter((r) => !evaluateEdit(r.edit, values)).map((r) => r.errorMessage) };
}

const HEADER = new Set(['8', '9', '10', '35', '34', '49', '56', '52']);
/** Which tags of a pasted message this strategy uses, has switched off at the moment, or does not know. */
export function tagCoverage(strategy, values, text) {
  const active = getActiveParameters(strategy, values);
  const result = { used: [], off: [], unknown: [] };
  for (const [tag, value] of readPairs(text)) {
    const param = strategy.parameters.find((p) => p.fixTag === tag);
    if (param) result[param.constValue || active.has(param.name) ? 'used' : 'off'].push({ tag, value, name: param.name });
    else if (!HEADER.has(tag) && tag !== '847') result.unknown.push({ tag, value });
  }
  return result;
}

export function evaluateEditTelemetry(edit, values) {
  if (!edit) return { passed: true, details: 'Empty edit' };
  const { field, operator, value, field2, logicOperator, edits } = edit;

  if (logicOperator) {
    const childEdits = edits || [];
    const childrenTelemetry = childEdits.map(e => evaluateEditTelemetry(e, values));
    
    let passed = true;
    if (logicOperator === 'AND') {
      passed = childrenTelemetry.every(c => c.passed);
    } else if (logicOperator === 'OR') {
      passed = childrenTelemetry.some(c => c.passed);
    } else if (logicOperator === 'NOT') {
      passed = childrenTelemetry[0] ? !childrenTelemetry[0].passed : true;
    }

    return {
      logicOperator,
      passed,
      edits: childrenTelemetry
    };
  }

  if (!field) return { passed: true, details: 'No field specified' };
  const val1 = values[field];
  const val2 = field2 ? values[field2] : value;

  const exists = val1 !== undefined && val1 !== '' && val1 !== null;
  if (operator === 'EX') {
    return { field, operator, val1, passed: exists };
  }
  if (operator === 'NX') {
    return { field, operator, val1, passed: !exists };
  }

  if (!exists) {
    return { field, operator, val1, passed: true, isSkipped: true };
  }

  const v1 = parseFloat(val1);
  const v2 = parseFloat(val2);
  const isNumericComp = !isNaN(v1) && !isNaN(v2);

  let passed = true;
  switch (operator) {
    case 'EQ': passed = isNumericComp ? v1 === v2 : String(val1) === String(val2); break;
    case 'NE': passed = isNumericComp ? v1 !== v2 : String(val1) !== String(val2); break;
    case 'LT': passed = isNumericComp ? v1 < v2 : String(val1) < String(val2); break;
    case 'GT': passed = isNumericComp ? v1 > v2 : String(val1) > String(val2); break;
    case 'LE': passed = isNumericComp ? v1 <= v2 : String(val1) <= String(val2); break;
    case 'GE': passed = isNumericComp ? v1 >= v2 : String(val1) >= String(val2); break;
    default: passed = true;
  }

  return {
    field,
    operator,
    val1,
    val2,
    passed
  };
}
