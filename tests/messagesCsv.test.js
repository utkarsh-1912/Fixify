import { describe, expect, it } from 'vitest';
import { messagesCsv } from '@/lib/messagesCsv';

const line = (content, isValid = true) => ({ content, validation: { isValid } });

describe('messagesCsv', () => {
  it('writes the columns of the list and the raw message', () => {
    const rows = messagesCsv([
      line('8=FIX.4.4|35=D|49=DESK|56=BROKER|52=20260105-10:00:00.123|11=ORD1|58=a "b", c|10=000|'),
      line('8=FIX.4.4|35=8|49=BROKER|56=DESK|52=20260105-10:00:01.000|37=B1|39=2|10=000|', false),
    ], '|').split('\r\n');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe('"No.","Time","Message","Status","From","To","Order","Check","Raw message"');
    expect(rows[1]).toContain('"New Order Single","","DESK","BROKER","ORD1","OK"');
    expect(rows[1]).toContain('58=a ""b"", c');
    expect(rows[2]).toContain('"Filled","BROKER","DESK","B1","Has errors"');
  });
  it('names the file when there are several, and never starts a cell with a formula', () => {
    const rows = messagesCsv([line('=HYPERLINK("x")')], '|', () => 'a.log').split('\r\n');
    expect(rows[0]).toContain('"No.","File","Time"');
    expect(rows[1]).toContain(`"a.log"`);
    expect(rows[1]).toContain(`"'=HYPERLINK`);
  });
});
