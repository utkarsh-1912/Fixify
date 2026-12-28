// Days in 2027 on which an exchange trades shorter hours, in local time. Checked on 28 December 2026.
// `expected` marks hours taken from earlier years, because the exchange had not confirmed them for 2027.
const at = (hour, minute = 0) => hour + minute / 60;
const closes = (end, dates, expected) => Object.fromEntries(Object.entries(dates).map(([date, name]) => [date, { name, end, ...(expected && { expected }) }]));
const YEAR_END = { '12-24': 'Christmas Eve', '12-31': "New Year's Eve" };
const US = closes(at(13), { '11-26': 'Day after Thanksgiving' });

export const SHORT_DAYS_2027 = {
  nyse: US,
  nasdaq: US,
  tsx: closes(at(13), { '12-24': 'Christmas Eve' }),
  b3: { '02-10': { name: 'Ash Wednesday', start: at(13) } },
  lse: closes(at(12, 30), YEAR_END),
  euronext: closes(at(14, 5), YEAR_END, true),
  xetra: closes(at(14), { '12-30': 'Last trading day' }, true),
  bme: closes(at(14), YEAR_END),
  omx: closes(at(13), { '01-05': 'Day before Epiphany', '03-25': 'Maundy Thursday', '04-30': 'Walpurgis Eve', '05-05': 'Day before Ascension Day', '11-05': "Day before All Saints' Day" }),
  hkex: closes(at(12), { '02-05': 'Lunar New Year Eve', ...YEAR_END }),
  sgx: closes(at(12), { '02-05': 'Chinese New Year Eve', ...YEAR_END }),
  asx: closes(at(14, 10), YEAR_END),
  nzx: closes(at(13, 30), YEAR_END, true),
};
