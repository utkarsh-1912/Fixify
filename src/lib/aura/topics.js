// What AURA explains in its own words. `ask` lists the ways a question can be put: every word of one entry must appear.
// Words are compared by their stem, so "cancel" also covers "cancelled" (see words.js).

export const TOPICS = [
  {
    id: 'tag', subject: 'FIX', ask: ['tag', 'field', 'tag value', 'how read message'],
    text: `A **tag** is the number that names a field in a FIX message. In \`55=AAPL\`, tag 55 is Symbol and its value is AAPL.

Every message starts with \`8\` (version), \`9\` (length) and \`35\` (message type), and ends with \`10\` (checksum). Ask me about any tag by number or by name.`,
    related: ['What is tag 35?', 'What is SOH?', 'What is a repeating group?'],
  },
  {
    id: 'mass-cancel', subject: 'Order Mass Cancel Request', ask: ['mass cancel', 'cancel all order', 'cancel all', 'cancel everything'],
    text: `Send an **Order Mass Cancel Request** (\`35=q\`):

- **ClOrdID (11)**: a new, unique ID for this request.
- **MassCancelRequestType (530)**: \`1\` one instrument, \`7\` all orders.
- **TransactTime (60)**.

The answer is an **Order Mass Cancel Report** (\`35=r\`), where \`531=0\` means it was refused. Not every broker supports it. The alternative is one Order Cancel Request (\`35=F\`) for each order.`,
    related: ['How do I cancel an order?', 'List all values of tag 530'],
  },
  {
    id: 'connection', subject: 'Session connection', ask: ['connection drop', 'connection timing', 'connection timeout', 'connection miss', 'connection close', 'drop connection logon', 'disconnect', 'keep disconnect', 'connection problem', 'cant connect', 'connection refused'],
    text: `Check these in order:

1. **Dropped right after your Logon**: SenderCompID (49), TargetCompID (56), the FIX version (8) or your IP address is not what the other side expects. Many just close the connection without a message.
2. **A Logout with text**: read Text (58). A sequence number that is too low is the usual reason.
3. **Dropped after a quiet spell**: heartbeats are not getting through, or HeartBtInt (108) differs on each side. A firewall may also close idle connections.
4. **Nothing comes back at all**: check the host, the port and TLS before you look at FIX.`,
    related: ['Who sends the logon first?', 'How does the heartbeat work?', 'My sequence numbers are out of sync'],
  },
  {
    id: 'fill-message', subject: 'Execution Report', ask: ['message fill', 'message type fill', 'fill report', 'receive fill', 'total fill qty', 'total fill'],
    text: `A fill arrives as an **Execution Report** (\`35=8\`) with \`150=F\`, or \`150=1\` and \`150=2\` up to FIX 4.2.

- **LastQty (32)** at **LastPx (31)**: this fill.
- **CumQty (14)**: the total quantity filled so far, at the average price in **AvgPx (6)**.
- **LeavesQty (151)**: what is still open.
- **OrdStatus (39)**: \`1\` partially filled, \`2\` filled.`,
    related: ['ExecType vs OrdStatus', 'How do I know an order is fully filled?'],
  },
  {
    id: 'fill-price', subject: 'LastPx', ask: ['fill price limit', 'price improvement', 'better price', 'worse price', 'price limit fill'],
    text: `A limit is the *worst* price you accept, so a fill can be better than **Price (44)**: lower for a buy, higher for a sell. That is price improvement.

- **LastPx (31)** is the price of one fill, and **AvgPx (6)** the average of all of them.
- A fill that is **worse** than your limit is a problem. Check whether the order was changed (\`35=G\`), then ask the broker about that ExecID (17).`,
    related: ['What is AvgPx?', 'What is a partial fill?'],
  },
  {
    id: 'encryption', subject: 'EncryptMethod', ask: ['encrypt', 'encryption', 'tls', 'ssl', 'secure session', 'encrypt fix'],
    text: `Use **TLS** on the connection, or a VPN or leased line, and send \`98=0\` (none) in the Logon. The encryption inside FIX itself, set by **EncryptMethod (98)**, is out of date and rarely used.

A Logon can carry **Username (553)** and **Password (554)** from FIX 4.3 on. They are plain text, so TLS matters. Mask them before you share a log: the **Log Sanitizer** does that.`,
    related: ['Who sends the logon first?', 'What is Username?'],
  },
  {
    id: 'basket', subject: 'New Order List', ask: ['basket', 'order list', 'list order', 'program trade', 'bulk order'],
    text: `Send a **New Order List** (\`35=E\`), which holds many orders in one message:

- **ListID (66)**: your ID for the basket.
- **TotNoOrders (68)**: how many orders it has in all.
- **NoOrders (73)**, then for each order: ClOrdID (11), ListSeqNo (67), Symbol (55), Side (54), OrderQty (38) and OrdType (40).

Many brokers take separate New Order Single messages (\`35=D\`) with a shared ListID instead, so ask first.`,
    related: ['What is a repeating group?', 'What is a New Order Single?'],
  },
  {
    id: 'fix', subject: 'FIX', ask: ['fix', 'fix protocol', 'financial information exchange'],
    text: `**FIX** (Financial Information eXchange) is the messaging standard that brokers, exchanges and investors use to send orders and trade reports to each other.

- A message is a row of \`tag=value\` pairs, for example \`35=D\` for a new order.
- The **session layer** keeps the connection in order: logon, heartbeats and sequence numbers.
- The **application layer** carries the business: orders, executions, quotes and allocations.`,
    related: ['What is a New Order Single?', 'How is the checksum calculated?', 'What comes after logon?'],
  },
  {
    id: 'cancel', subject: 'Order Cancel Request', ask: ['how cancel order', 'cancel order', 'cancel request'],
    text: `Send an **Order Cancel Request** (\`35=F\`).

- **OrigClOrdID (41)**: the ClOrdID of the order you want to cancel.
- **ClOrdID (11)**: a new, unique ID for this request.
- Repeat **Symbol (55)**, **Side (54)** and add **TransactTime (60)**.

The order is only gone when you receive an Execution Report with \`39=4\` (Canceled). \`39=6\` means the cancel is still pending, and the order can fill until then. A refusal comes back as an **Order Cancel Reject** (\`35=9\`) with the reason in tag 102.`,
    related: ['Why was my cancel rejected?', 'How do I change an order?', 'Required fields in Order Cancel Request'],
  },
  {
    id: 'cancel-reject', subject: 'Order Cancel Reject', ask: ['cancel reject', 'cancel too late', 'cancel fail', 'cancel replace reject'],
    text: `A refused cancel or change comes back as an **Order Cancel Reject** (\`35=9\`). Look at:

- **CxlRejReason (102)**: \`0\` too late to cancel, \`1\` unknown order, \`3\` already pending cancel or replace, \`6\` duplicate ClOrdID.
- **CxlRejResponseTo (434)**: \`1\` answers a cancel (\`35=F\`), \`2\` answers a cancel/replace (\`35=G\`).
- **OrdStatus (39)**: the state the order is really in.

"Too late" (\`102=0\`) usually means the order filled first, so check for a fill before you send anything again.`,
    related: ['How do I cancel an order?', 'What is OrigClOrdID?'],
  },
  {
    id: 'replace', subject: 'Order Cancel/Replace Request', ask: ['replace order', 'replace qty', 'replace price', 'replace request', 'cancel replace'],
    text: `Send an **Order Cancel/Replace Request** (\`35=G\`). Do not send a second new order.

- **OrigClOrdID (41)**: the ClOrdID of the order as it stands now.
- **ClOrdID (11)**: a new, unique ID. The order carries it once the change is accepted.
- **OrderQty (38)**: the new *total* quantity, including what has already filled.
- Repeat the fields that stay the same: Symbol, Side, OrdType and the price.

You get \`150=5\` (Replaced) when it is accepted, or an Order Cancel Reject (\`35=9\`) when it is not. Many venues move the order to the back of the queue when the price changes or the quantity goes up.`,
    related: ['What is OrigClOrdID?', 'Why was my cancel rejected?', 'Required fields in Order Cancel Replace Request'],
  },
  {
    id: 'order-reject', subject: 'OrdRejReason', ask: ['why order reject', 'order reject', 'reject order reason', 'execution reject reason'],
    text: `A rejected order comes back as an Execution Report with \`39=8\`. Read these two fields first:

- **OrdRejReason (103)**: the code, for example \`1\` unknown symbol, \`2\` exchange closed, \`3\` order exceeds limit, \`6\` duplicate order.
- **Text (58)**: the broker's own explanation. It is often the only useful detail when 103 is \`0\` or \`99\`.

If you got a \`35=3\` or \`35=j\` instead, the message itself was refused before it was treated as an order: see RefTagID (371) and the reason in 373 or 380.`,
    related: ['Session reject vs business reject', 'List all values of tag 103', 'Explain 103=3'],
  },
  {
    id: 'reject-kinds', subject: 'Reject', ask: ['session reject business reject', 'session level reject', 'business reject', 'reject type', 'session reject reason'],
    text: `There are three kinds of rejection, and each comes from a different layer:

- **Session Reject** (\`35=3\`): the message breaks FIX rules, such as a missing tag or a bad format. Reason in **373**, the tag at fault in **371**.
- **Business Message Reject** (\`35=j\`): the message is valid FIX, but this counterparty does not support or allow it. Reason in **380**.
- **Order reject** (\`35=8\` with \`39=8\`): the message was understood as an order and refused. Reason in **103**.

In every case **RefSeqNum (45)** or ClOrdID tells you which message was refused, and **Text (58)** often says why.`,
    related: ['List all values of tag 373', 'Why was my order rejected?'],
  },
  {
    id: 'exectype-ordstatus', subject: 'ExecType', ask: ['exectype ordstatus', '150 39'],
    text: `**ExecType (150)** says what just happened. **OrdStatus (39)** says what state the order is in now.

- A first partial fill: \`150=F\` (Trade) with \`39=1\` (Partially filled).
- The last fill: \`150=F\` with \`39=2\` (Filled).
- A status answer: \`150=I\`, with 39 showing the unchanged state.

Up to FIX 4.2, fills use \`150=1\` and \`150=2\` instead of \`F\`. Use 39 to show the state of an order, and 150 to decide what to do with a report.`,
    related: ['List all values of tag 150', 'List all values of tag 39', 'How do I know an order is fully filled?'],
  },
  {
    id: 'filled', subject: 'LeavesQty', ask: ['fully fill', 'complete fill', 'order fill know', 'order done'],
    text: `An order is fully filled when the Execution Report shows \`39=2\` (Filled). **LeavesQty (151)** is then \`0\` and **CumQty (14)** equals OrderQty (38).

\`151=0\` alone is not enough: a canceled, rejected or expired order also has nothing left.`,
    related: ['What is CumQty?', 'What is a partial fill?', 'ExecType vs OrdStatus'],
  },
  {
    id: 'partial', subject: 'OrdStatus', ask: ['partial fill'],
    text: `A **partial fill** means some of the order has traded and the rest is still open. The Execution Report shows \`39=1\`.

- **LastQty (32)** and **LastPx (31)**: this fill only.
- **CumQty (14)** and **AvgPx (6)**: everything filled so far.
- **LeavesQty (151)**: what is still open.

For a live order, CumQty + LeavesQty = OrderQty (38).`,
    related: ['How do I know an order is fully filled?', 'What is AvgPx?', 'ExecType vs OrdStatus'],
  },
  {
    id: 'bust', subject: 'ExecType', ask: ['bust trade', 'break trade', 'trade cancel', 'trade correct', 'reverse trade'],
    text: `The broker cancels or corrects a trade with another Execution Report (\`35=8\`):

- \`150=H\`: trade cancel (bust). The fill no longer counts.
- \`150=G\`: trade correct. The new LastQty and LastPx replace the old ones.
- **ExecRefID (19)** holds the ExecID (17) of the fill being changed.

FIX 4.2 and earlier use **ExecTransType (20)**: \`1\` cancel, \`2\` correct. CumQty, LeavesQty and AvgPx in the report are already recalculated.`,
    related: ['What is ExecRefID?', 'ExecType vs OrdStatus'],
  },
  {
    id: 'seq-gap', subject: 'Resend Request', ask: ['sequence number sync', 'sequence gap', 'miss message', 'replay message', 'recover message', 'sequence mismatch', 'sequence number wrong', 'sequence too high', 'msgseqnum too high', 'resend request', 'resend message'],
    text: `If the **MsgSeqNum (34)** you receive is higher than you expect, you missed messages. Ask for them with a **Resend Request** (\`35=2\`):

- **BeginSeqNo (7)**: the first message you are missing.
- **EndSeqNo (16)**: the last one, or \`0\` for everything up to now.

The other side resends business messages with **PossDupFlag** \`43=Y\` and skips session messages with a gap fill (\`35=4\`, \`123=Y\`).

If the number is **lower** than you expect and \`43=Y\` is not set, that is serious: the standard is to log out and agree the numbers with the counterparty.`,
    related: ['What is a gap fill?', 'PossDup vs PossResend', 'How do I reset sequence numbers at logon?'],
  },
  {
    id: 'gap-fill', subject: 'Sequence Reset', ask: ['gap fill', 'sequence reset', 'gapfillflag'],
    text: `**Sequence Reset** (\`35=4\`) moves the other side's expected sequence number forward to **NewSeqNo (36)**. It has two modes, set by **GapFillFlag (123)**:

- \`123=Y\` **gap fill**: part of answering a Resend Request. It stands in for session messages that should not be resent.
- \`123=N\` or absent, **reset**: a forced jump for disaster recovery. Messages in between are lost, so agree on it first.

NewSeqNo can only go up, never down.`,
    related: ['What is a Resend Request?', 'How do I reset sequence numbers at logon?'],
  },
  {
    id: 'reset-logon', subject: 'ResetSeqNumFlag', ask: ['reset sequence logon', 'reset sequence number', 'resetseqnumflag', 'sequence start 1', 'sequence number daily'],
    text: `Send the **Logon** (\`35=A\`) with **ResetSeqNumFlag** \`141=Y\` and \`34=1\`. The other side answers with \`141=Y\` and \`34=1\` too, and both start again from 1.

- Both sides must have agreed to allow it; many counterparties only accept it at the start of the day.
- After a reset, earlier messages can no longer be resent, so recover any missing fills first.`,
    related: ['What is a gap fill?', 'My sequence numbers are out of sync'],
  },
  {
    id: 'possdup', subject: 'PossDupFlag', ask: ['possdup possresend', 'poss dup poss resend', 'possdupflag', 'poss dup', 'possresend', 'duplicate message delivery'],
    text: `Both warn that you may have seen something before, but at different layers:

- **PossDupFlag** \`43=Y\`: the *same message* again, with its **original sequence number**, in answer to a Resend Request. OrigSendingTime (122) holds the first sending time.
- **PossResend** \`97=Y\`: the same *business content* in a **new message** with a new sequence number.

With 43, check whether you already processed that sequence number. With 97, check the business ID, such as ClOrdID or ExecID.`,
    related: ['What is a Resend Request?', 'What is OrigSendingTime?'],
  },
  {
    id: 'logon', subject: 'Logon', ask: ['who logon first', 'logon flow', 'logon', 'start session', 'login', 'establish session'],
    text: `The **initiator** (the side that opens the TCP connection, usually the client) sends **Logon** (\`35=A\`) first. The **acceptor** checks it and answers with its own Logon.

- **HeartBtInt (108)**: seconds between heartbeats, for example \`30\`.
- **EncryptMethod (98)**: normally \`0\`; encryption is done by TLS.
- **ResetSeqNumFlag (141)**: \`Y\` restarts both sides at 1.

A refused logon usually ends with a Logout or just a dropped connection. Check SenderCompID (49), TargetCompID (56), the FIX version and the sequence number first.`,
    related: ['What comes after logon?', 'How do I reset sequence numbers at logon?', 'Required fields in Logon'],
  },
  {
    id: 'after-logon', subject: 'Logon', ask: ['after logon', 'next logon'],
    text: `Once both Logons are exchanged, the session is up. Both sides then:

1. Compare sequence numbers and send a **Resend Request** (\`35=2\`) if any messages are missing. Some send a **TestRequest** (\`35=1\`) first to be sure both are in sync.
2. Send a **Heartbeat** (\`35=0\`) whenever they have been quiet for HeartBtInt (108) seconds.
3. Exchange application messages, such as New Order Single (\`35=D\`) and Execution Report (\`35=8\`).`,
    related: ['How does the heartbeat work?', 'What is a Resend Request?'],
  },
  {
    id: 'logout', subject: 'Logout', ask: ['logout', 'log out', 'end session', 'close session', 'disconnect session'],
    text: `Send a **Logout** (\`35=5\`) and wait for the other side's Logout before you close the connection. **Text (58)** can say why.

An unexpected Logout from the other side usually carries the reason in tag 58, such as a sequence number that is too low or an unknown CompID.`,
    related: ['Who sends the logon first?', 'My sequence numbers are out of sync'],
  },
  {
    id: 'heartbeat', subject: 'Heartbeat', ask: ['heartbeat', 'never heartbeat', 'miss heartbeat', 'heartbeat interval', 'heartbtint', 'test request', 'keep alive'],
    text: `Each side sends a **Heartbeat** (\`35=0\`) when it has sent nothing else for **HeartBtInt (108)** seconds. The interval is set in the Logon; 30 seconds is common.

If you hear nothing for the interval plus a little extra:

1. Send a **TestRequest** (\`35=1\`) with an ID in **TestReqID (112)**.
2. The other side must answer with a Heartbeat that repeats that ID.
3. If no answer comes within another interval, treat the connection as lost and disconnect.`,
    related: ['What is TestReqID?', 'What comes after logon?'],
  },
  {
    id: 'checksum', subject: 'CheckSum', ask: ['checksum', 'how checksum calculate', 'calculate checksum'],
    text: `**CheckSum (10)** is the sum of every byte before \`10=\`, modulo 256, written as three digits (\`007\`, not \`7\`).

1. Add the byte values from the \`8\` of \`8=FIX\` up to and including the SOH just before \`10=\`.
2. Take the remainder after dividing by 256.
3. Pad it with zeros to three digits.

A log that shows \`|\` still has to be calculated with the real SOH byte (value 1). That is the usual reason a checksum looks wrong.`,
    related: ['How is the body length calculated?', 'What is SOH?'],
  },
  {
    id: 'body-length', subject: 'BodyLength', ask: ['body length', 'bodylength', 'how length calculate'],
    text: `**BodyLength** (\`9=\`) counts the bytes from the first character after the SOH that ends tag 9, up to and including the SOH just before \`10=\`.

- Tags 8, 9 and 10 themselves are not counted.
- Every SOH in between counts as one byte.
- Count bytes, not characters: accented letters can take more than one.`,
    related: ['How is the checksum calculated?', 'What is SOH?'],
  },
  {
    id: 'soh', subject: 'SOH', ask: ['soh', 'delimiter', 'field separator', '0x01'],
    text: `**SOH** (ASCII 1, byte \`0x01\`) ends every field in a FIX message, including the last one. It can't be printed, so logs show it as \`|\`, \`^A\` or a space.

Turn it back into the real byte before you send a message or check its length and checksum.`,
    related: ['How is the checksum calculated?', 'How is the body length calculated?'],
  },
  {
    id: 'groups', subject: 'Repeating group', ask: ['repeat group', 'nested group', 'group count'],
    text: `A **repeating group** is a list inside a message. A count field comes first, then that many entries:

\`\`\`
268=2|269=0|270=120.50|271=500|269=1|270=120.60|271=400|
\`\`\`

- **NoMDEntries (268)** is the count: two entries here.
- Every entry must start with the same field, here MDEntryType (269). That is how the reader knows a new entry begins.
- A wrong count gives reject reason \`373=16\`; fields in the wrong order give \`373=15\`.`,
    related: ['How do I subscribe to market data?', 'List all values of tag 373'],
  },
  {
    id: 'market-data', subject: 'Market Data Request', ask: ['order book', 'book depth', 'market depth', 'market data', 'market data subscribe', 'market data request', 'subscribe price'],
    text: `Send a **Market Data Request** (\`35=V\`):

- **MDReqID (262)**: your ID for the subscription.
- **SubscriptionRequestType (263)**: \`0\` snapshot, \`1\` snapshot plus updates, \`2\` stop.
- **MarketDepth (264)**: \`0\` full book, \`1\` top of book.
- **MDEntryType (269)**: \`0\` bid, \`1\` offer, \`2\` trade, in a group counted by 267.
- **Symbol (55)**, in a group counted by 146.

You receive a full snapshot (\`35=W\`), then changes (\`35=X\`), or a refusal (\`35=Y\`).`,
    related: ['What is a repeating group?', 'List all values of tag 269'],
  },
  {
    id: 'drop-copy', subject: 'Drop copy', ask: ['drop copy'],
    text: `A **drop copy** is a separate, read-only FIX session that receives a copy of the Execution Reports (\`35=8\`) from someone's trading sessions. Risk, compliance and back-office systems use it to see every fill without touching the order flow.

Orders are not sent over it. Match its reports to your own by ExecID (17), and look for PossResend (\`97=Y\`) or CopyMsgIndicator (797), depending on the venue.`,
    related: ['What is ExecID?', 'PossDup vs PossResend'],
  },
  {
    id: 'ids', subject: 'ClOrdID', ask: ['clordid orderid', 'clordid origclordid', 'order id type'],
    text: `They name the same order from different sides:

- **ClOrdID (11)**: chosen by the **client**, new for every order, change and cancel.
- **OrderID (37)**: given by the **broker or exchange**, normally the same for the order's whole life.
- **OrigClOrdID (41)**: on a change or cancel, the previous ClOrdID.
- **ExecID (17)**: one ID for each Execution Report.

To follow one order through a log, use OrderID, or walk the chain from 41 to 11.`,
    related: ['How do I cancel an order?', 'What is SecondaryOrderID?'],
  },
  {
    id: 'price-required', subject: 'Price', ask: ['price require', 'when price', '44 require', 'limit price'],
    text: `**Price (44)** is required when **OrdType (40)** is a limit type: \`2\` Limit or \`4\` Stop limit. Leave it out for a market order (\`40=1\`).

A stop price goes in **StopPx (99)**, which is required for \`40=3\` and \`40=4\`.`,
    related: ['What is a stop limit order?', 'List all values of tag 40'],
  },
  {
    id: 'stop-limit', subject: 'OrdType', ask: ['stop limit', 'stop order', 'stop loss'],
    text: `A stop order waits until the market reaches **StopPx (99)**, then becomes active:

- **Stop** (\`40=3\`): becomes a market order. It will usually fill, but the price is not guaranteed.
- **Stop limit** (\`40=4\`): becomes a limit order at **Price (44)**. The price is protected, but it may not fill.

A stop limit needs both 99 and 44.`,
    related: ['When is Price required?', 'List all values of tag 40'],
  },
  {
    id: 'iceberg', subject: 'MaxFloor', ask: ['iceberg', 'hidden qty', 'display qty', 'reserve order', 'maxfloor'],
    text: `An **iceberg** order shows only part of its size. Send the full size in OrderQty (38) and the visible part in:

- **MaxFloor** (\`111=\`) up to FIX 4.4.
- **DisplayQty** (\`1138=\`) from FIX 5.0 SP versions.

When the visible part fills, the venue shows the next slice, usually at the back of the queue. Check the venue's own rules for the smallest visible size.`,
    related: ['What is OrderQty?', 'Algo parent and child orders'],
  },
  {
    id: 'algo', subject: 'Algo order', ask: ['algo order', 'parent child', 'child order', 'algo strategy', 'twap', 'vwap', 'slice order'],
    text: `The client sends one **parent** order, and the broker's algorithm works it as many **child** orders over time.

- **TargetStrategy (847)** names the algo: \`1\` VWAP, \`2\` participate, \`3\` minimize market impact. Brokers often use their own values or custom tags.
- **EffectiveTime (168)** and **ExpireTime (126)** set the start and end.
- The client normally sees only the parent: many partial fills on one ClOrdID. FIX has no single standard link from child to parent, so brokers often use their own tag.`,
    related: ['What is TargetStrategy?', 'What is a partial fill?'],
  },
  {
    id: 'ioc-fok', subject: 'TimeInForce', ask: ['ioc fok', 'immediate cancel fill kill'],
    text: `Both must act at once; they differ on partial fills:

- **IOC**, Immediate or Cancel (\`59=3\`): fill what you can now and cancel the rest. Partial fills are allowed.
- **FOK**, Fill or Kill (\`59=4\`): fill the whole order now or none of it.`,
    related: ['List all values of tag 59', 'What is a partial fill?'],
  },
  {
    id: 'allocation', subject: 'Allocation Instruction', ask: ['allocation', 'allocate trade', 'allocate account', 'block trade'],
    text: `After a block order fills, an **Allocation Instruction** (\`35=J\`) splits it across accounts:

- **AllocID (70)** and **AllocTransType (71)**: \`0\` new, \`1\` replace, \`2\` cancel.
- **NoAllocs (78)**, then for each account **AllocAccount (79)** and **AllocQty (80)**.

The answer is an **Allocation Instruction Ack** (\`35=P\`), and later often a **Confirmation** (\`35=AK\`). The account quantities must add up to the total filled.`,
    related: ['What is AllocStatus?', 'What is a repeating group?'],
  },
  {
    id: 'time', subject: 'SendingTime', ask: ['time format', 'timestamp format', 'utc time', 'timezone message', 'sendingtime format'],
    text: `FIX timestamps are in **UTC**: \`YYYYMMDD-HH:MM:SS\`, with optional milliseconds, for example \`20261227-14:30:05.123\`.

- **SendingTime (52)**: when the message was sent.
- **TransactTime (60)**: when the business event happened.
- Dates alone are \`YYYYMMDD\`. Newer versions also allow microseconds and finer.`,
    related: ['SendingTime accuracy problem', 'What is TransactTime?'],
  },
  {
    id: 'clock', subject: 'SendingTime', ask: ['sendingtime accuracy', 'sending time accuracy', 'clock skew', 'clock drift'],
    text: `\`373=10\` (SendingTime accuracy problem) means **SendingTime (52)** is too far from the receiver's clock, often more than two minutes.

- Sync both machines with NTP.
- Make sure tag 52 is in UTC, not local time. An error of whole hours is nearly always this.
- On a resent message (\`43=Y\`), OrigSendingTime (122) must not be later than SendingTime (52).`,
    related: ['Time format for SendingTime', 'List all values of tag 373'],
  },
  {
    id: 'compid', subject: 'SenderCompID', ask: ['compid', 'compid problem', 'comp id problem', 'compid wrong'],
    text: `**SenderCompID (49)** and **TargetCompID (56)** name the two ends of a session, and they swap over on the way back: your 49 is their 56.

A CompID problem (\`373=9\`) means one of them is not what the receiver has set up. Check for swapped values, upper and lower case, a test ID in production, and a missing SubID (50 or 57) or OnBehalfOfCompID (115).`,
    related: ['What is OnBehalfOfCompID?', 'Who sends the logon first?'],
  },
  {
    id: 'settlement', subject: 'SettlDate', ask: ['settlement', 'settle date', 'settlement cycle', 'when trade settle'],
    text: `Settlement is when cash and securities change hands after a trade.

- **SettlType (63)**: \`0\` regular, \`1\` cash (same day), \`2\` next day, \`3\` T+2, \`4\` T+3.
- **SettlDate (64)**: the exact date, \`YYYYMMDD\`, needed when a special date is agreed.

Regular settlement depends on the market: US equities settle on T+1, and many others on T+2. Ask about one exchange to see its cycle.`,
    related: ['Settlement cycle on NYSE', 'List all values of tag 63'],
  },
  {
    id: 'fix-files', subject: 'Custom dialect', ask: ['custom tag', 'custom field', 'custom enum', 'custom dialect', 'dialect enum', 'user defined tag', 'quickfix xml', 'data dictionary', 'upload xml'],
    text: `Counterparties add their own tags, usually in the range **5000 to 9999**; from FIX 5.0 also 10000 and up for use inside one firm. Their meaning is in that counterparty's rules of engagement, not in the standard.

To teach me yours, open **Custom Dialect** in FIXify and load the QuickFIX XML file. I then use its names and values, and so do the other tools.`,
    related: ['What is a repeating group?'],
  },
  {
    id: 'versions', subject: 'FIX versions', ask: ['fix version', 'version different', '4.2 4.4', 'fixt', 'fix 5.0 different'],
    text: `The versions you will meet most:

- **FIX 4.2**: still very common for equities. Fills use \`150=1\` and \`150=2\`, and ExecTransType (20) exists.
- **FIX 4.4**: fills use \`150=F\`, tag 20 is gone, and there is better support for parties, multileg orders and post-trade.
- **FIX 5.0**: the session layer is split off as **FIXT 1.1**, so messages start with \`8=FIXT.1.1\` and the application version travels in ApplVerID (1128).

Both sides must agree on the version before the first logon.`,
    related: ['What is ApplVerID?', 'ExecType vs OrdStatus'],
  },
];

/** One line on the messages people ask about most. */
export const MESSAGE_NOTES = {
  0: 'Sent when a side has been quiet for HeartBtInt (108) seconds, to show the connection is alive.',
  1: 'Asks the other side to answer with a Heartbeat that repeats TestReqID (112).',
  2: 'Asks for missed messages to be sent again.',
  3: 'Refuses a message that breaks the FIX rules. The reason is in tag 373.',
  4: "Moves the receiver's expected sequence number forward.",
  5: 'Ends the session.',
  6: 'Tells others that a firm is interested in buying or selling, without a firm order.',
  8: 'The broker or exchange tells you what happened to an order: accepted, filled, canceled, rejected and so on.',
  9: 'Refuses a cancel or a change. The reason is in tag 102.',
  A: 'Opens the session and sets the heartbeat interval.',
  D: 'Sends one new order.',
  E: 'Sends a list of orders to be handled together, such as a basket.',
  F: 'Asks for the rest of an order to be canceled.',
  G: 'Changes a live order, such as its price or quantity.',
  H: 'Asks for the current state of an order. The answer is an Execution Report with 150=I.',
  J: 'Splits a filled block order across accounts.',
  P: 'Accepts or refuses an allocation.',
  R: 'Asks for a quote.',
  S: 'Gives a bid, an offer or both.',
  V: 'Subscribes to market data, or asks for one snapshot.',
  W: 'The full market picture for one instrument.',
  X: 'Changes since the last market data message.',
  Y: 'Refuses a market data request.',
  j: 'Refuses a valid message that the receiver does not support or allow. The reason is in tag 380.',
  AE: 'Reports a completed trade between the parties, or to a venue or regulator.',
  AK: 'Confirms the details of an allocated trade.',
  AS: 'Reports how a trade was allocated.',
};

/** What to do about the most common reject codes. */
export const CODE_ADVICE = {
  '103=0': 'The broker chose not to accept it. Read Text (58), or ask the broker.',
  '103=1': 'Check Symbol (55) and any SecurityID (48) with its source (22). Venues differ in how they write tickers.',
  '103=2': 'Send it again during the session, or use an order type that the pre-open accepts.',
  '103=3': 'The size or value is above a limit set for your account. Reduce it, or ask the broker to raise the limit.',
  '103=5': 'The broker does not know the order you refer to. Check OrigClOrdID (41).',
  '103=6': 'This ClOrdID (11) was used before. Every order, change and cancel needs a new one.',
  '103=11': 'The venue does not support this combination, such as the order type with the time in force.',
  '103=13': 'Check the lot size and the smallest quantity for this instrument.',
  '103=18': 'The price does not fit the tick size for this instrument.',
  '102=0': 'The order was already filled or finished. Look for the last Execution Report.',
  '102=1': 'Check OrigClOrdID (41): it must be the latest accepted ClOrdID.',
  '102=3': 'An earlier cancel or change is still open. Wait for its answer.',
  '373=0': 'RefTagID (371) names the tag. It does not exist in this FIX version.',
  '373=1': 'RefTagID (371) names the tag that is missing.',
  '373=2': 'The tag exists, but not in this message type. See 371 and 372.',
  '373=5': 'The value of the tag in RefTagID (371) is out of range or not in its list of values.',
  '373=6': 'The tag in RefTagID (371) has the wrong format, for example text where a number belongs.',
  '373=9': 'SenderCompID (49) or TargetCompID (56) is not what the receiver has set up.',
  '373=10': "SendingTime (52) is too far from the receiver's clock. Sync the clock and check that the time is in UTC.",
  '373=11': 'The receiver does not know this MsgType (35).',
};

/** When a field that a dictionary calls optional is needed after all. */
export const NEEDED_WHEN = {
  44: 'Needed when OrdType (40) is a limit type: `2` or `4`.',
  99: 'Needed when OrdType (40) is `3` Stop or `4` Stop limit.',
  41: 'Needed on a cancel (`35=F`) and a change (`35=G`), to name the order they act on.',
  126: 'Needed, or ExpireDate (432), when TimeInForce (59) is `6` Good till date.',
  432: 'Needed, or ExpireTime (126), when TimeInForce (59) is `6` Good till date.',
  122: 'Needed when PossDupFlag (43) is `Y`.',
  114: 'Many US brokers need it when Side (54) is `5` Sell short.',
  64: 'Needed when the settlement date is not the regular one.',
  112: 'Needed on a Heartbeat that answers a Test Request.',
  371: 'Used on a Session Reject to name the tag at fault.',
  58: 'Never needed by the standard, but always worth filling on a reject.',
};
