import { describe, expect, it } from 'vitest';
import { AUDIT_RULES, DEMO_LOGS, getGradeInfo, runAuditEngine } from '@/lib/securityAudit';

const all = Object.fromEntries(AUDIT_RULES.map((r) => [r.id, true]));

describe('the security audit', () => {
  it('finds the problems planted in the sample', () => {
    const { messages, findings, score } = runAuditEngine(DEMO_LOGS, all);
    expect(messages).toHaveLength(6);
    expect(findings).toHaveLength(9);
    expect(findings.filter((f) => f.severity === 'Critical')).toHaveLength(2);
    expect(score).toBe(12);
    expect(messages.flatMap((m) => m.findings)).toHaveLength(9);
  });
  it('only runs the checks that are on', () => {
    expect(runAuditEngine(DEMO_LOGS, {}).findings).toEqual([]);
    const some = runAuditEngine(DEMO_LOGS, { credentials: true }).findings;
    expect(new Set(some.map((f) => f.category))).toEqual(new Set(['Leakage']));
  });
  it('adds exchange rules on request, and grades by score', () => {
    expect(runAuditEngine(DEMO_LOGS, {}, true, 'ice').findings.every((f) => f.category.includes('ICE'))).toBe(true);
    expect([95, 85, 75, 65, 12].map((s) => getGradeInfo(s).grade)).toEqual(['A', 'B', 'C', 'D', 'F']);
  });
  it('accepts text without messages', () => {
    expect(runAuditEngine('', all)).toEqual({ messages: [], findings: [], score: 100 });
    expect(runAuditEngine('hello', all).messages).toEqual([]);
  });
});
