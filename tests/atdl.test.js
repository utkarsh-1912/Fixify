import { describe, expect, it } from 'vitest';
import { buildFIX, checkStrategy, getEffectiveValues, readPairs, tagCoverage, toWireTime, valuesFromMessage } from '@/lib/atdl';

const param = (name, type, fixTag, more = {}) => ({ name, type, fixTag, required: false, defaultValue: '', minValue: '', maxValue: '', constValue: '', trueWireValue: '', falseWireValue: '', enumPairs: [], ...more });
const strategy = (parameters, rules = {}, validationRules = []) => ({
  parameters, validationRules, groups: [{ subGroups: [{ subGroups: [], controls: parameters.map((p) => ({ paramRef: p.name, param: p, stateRules: rules[p.name] || [] })) }], controls: [] }],
});
const is = (field, value) => ({ field, operator: 'EQ', value, field2: '', logicOperator: '', edits: [] });

describe('atdl', () => {
  it('writes times and dates the way FIX wants them, and reads them back', () => {
    const day = new Date('2026-06-15T12:00:00Z');
    expect(toWireTime(param('S', 'UTCTimestamp_t'), '09:30', day)).toBe('20260615-09:30:00');
    expect(toWireTime(param('S', 'UTCTimeOnly_t'), '09:30:05', day)).toBe('09:30:05');
    expect(toWireTime(param('S', 'LocalMktDate_t'), '2026-06-15', day)).toBe('20260615');
    expect(toWireTime(param('S', 'String_t'), '09:30', day)).toBe('09:30');
    const s = strategy([param('Start', 'UTCTimestamp_t', '7602'), param('Day', 'LocalMktDate_t', '7700')]);
    expect(valuesFromMessage(s, '7602=20260615-09:30:00|7700=20260615|').values).toEqual({ Start: '09:30:00', Day: '2026-06-15' });
  });

  it('keeps what was entered when a rule only enables a field', () => {
    const s = strategy([param('Type', 'String_t', '1'), param('Limit', 'Price_t', '2')], { Limit: [{ enabled: true, value: '', edit: is('Type', 'L') }] });
    expect(getEffectiveValues(s, { Type: 'L', Limit: '5' })).toEqual({ Type: 'L', Limit: '5' });
    const clears = strategy([param('Type', 'String_t', '1'), param('Limit', 'Price_t', '2')], { Limit: [{ value: '{NULL}', edit: is('Type', 'M') }] });
    expect(getEffectiveValues(clears, { Type: 'M', Limit: '5' }).Limit).toBe('');
  });

  it('reads messages with any separator, and values with spaces', () => {
    expect(readPairs('58=two words|59=0')).toEqual([['58', 'two words'], ['59', '0']]);
    expect(readPairs('58=a^A59=0^A')).toEqual([['58', 'a'], ['59', '0']]);
    expect(readPairs('58=a 59=0')).toEqual([['58', 'a'], ['59', '0']]);
  });

  it('turns choices into wire values and back', () => {
    const s = strategy([param('TIF', 'Int_t', '59', { enumPairs: [{ enumID: 'DAY', wireValue: '0', uiRep: 'Day' }] }), param('Dark', 'Boolean_t', '7620')]);
    expect(buildFIX(s, { TIF: 'DAY', Dark: 'N' }, '|', 'S1')).toBe('59=0|7620=N|847=S1');
    expect(valuesFromMessage(s, '59=0|7620=Y|847=S2')).toEqual({ values: { TIF: 'DAY', Dark: 'Y' }, subStrategy: 'S2' });
  });

  it('lists what is missing, wrong or against a rule, but not for fields that are off', () => {
    const s = strategy(
      [param('A', 'Int_t', '1', { required: true }), param('B', 'Int_t', '2', { maxValue: '10' }), param('C', 'Int_t', '3', { required: true })],
      { C: [{ enabled: false, value: '', edit: { field: 'A', operator: 'NX', edits: [] } }] }, [{ errorMessage: 'B must be 1', edit: is('B', '1') }],
    );
    expect(checkStrategy(s, { B: '11' })).toEqual({ fields: { A: 'Required', B: 'Max: 10' }, rules: ['B must be 1'] });
    expect(tagCoverage(s, {}, '1=5|3=6|9999=x|35=D')).toEqual({ used: [{ tag: '1', value: '5', name: 'A' }], off: [{ tag: '3', value: '6', name: 'C' }], unknown: [{ tag: '9999', value: 'x' }] });
  });
});
