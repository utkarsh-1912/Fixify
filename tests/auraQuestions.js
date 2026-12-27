/** Questions in people's own words, and what a right answer must (and must not) say. */
export const QUESTIONS = [
  ['average fill price', /AvgPx/], ['trading hours in india', /National Stock Exchange of India/], ['what does side 2 mean', /54.*Sell/s, /AdvId/],
  ['settlement for an asset', /settle/i, /Shanghai/], ['how do I cancel an order', /35=F/], ['why was my order rejected', /103/], ['difference between exectype and ordstatus', /150[\s\S]*39/],
  ['required fields in execution report', /OrderID[\s\S]*ExecID/], ['what is clordid', /unique order identifier/i], ['how is checksum calculated', /256/], ['partial fill', /39=1|LeavesQty/],
  ['my sequence numbers are out of sync', /35=2/], ['what is 35=8', /Execution Report/], ['who sends the logon first', /initiator/i], ['short sell', /54=5/], ['stop limit order', /40=4/],
  ['how do I modify quantity', /35=G/], ['when does nyse open', /09:30/], ['fok vs ioc', /59=4[\s\S]*59=3|59=3[\s\S]*59=4/], ['what is leavesqty', /remaining/i], ['how do i replay missed messages', /35=2/],
  ['tag 1128', /ApplVerID/], ['resend request', /BeginSeqNo/], ['market data subscribe', /35=V/], ['what is a drop copy', /copy/i, /^\*Response/], ['time format for sendingtime', /YYYYMMDD/],
  ['poss resend vs poss dup', /43[\s\S]*97|97[\s\S]*43/], ['explain 103=6', /duplicate/i], ['what is tag 35', /MsgType/], ['when is tag 44 required', /limit/i], ['what are the allowed enum values for tag 59?', /Fill or Kill/i],
  ['what tags are mandatory in a New Order Single 35=D?', /Symbol/], ['how do I know an order is fully filled', /LeavesQty|39=2/], ['client never got a heartbeat what happens', /TestRequest|Test Request|35=1/],
  ['what is the difference between clordid and orderid', /11[\s\S]*37/], ['body length', /tag 9\b|9=/i], ['sender comp id', /49/], ['how to reset sequence numbers at logon', /141/], ['gap fill', /123/],
  ['session level reject vs business reject', /35=3[\s\S]*35=j/], ['what does ordstatus 8 mean', /Rejected/], ['373=5', /incorrect/i], ['good till cancel', /59=1/], ['iceberg order', /MaxFloor|111|1138/], ['what is a new order single', /35=D/],
  ['market order', /40=1/], ['cancel rejected too late', /102/], ['how do i log out', /35=5/], ['maxfloor', /111/], ['trade allocation', /35=J/], ['what is soh', /0x01|ASCII 1/i], ['which markets are open now', /open/i],
  ['tokyo stock exchange hours', /Tokyo/], ['london closing time', /16:30/], ['what is transacttime', /60/], ['exec type F', /Trade/], ['how do i bust a trade', /150=H/], ['order status request', /35=H/], ['repeating group', /count/i],
  ['what is the weather', /only.*FIX|FIX.*only/i], ['fix my car engine', /only.*FIX|FIX.*only/i, /exchange of securities/], ['best pizza in new york', /only.*FIX|FIX.*only/i], ['tell me a joke', /only.*FIX|FIX.*only/i],
  ['what comes after logon', /TestRequest|heartbeat|application/i], ['sending time accuracy problem', /373=10|clock/i], ['compid problem', /49/], ['algo parent child order slices', /parent/i], ['how long is a heartbeat interval', /108/],
  ['is symbol mandatory', /New Order Single/], ['how do I see the total executed quantity', /CumQty/], ['our counterparty dropped the connection after logon', /CompID/], ['connection keeps timing out', /heartbeat/i],
  ['what is the message type for a fill', /35=8/], ['meaning of ordstatus pending new', /39=A/], ['explain NewOrderSingle', /35=D/], ['what is tag 9999', /not in the standard/], ['what is a tag', /55/], ['message rejected because required tag missing', /373=1/],
  ['mass cancel', /35=q/], ['how do i cancel all my orders', /35=q/], ['how do I test my checksum', /256/], ['why does the fill price differ from my limit', /improvement/], ['when is settlement date needed', /SettlDate/], ['how to encrypt fix', /TLS/], ['order book depth', /35=V/], ['how do I send a basket', /35=E/],
  ['where do I put the stop price', /StopPx/], ['broker says unknown order', /103=5/], ['what does tag 58 do', /Text/], ['what currency does the LSE use', /GBP/], ['is there a tag for commission', /Commission/], ['sendercompid vs targetcompid', /49[\s\S]*56/], ['capital of france', /only.*FIX/i],
];
export const passes = ([, must, not], answer) => must.test(answer) && !(not && not.test(answer));
