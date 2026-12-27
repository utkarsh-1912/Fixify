# Rebuilding the message generator, algorithm analysis and rejection analysis

**Why:** the three rely on hand-written templates, votes and keyword matching. They should be real, tested engines.
**Order:** generator, then analysis, then the counterparty twin. Each is separate and usable alone.
**Rules for all three:** keep the page layout, saved data and the Gemini option. The old engine stays until the new one passes its tests. No new runtime dependencies.

## 1. Message Generator
- Every message type in the dictionaries, FIX 4.0 to 5.0 (5.0 uses FIXT.1.1 for the session).
- Required fields shown first, optional ones added on demand; values checked by type, allowed values and the common conditional rules (limit price, stop price, and so on).
- The dictionaries omit repeating groups, and from 4.3 on also shared blocks such as Symbol and OrderQty. A small supplement adds these for the common messages. Other messages that need a group say so on the page.
- Scenarios: session, new-to-filled, cancel, replace, reject, cancel too late. Both sides, own sequence numbers.
- Faults: one deliberate error per message, with the reaction a correct engine should have.

## 2. Algorithm analysis (Multi-Algo Studio)
- A signal on one bar trades at the next bar's open, with fees and slippage.
- Settings are chosen on earlier data and scored on later data, next to buy-and-hold.
- "Confidence" becomes the measured past hit rate, shown with its sample size, or nothing when there are too few signals.
- Research tool only: no promise of profit, and the simulated-price warning stays.

## 3. Counterparty Twin (replaces the planned small BERT)
The language model was dropped: after 1,800 training steps it had learned very little, and it would only have been a small step up from keyword matching.
- Learns from a log which orders, changes and cancels a counterparty rejects. A rule is stated only if no accepted order contradicts it and it is unlikely to be luck. Every rule links to its messages; the rest is listed as not explained.
- Scores itself: rules from the first 70% of the log are tried on the rest.
- Checks an order before it is sent: accepted, rejected and why, or not sure.
- Changes: finds rules that began or ended during the log. A rule that began is used for new orders.
- Practice: answers orders with the counterparty's own past answers, adapted to the new order.
- Everything runs in the browser. Tested on made-up logs only; a real, sanitized log is still needed.

## Approaches considered
- **Own engines, one at a time (chosen):** testable and reversible.
- **Extend the current code:** quicker, but keeps the templates and vote logic.
- **Ready-made model or trading library:** less work, but not from scratch.
