import { describe, expect, it } from 'vitest';
import { EXCHANGE_KNOWLEDGEBASE, MARKETS, MICS, TIMEZONE_OPTIONS, formatCountdown, formatHourDecimal, getMarketHolidays, getMarketStatus, sessionsOn, upcomingHolidays, upcomingShortDays } from '@/lib/marketHours';

const market = (id) => MARKETS.find((m) => m.id === id);
const at = (id, iso) => getMarketStatus(market(id), new Date(iso));

describe('exchange status', () => {
  // Tokyo keeps the same offset all year, so these do not depend on the day the tests run.
  it('is open during the regular session and says when it closes', () => {
    const open = at('tse', '2026-11-11T01:00:00Z'); // Wednesday 10:00 in Tokyo
    expect(open.status).toBe('regular');
    expect(open.nextEventLabel).toBe('Closes in');
  });
  it('is closed at night, at weekends and on holidays', () => {
    expect(at('tse', '2026-11-11T14:00:00Z').status).toBe('closed');
    expect(at('tse', '2026-11-14T01:00:00Z').status).toBe('weekend');
    expect(at('tse', '2026-01-01T01:00:00Z')).toMatchObject({ status: 'holiday', holidayName: "New Year's Day" });
  });
  it('has 2027 holidays for every exchange, all on days it would trade', () => {
    for (const m of MARKETS) {
      const dates = Object.keys(getMarketHolidays(m.id, 2027));
      expect(dates.length, m.id).toBeGreaterThan(0);
      for (const d of dates) {
        const date = new Date(`2027-${d}T00:00:00Z`);
        expect(date.toISOString().slice(5, 10), `${m.id} ${d}`).toBe(d);
        expect(m.weekendDays, `${m.id} ${d}`).not.toContain(date.getUTCDay());
      }
    }
  });
  it('uses the dates of the right year', () => {
    expect(at('nyse', '2027-07-05T15:00:00Z')).toMatchObject({ status: 'holiday', holidayName: 'Independence Day (observed)' });
    expect(at('tse', '2027-01-12T01:00:00Z').status).toBe('regular'); // a holiday in 2026 only
    expect(at('dfm', '2027-01-01T08:00:00Z').status).toBe('holiday');
    expect(at('dfm', '2027-01-03T08:00:00Z').status).toBe('weekend');
    expect(getMarketHolidays('nyse', 2028)).toEqual({});
  });
  it('lists the next holidays across the turn of the year', () => {
    expect(upcomingHolidays(market('nyse'), new Date('2026-12-28T12:00:00Z'), 2)).toEqual([{ date: '2027-01-01', name: "New Year's Day" }, { date: '2027-01-18', name: 'Martin Luther King Jr. Day' }]);
    expect(upcomingHolidays(market('lse'), new Date('2027-12-29T12:00:00Z'))).toEqual([]);
  });
  it('closes early on shorter days', () => {
    // Hong Kong and Singapore keep the same offset all year.
    expect(at('hkex', '2027-12-24T03:30:00Z')).toMatchObject({ status: 'regular', shortDay: { name: 'Christmas Eve' } });
    expect(Math.round(at('hkex', '2027-12-24T03:30:00Z').nextEventMin)).toBe(30);
    expect(at('hkex', '2027-12-24T05:00:00Z').status).toBe('closed');
    expect(at('hkex', '2027-12-23T05:00:00Z')).toMatchObject({ status: 'regular', shortDay: null });
    expect(sessionsOn(market('nyse'), '2027-11-26').sessions).toMatchObject({ regular: { start: 9.5, end: 13 }, postMarket: { start: 13, end: 17 } });
    expect(sessionsOn(market('nyse'), '2028-11-24').shortDay).toBeNull();
  });
  it('opens late on Ash Wednesday in Brazil, and counts down to it the evening before', () => {
    expect(at('b3', '2027-02-10T14:00:00Z').status).toBe('closed'); // 11:00
    expect(at('b3', '2027-02-10T17:00:00Z').status).toBe('regular');
    expect(Math.round(at('b3', '2027-02-10T22:00:00Z').nextEventMin)).toBe(15 * 60); // 19:00, opens at 10:00
  });
  it('keeps Nairobi open an hour longer from 4 January 2027', () => {
    expect(at('nse_ke', '2026-12-30T12:30:00Z').status).toBe('closed'); // 15:30
    expect(at('nse_ke', '2027-01-04T12:30:00Z').status).toBe('regular');
    expect(at('nse_ke', '2027-01-04T13:30:00Z').status).toBe('closed');
  });
  it('lists shorter days only where the exchange trades', () => {
    for (const m of MARKETS) {
      for (const d of upcomingShortDays(m, new Date('2027-01-01T12:00:00Z'), 99)) {
        expect(getMarketHolidays(m.id, 2027)[d.date.slice(5)], `${m.id} ${d.date}`).toBeUndefined();
        const { regular } = sessionsOn(m, d.date).sessions;
        expect(regular.end, `${m.id} ${d.date}`).toBeGreaterThan(regular.start);
      }
    }
    expect(upcomingShortDays(market('lse'), new Date('2027-06-01T12:00:00Z')).map((d) => d.date)).toEqual(['2027-12-24', '2027-12-31']);
  });
  it('knows the market identifier code of every exchange', () => {
    for (const m of MARKETS) {
      expect(MICS[m.id], m.id).toMatch(/^[A-Z]{4}$/);
      if (EXCHANGE_KNOWLEDGEBASE[m.id]) expect(EXCHANGE_KNOWLEDGEBASE[m.id].mic, m.id).toBe(MICS[m.id]);
    }
  });
  it('offers only timezones that browsers know', () => {
    for (const { value } of TIMEZONE_OPTIONS.slice(2)) expect(() => new Date().toLocaleTimeString('en-GB', { timeZone: value }), value).not.toThrow();
  });
  it('closes both exchanges of India on the same days', () => {
    expect(getMarketHolidays('bse', 2027)).toEqual(getMarketHolidays('nse', 2027));
    expect(at('bse', '2026-01-26T05:00:00Z').status).toBe('holiday');
  });
  it('formats times', () => {
    expect([formatCountdown(135), formatCountdown(5), formatCountdown(Infinity)]).toEqual(['2h 15m', '5m', '—']);
    expect(formatHourDecimal(9.5)).toBe('09:30');
  });
});
