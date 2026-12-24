import { expect, it } from 'vitest';
import { validateFIXMessage } from '@/lib/fixParser';
import { SAMPLE_LOG } from '@/lib/sampleLog';

it('the sample log is valid FIX, delimited so it can be read on screen', () => {
  const lines = SAMPLE_LOG.split('\n');
  expect(lines).toHaveLength(5);
  for (const line of lines) {
    expect(line).not.toContain('\x01');
    expect(validateFIXMessage(line, '|').errors).toEqual([]);
  }
});
