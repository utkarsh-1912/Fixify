import { describe, expect, it } from 'vitest';
import { answerQuestion } from '@/lib/aura/engine';
import { suggestQuestions } from '@/lib/aura/suggestions';
import { TOPICS } from '@/lib/aura/topics';
import { answerFromLog } from '@/lib/aura/logAnswers';
import { QUESTIONS, passes } from './auraQuestions';

describe('AURA answers in plain words', () => {
  for (const q of QUESTIONS) it(q[0], () => { const { answer } = answerQuestion(q[0]); expect(passes(q, answer), answer).toBe(true); });

  it('has an answer for every question it suggests', () => {
    const asked = [...new Set(TOPICS.flatMap((t) => t.related))];
    expect(asked.filter((q) => !answerQuestion(q).known)).toEqual([]);
  });

  it('understands a follow-up question', () => {
    expect(answerQuestion('what values can it have?', { previous: 'what is tag 59' }).answer).toMatch(/Fill or Kill/i);
    expect(answerQuestion('when is it required?', { previous: 'what is StopPx' }).answer).toMatch(/Stop limit/i);
  });

  it('tells whether an exchange is open', () => {
    const at = (iso) => answerQuestion('is the nyse open', { now: new Date(iso) }).answer;
    expect(at('2026-03-10T15:00:00Z')).toContain('in session now');
    expect(at('2026-03-14T15:00:00Z')).toContain('weekend closed now');
  });
});

describe('the assistant page', () => {
  it('only suggests questions AURA can answer', () => {
    // Every subject, and what recent questions about sessions, orders and rejects lead to.
    const asked = [suggestQuestions('markets'), suggestQuestions('flow'), suggestQuestions('dialect'), suggestQuestions('history'), suggestQuestions('history', ['logon']), suggestQuestions('history', ['order 38']), suggestQuestions('history', ['reject'])]
      .flat().map((q) => q.query).filter((q) => !q.startsWith('8=FIX'));
    expect(asked.length).toBeGreaterThan(15);
    expect(asked.filter((q) => !answerQuestion(q).known)).toEqual([]);
  });
});

describe('AURA on the loaded log', () => {
  const msg = (body) => `8=FIX.4.4|9=1|${body}|10=000|`;
  const log = [
    msg('35=A|49=ME|56=BRK|34=1|52=20260105-09:00:00.000|108=30'),
    msg('35=D|49=ME|56=BRK|34=2|52=20260105-09:00:01.000|11=ORD1|55=AAPL|54=1|38=100'),
    msg('35=8|49=BRK|56=ME|34=1|52=20260105-09:00:02.000|37=X9|11=ORD1|39=0|150=0'),
    msg('35=8|49=BRK|56=ME|34=4|52=20260105-09:00:03.000|37=X9|11=ORD1|39=2|150=F|32=100|31=10.5'),
    msg('35=8|49=BRK|56=ME|34=5|52=20260105-09:00:04.000|37=X10|11=ORD2|39=8|150=8|103=6|58=Dup id'),
    'plain text line',
  ].join('\n');
  const ask = (q, text = log) => answerFromLog(q, text)?.answer;

  it('leaves other questions alone', () => {
    expect(ask('what is tag 35')).toBeUndefined();
    expect(ask('how do I cancel an order')).toBeUndefined();
    expect(ask('order type 2')).toBeUndefined();
  });
  it('counts, rejects, gaps and one order', () => {
    expect(ask('Summarize my log')).toMatch(/5 messages[\s\S]*1 new order/);
    expect(ask('Any rejects in my log?')).toMatch(/1 reject[\s\S]*103=6[\s\S]*Dup id[\s\S]*Line 5/);
    expect(ask('Any sequence gaps in my log?')).toMatch(/BRK → ME[\s\S]*2 to 3 are missing/);
    expect(ask('what happened to order ORD1')).toMatch(/3 messages[\s\S]*Filled, 100 at 10.5/);
    expect(ask('Any rejects in my log?', log.replaceAll('|', '\x01'))).toMatch(/103=6/);
    expect(ask('Any rejects in my log?', '')).toMatch(/No log is loaded/);
  });
});
