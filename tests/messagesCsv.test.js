import { describe, expect, it } from 'vitest';
import { messageColumns, messagesCsv, referenceTitle } from '@/lib/messagesCsv';

const line = (content, isValid = true) => ({ content, validation: { isValid } });

describe('messagesCsv', () => {
  it('writes the columns of the list and the raw message', () => {
    const rows = messagesCsv([
      line('8=FIX.4.4|35=D|49=DESK|56=BROKER|52=20260105-10:00:00.123|11=ORD1|58=a "b", c|10=000|'),
      line('8=FIX.4.4|35=8|49=BROKER|56=DESK|52=20260105-10:00:01.000|37=B1|39=2|10=000|', false),
    ], '|').split('\r\n');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe('"No.","Time","Message","Status","From","To","ID","ID field","Check","Raw message"');
    expect(rows[1]).toContain('"New Order Single","","DESK","BROKER","ORD1","ClOrdID (11)","OK"');
    expect(rows[1]).toContain('58=a ""b"", c');
    expect(rows[2]).toContain('"Filled","BROKER","DESK","B1","OrderID (37)","Has errors"');
  });
  it('shows another identifier when a message has no order', () => {
    const of = (body) => messageColumns(line(`8=FIX.4.4|${body}|10=000|`), '|').reference;
    expect(of('35=6|23=IOI-7|28=N')).toEqual({ id: 'IOI-7', kind: 'IOI ID', field: 'IOIID (23)' });
    expect(of('35=S|131=RQ1|117=Q9')).toMatchObject({ id: 'Q9', kind: 'Quote ID' });
    expect(of('35=P|70=AL1')).toMatchObject({ id: 'AL1', kind: 'Allocation ID' });
    expect(of('35=8|37=B1|11=C1|375=CTR')).toEqual({ id: 'C1', kind: 'Order ID', field: 'ClOrdID (11)' });
    expect(of('35=8|375=CTR')).toMatchObject({ id: 'CTR', kind: 'Contra ID' });
    expect(of('35=0')).toMatchObject({ id: '' });
    const title = (...bodies) => referenceTitle(bodies.map((b) => line(`8=FIX.4.4|${b}|10=000|`)), '|');
    expect(title('35=J|70=A1', '35=0')).toBe('Allocation ID');
    expect(title('35=6|23=I', '35=D|11=C', '35=8|37=B')).toBe('Order ID / IOI ID');
    expect(title('35=0')).toBe('ID');
  });
  it('names the file when there are several, and never starts a cell with a formula', () => {
    const rows = messagesCsv([line('=HYPERLINK("x")')], '|', () => 'a.log').split('\r\n');
    expect(rows[0]).toContain('"No.","File","Time"');
    expect(rows[1]).toContain(`"a.log"`);
    expect(rows[1]).toContain(`"'=HYPERLINK`);
  });
});
