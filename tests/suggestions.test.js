import { describe, it, expect } from 'vitest';
import { SUBJECTS, suggestQuestions } from '@/lib/aura/suggestions';

describe('suggestQuestions', () => {
  it('follows what was asked, and has something for every subject', () => {
    expect(suggestQuestions('history', ['what is tag 150?', 'why was my order rejected'])[0].query).toBe('what are the allowed enum values for tag 150?');
    expect(suggestQuestions('history', ['hello'])).toHaveLength(4);
    for (const [id] of SUBJECTS) expect(suggestQuestions(id).length).toBeGreaterThan(2);
  });
  it('names the tags of the loaded dictionary', () => {
    expect(suggestQuestions('dialect', [], { fields: [{ tag: 5001, name: 'DeskCode' }] })[0]).toEqual({ label: 'What DeskCode (5001) is', query: 'what is tag 5001 in my custom dialect?' });
  });
});
