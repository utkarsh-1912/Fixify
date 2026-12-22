import { describe, it, expect } from 'vitest';
import { getTagValue, extractTimestamp } from '@/lib/fixParser';

const message = (delim) =>
  ['8=FIX.4.4', '35=8', '55=AAPL', '49=BANKA', '58=PARTIAL ACK', '155=X', '10=000'].join(delim);

describe('getTagValue', () => {
  // Regression: the delimiter pattern was reused as a character class, so "A", "^" and "|" ended a value.
  it.each([
    ['pipe', '|', '|'],
    ['pipe, no delimiter given', '|', undefined],
    ['pipe, Auto', '|', 'Auto'],
    ['SOH', '\x01', 'SOH'],
    ['SOH, Auto', '\x01', 'Auto'],
    ['caret-A', '^A', 'SOH'],
    ['caret-A, Auto', '^A', 'Auto'],
    ['semicolon', ';', ';'],
    ['multi-character', '<>', '<>'],
  ])('returns whole values with %s', (_name, delim, option) => {
    const line = message(delim);
    expect(getTagValue(line, '55', option)).toBe('AAPL');
    expect(getTagValue(line, '49', option)).toBe('BANKA');
    expect(getTagValue(line, '58', option)).toBe('PARTIAL ACK');
    expect(getTagValue(line, '10', option)).toBe('000');
  });

  it('matches whole tags only, and returns an empty string for missing or empty ones', () => {
    expect(getTagValue('8=FIX.4.4|155=X|10=1', '55', '|')).toBe('');
    expect(getTagValue('8=FIX.4.4|55=|10=1', '55', '|')).toBe('');
    expect(getTagValue('8=FIX.4.4\x0155=\x0110=1', '55', 'SOH')).toBe('');
  });
});

describe('extractTimestamp', () => {
  const iso = (line) => extractTimestamp(line, '|').toISOString();

  it('keeps milliseconds from SendingTime (52), which sort order depends on', () => {
    expect(iso('35=D|52=20260101-10:00:00.789|')).toBe('2026-01-01T10:00:00.789Z');
    expect(iso('35=D|52=20260101-10:00:00|')).toBe('2026-01-01T10:00:00.000Z');
  });

  it('reads fractions of any length as fractions, not as a millisecond count', () => {
    expect(iso('52=20260101-10:00:00.5|')).toBe('2026-01-01T10:00:00.500Z');
    expect(iso('52=20260101-10:00:00.123456|')).toBe('2026-01-01T10:00:00.123Z');
    expect(iso('90052=20260101-100000.123456|')).toBe('2026-01-01T10:00:00.123Z');
  });

  it('prefers 90052, then 52, then a log prefix, then the epoch', () => {
    expect(iso('90052=20260101-110000.001|52=20260101-10:00:00.002|')).toBe('2026-01-01T11:00:00.001Z');
    expect(iso('[20260101-09:00:00.250] 35=D|')).toBe('2026-01-01T09:00:00.250Z');
    expect(iso('35=D|')).toBe('1970-01-01T00:00:00.000Z');
  });
});
