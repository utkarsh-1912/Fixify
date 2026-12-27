import { describe, expect, it } from 'vitest';
import { EMPTY_PLAN, TESTS, cleanPlan, parseRule, readCertificationLog, reportCsv, runPlan, runTest, sampleCertificationLog } from '@/lib/certification';
import { SCENARIOS, buildScenario } from '@/lib/messageScenarios';

const line = (from, seq, type, rest = '') => `8=FIX.4.4|9=0|35=${type}|34=${seq}|49=${from}|56=${from === 'C' ? 'B' : 'C'}|52=20260615-09:30:${String(seq).padStart(2, '0')}.000|${rest}${rest ? '|' : ''}10=000|`;
const log = (...lines) => readCertificationLog(lines.join('\n'));
const test = (id) => TESTS.find((t) => t.id === id);
const status = (id, l) => runTest(test(id), l).status;

describe('rules', () => {
  it('reads tags, lists, any value and alternatives', () => {
    expect(parseRule('35=D 40=1,2')).toEqual([[['35', ['D']], ['40', ['1', '2']]]]);
    expect(parseRule('35=4 or 43=Y')).toHaveLength(2);
    expect(parseRule('35=D|58=*')[0]).toHaveLength(2);
  });
  it('explains what is wrong', () => {
    expect(() => parseRule('')).toThrow(/at least one/);
    expect(() => parseRule('35=D price')).toThrow(/"price"/);
  });
});

describe('results', () => {
  it('the sample passes, fails and misses the tests it was made for', () => {
    const { rows, ...sum } = runPlan(EMPTY_PLAN, readCertificationLog(sampleCertificationLog()));
    const by = (s) => rows.filter((r) => r.required && r.status === s).map((r) => r.id);
    expect(by('fail')).toEqual(['replaced']);
    expect(by('missing')).toEqual(['resend', 'cancel-refused']);
    expect(sum.passed + sum.failed + sum.missing).toBe(sum.required);
    expect(rows.find((r) => r.id === 'cancelled').note).toBe('Answered in 50 ms');
  });
  it.each([['fill', 'fill'], ['cancel', 'cancelled'], ['replace', 'replaced'], ['reject', 'rejected'], ['too-late', 'cancel-refused'], ['session', 'logon'], ['session', 'logout'], ['session', 'test-request']])('the generator\'s "%s" scenario passes "%s"', (scenario, id) => {
    expect(SCENARIOS.some((s) => s.id === scenario)).toBe(true);
    for (const version of ['FIX.4.2', 'FIX.4.4']) {
      const l = readCertificationLog(buildScenario(scenario, { version }).map((m) => m.message).join('\n'));
      expect(status(id, l)).toBe('pass');
      expect(status('wire', l)).toBe('pass');
    }
  });
  it('an answer must belong to the request, come later and come from the other side', () => {
    expect(status('test-request', log(line('C', 1, '1', '112=A'), line('B', 1, '0', '112=B')))).toBe('fail');
    expect(status('test-request', log(line('B', 1, '0', '112=A'), line('C', 2, '1', '112=A')))).toBe('fail');
    expect(status('test-request', log(line('C', 1, '1', '112=A'), line('C', 2, '0', '112=A')))).toBe('fail');
    expect(status('logon', log(line('C', 1, 'A')))).toBe('fail');
  });
  it('a stop order that is rejected fails, and says how it was answered', () => {
    const r = runTest(test('stop'), log(line('C', 1, 'D', '11=1|40=3'), line('B', 1, '8', '11=1|37=X|150=8|39=8')));
    expect(r).toMatchObject({ status: 'fail' });
    expect(r.note).toMatch(/^Answered with .*Rejected/i);
  });
  it('a reject that names the message counts as its answer', () => {
    const r = runTest(test('accepted'), log(line('C', 7, 'D', '11=1'), line('B', 8, '3', '45=7|58=No')));
    expect(r.status).toBe('fail');
    expect(r.reply.tags[35]).toBe('3');
  });
  it('an accepted cancel does not fail the test for a refused one', () => {
    const l = log(line('C', 1, 'F', '11=2|41=1'), line('B', 1, '8', '11=2|41=1|37=X|150=4|39=4'));
    expect(status('cancelled', l)).toBe('pass');
    expect(status('cancel-refused', l)).toBe('missing');
    expect(status('cancel-refused', log(line('C', 1, 'F', '11=2|41=1')))).toBe('fail');
  });
  it('a gap passes once its first message was sent again', () => {
    const gap = [line('C', 1, '0'), line('C', 3, '0')];
    expect(status('gaps', log(...gap))).toBe('fail');
    expect(status('gaps', log(...gap, line('C', 2, '0', '43=Y')))).toBe('pass');
  });
  it('finds wrong checksums and rejects', () => {
    const l = log(line('C', 1, '0'), line('B', 1, '3', '45=1|58=Bad tag'));
    expect(status('wire', l)).toBe('fail');
    expect(runTest(test('rejects'), l).note).toContain('Bad tag');
  });
  it('an empty log has nothing to show', () => {
    expect(status('accepted', log('hello'))).toBe('missing');
  });
  it('runs a test of your own', () => {
    const plan = { ...EMPTY_PLAN, custom: [{ id: 'own-1', label: 'Quote', send: '35=R', expect: '35=S 117=*' }] };
    const l = log(line('C', 1, 'R', '131=Q'), line('B', 1, 'S', '131=Q|117=7'));
    expect(runPlan(plan, l).rows[0]).toMatchObject({ id: 'own-1', required: true, status: 'pass' });
  });
});

describe('plans and reports', () => {
  it('keeps only what belongs in a plan', () => {
    const plan = cleanPlan({ name: 'Broker X', required: { stop: true, nonsense: true, limit: 'yes' }, custom: [{ id: 'a', label: 'Good', send: '35=D' }, { id: 'b', label: 'Bad', send: 'x' }, { id: 'logon', label: 'Taken', send: '35=A' }, null] });
    expect(plan).toEqual({ name: 'Broker X', required: { stop: true }, custom: [{ id: 'a', label: 'Good', send: '35=D', expect: '' }] });
    for (const bad of [null, [], 'x', { tasks: [] }]) expect(() => cleanPlan(bad)).toThrow(/not a certification plan/);
  });
  it('writes a report without spreadsheet formulas', () => {
    const plan = { ...EMPTY_PLAN, custom: [{ id: 'own-1', label: '=HYPERLINK("x")', send: '35=D', expect: '' }] };
    const csv = reportCsv(runPlan(plan, readCertificationLog(sampleCertificationLog())));
    expect(csv.split('\r\n')).toHaveLength(TESTS.length + 2);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
  it('is quick on 60,000 messages', () => {
    const lines = Array.from({ length: 30000 }, (_, i) => [line('C', i + 1, 'D', `11=${i}|40=2`), line('B', i + 1, '8', `11=${i}|37=X${i}|150=0|39=0`)]).flat();
    const start = Date.now();
    runPlan(EMPTY_PLAN, log(...lines));
    expect(Date.now() - start).toBeLessThan(15000);
  }, 30000);
});
