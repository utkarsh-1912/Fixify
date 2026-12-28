// Weekdays in 2027 on which each exchange is closed all day. Checked on 28 December 2026.
// "(expected)" marks dates that depend on the moon or that the exchange has not confirmed.
// Early closes are not listed: on those days an exchange still opens.
const US = { '01-01': "New Year's Day", '01-18': 'Martin Luther King Jr. Day', '02-15': "Washington's Birthday", '03-26': 'Good Friday', '05-31': 'Memorial Day', '06-18': 'Juneteenth (observed)', '07-05': 'Independence Day (observed)', '09-06': 'Labor Day', '11-25': 'Thanksgiving', '12-24': 'Christmas Day (observed)' };
const EASTER = { '01-01': "New Year's Day", '03-26': 'Good Friday', '03-29': 'Easter Monday' };
const YEAR_END = { '12-24': 'Christmas Eve', '12-31': "New Year's Eve" };
const days = (name, ...dates) => Object.fromEntries(dates.map((date) => [date, name]));
const CHINA = {
  '01-01': "New Year's Day", ...days('Spring Festival', '02-05', '02-08', '02-09', '02-10', '02-11', '02-12'), '04-05': 'Qingming Festival', ...days('Labour Day', '05-03', '05-04', '05-05'),
  '06-09': 'Dragon Boat Festival', '09-15': 'Mid-Autumn Festival', ...days('National Day', '10-01', '10-04', '10-05', '10-06', '10-07'),
};

export const HOLIDAYS_2027 = {
  nyse: US,
  nasdaq: US,
  tsx: { '01-01': "New Year's Day", '02-15': 'Family Day', '03-26': 'Good Friday', '05-24': 'Victoria Day', '07-01': 'Canada Day', '08-02': 'Civic Holiday', '09-06': 'Labour Day', '10-11': 'Thanksgiving', '12-27': 'Christmas Day (observed)', '12-28': 'Boxing Day (observed)' },
  bmv: { '01-01': "New Year's Day", '02-01': 'Constitution Day', '03-15': "Benito Juárez's Birthday", '03-25': 'Maundy Thursday', '03-26': 'Good Friday', '09-16': 'Independence Day', '11-02': 'Day of the Dead', '11-15': 'Revolution Day' },
  b3: { '01-01': "New Year's Day", ...days('Carnival', '02-08', '02-09'), '03-26': 'Good Friday', '04-21': 'Tiradentes Day', '05-27': 'Corpus Christi', '09-07': 'Independence Day', '10-12': 'Our Lady of Aparecida', '11-02': "All Souls' Day", '11-15': 'Republic Day', ...YEAR_END },
  // National holidays: the exchange had not published its own 2027 calendar.
  bcba: { '01-01': "New Year's Day", ...days('Carnival', '02-08', '02-09'), '03-24': 'Day of Remembrance', '03-26': 'Good Friday', '04-02': 'Malvinas Day', '05-25': 'May Revolution Day', '06-21': 'Güemes Day', '07-09': 'Independence Day', '08-16': 'San Martín Day', '10-11': 'Day of Respect for Cultural Diversity', '12-08': 'Immaculate Conception' },
  lse: { ...EASTER, '05-03': 'Early May Bank Holiday', '05-31': 'Spring Bank Holiday', '08-30': 'Summer Bank Holiday', '12-27': 'Christmas Day (substitute)', '12-28': 'Boxing Day (substitute)' },
  euronext: EASTER,
  xetra: { ...EASTER, ...YEAR_END },
  six: { ...EASTER, '05-06': 'Ascension Day', '05-17': 'Whit Monday', ...YEAR_END },
  bme: EASTER,
  borsa: EASTER,
  omx: { ...EASTER, '01-06': 'Epiphany', '05-06': 'Ascension Day', '06-25': 'Midsummer Eve', ...YEAR_END },
  // Moscow trades on most public holidays; the rest of its 2027 calendar was not out yet.
  moex: { '01-01': "New Year's Day" },
  tse: { '01-01': "New Year's Day", '01-11': 'Coming of Age Day', '02-11': 'National Foundation Day', '02-23': "Emperor's Birthday", '03-22': 'Vernal Equinox (substitute)', '04-29': 'Showa Day', '05-03': 'Constitution Memorial Day', '05-04': 'Greenery Day', '05-05': "Children's Day", '07-19': 'Marine Day', '08-11': 'Mountain Day', '09-20': 'Respect for the Aged Day', '09-23': 'Autumnal Equinox', '10-11': 'Sports Day', '11-03': 'Culture Day', '11-23': 'Labor Thanksgiving Day', '12-31': 'Market Holiday' },
  sse: CHINA,
  szse: CHINA,
  hkex: { ...EASTER, ...days('Lunar New Year', '02-08', '02-09'), '04-05': 'Ching Ming Festival', '05-13': "Buddha's Birthday", '06-09': 'Tuen Ng Festival', '07-01': 'HKSAR Establishment Day', '09-16': 'Day after Mid-Autumn Festival', '10-01': 'National Day', '10-08': 'Chung Yeung Festival', '12-27': 'First weekday after Christmas' },
  sgx: { '01-01': "New Year's Day", '02-08': 'Chinese New Year (substitute)', '03-10': 'Hari Raya Puasa', '03-26': 'Good Friday', '05-17': 'Hari Raya Haji', '05-20': 'Vesak Day', '08-09': 'National Day', '10-28': 'Deepavali' },
  asx: { ...EASTER, '01-26': 'Australia Day', '06-14': "King's Birthday", '12-27': 'Christmas Day (substitute)', '12-28': 'Boxing Day (substitute)' },
  nzx: { ...EASTER, '01-04': "Day after New Year's Day (observed)", '02-08': 'Waitangi Day (observed)', '04-26': 'ANZAC Day (observed)', '06-07': "King's Birthday", '06-25': 'Matariki', '10-25': 'Labour Day', '12-27': 'Christmas Day (observed)', '12-28': 'Boxing Day (observed)' },
  krx: { '01-01': "New Year's Day", ...days('Lunar New Year', '02-08', '02-09'), '03-01': 'Independence Movement Day', '05-03': 'Labour Day (substitute)', '05-05': "Children's Day", '05-13': "Buddha's Birthday", '07-19': 'Constitution Day (substitute)', '08-16': 'Liberation Day (substitute)', ...days('Chuseok', '09-14', '09-15', '09-16'), '10-04': 'National Foundation Day (substitute)', '10-11': 'Hangeul Day (substitute)', '12-27': 'Christmas Day (substitute)', '12-31': 'Year-end Closing' },
  nse: { '01-26': 'Republic Day', '03-10': 'Id-Ul-Fitr', '03-22': 'Holi', '03-26': 'Good Friday', '04-14': 'Dr. Ambedkar Jayanti', '04-15': 'Ram Navami', '04-19': 'Mahavir Jayanti', '05-17': 'Bakri Id', '06-16': 'Muharram', '10-29': 'Diwali Laxmi Pujan' },
  psx: { '02-05': 'Kashmir Day', ...days('Eid ul-Fitr (expected)', '03-09', '03-10', '03-11'), '03-23': 'Pakistan Day', ...days('Eid ul-Azha (expected)', '05-17', '05-18'), '05-28': 'Youm-e-Takbeer', ...days('Ashura (expected)', '06-14', '06-15'), '11-09': 'Iqbal Day' },
  tadawul: { '02-22': 'Founding Day', ...days('Eid al-Fitr', '03-07', '03-08', '03-09', '03-10', '03-11'), ...days('Eid al-Adha', '05-16', '05-17', '05-18', '05-19', '05-20'), '09-23': 'National Day' },
  dfm: { '01-01': "New Year's Day", ...days('Eid al-Fitr (expected)', '03-09', '03-10', '03-11'), ...days('Eid al-Adha (expected)', '05-17', '05-18'), ...days('National Day', '12-02', '12-03') },
  jse: { '01-01': "New Year's Day", '03-22': 'Human Rights Day (observed)', '03-26': 'Good Friday', '03-29': 'Family Day', '04-27': 'Freedom Day', '06-16': 'Youth Day', '08-09': "National Women's Day", '09-24': 'Heritage Day', '12-16': 'Day of Reconciliation', '12-27': 'Day of Goodwill (observed)' },
  nse_ke: { ...EASTER, '03-09': 'Idd-ul-Fitr (expected)', '06-01': 'Madaraka Day', '10-11': 'Mazingira Day (observed)', '10-20': 'Mashujaa Day', '12-13': 'Jamhuri Day (observed)' },
};
