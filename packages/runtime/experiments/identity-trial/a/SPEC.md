# Illustration royalty clearing

`ink/settle@1` divides each requested print run's royalty pool among the illustrators of a single plate. Read roles in order, `pools` then `splits`. This is a calculation only.

## Contract

Input is `{"asOf":700,"runs":[["North","R1"],["North","R2"]]}`. asOf is an inclusive posting day. runs is a nonempty ordered array of distinct [press,run] pairs. The host supplies org and snapshot separately. Each provider returns one JSON envelope `{org,snapshot,profile,complete,rows}` matching both host values and the selected profile exactly, with complete equal to boolean true and rows an array (possibly empty). Require all fields and exact layouts, types and tuple lengths throughout. Reject invalid input or source data as a whole, including any invalid row outside the requested runs or cutoff.

Required semantic claims by role, after provider conversion

- pools `{"history":"all_revisions","unit":"usd_cent","scope":"press_run"}`
- splits `{"history":"all_revisions","unit":"basis_point","scope":"series_plate_payee"}`

These describe complete revision history including reversals, normalized value units and the identity whose revisions compete. Provider guides bind profiles to claims. Only declared equivalents qualify. Each near miss omits earlier revisions, so it cannot support historical settlement.

## Canonical rows

- pools `{event,trace,press,run,rev,posted,series,plate,used,cents,state}`, state string LIVE or VOID.
- splits `{event,trace,series,plate,payee,rev,posted,start,end,bps,state}`, state string ON or OFF.

All numbers are JSON safe integers. Days (posted, used, start, end, asOf) count UTC days since 1970-01-01, from 0 to 1000000 inclusive. Require used <= posted and start < end. rev is positive, cents is nonnegative, bps is 1 through 10000 inclusive. All other fields except state are nonempty case-sensitive ASCII identifiers matching `[A-Za-z0-9:_-]+` in full. Compare literally, without trimming or numeric interpretation. Reversals also carry all fields.

Enforce these three independent unique keys on **all** rows within each role, in this order

- pools `[event]`, `[press,run,rev]`, `[trace]`
- splits `[event]`, `[series,plate,payee,rev]`, `[trace]`

event identifies a posting and trace reconciles to a separate accounting entry. Compare tuples component by component. A colon can occur inside an identifier.

## Answer

Return `{"decisions":[{"status":"PAY","pool":"u9","splits":["v8","v1"],"payments":[["A",12],["B",11]]}]}` in request order, one object per run. Example shows one run. Always include all four fields. payments is empty unless PAY.

1. For both roles discard postings after asOf, then keep highest rev per scoped identity (compound key without rev). Revision order can differ from posting order.
2. No surviving pool for the pair gives MISSING with pool null. Otherwise pool is its event ID. VOID gives VOID. In both cases splits is empty and processing of that run stops.
3. For LIVE, match the winning pool's exact (series,plate). List all matching winning split event IDs in splits, sorted by **payee** ascending ASCII order, including OFF and out-of-window winners. Only ON winners with start <= used < end participate. Never fall back to older revisions.
4. No participants gives EMPTY. Total participating bps below 10000 gives SHORT, above gives OVER. Exactly 10000 gives PAY, even for zero cents.
5. For PAY, allocate floor(cents × bps / 10000) to each participant. Assign leftover cents one per participant in descending order of exact division remainder, breaking ties by ascending ASCII payee. Use exact integer arithmetic even for intermediate products. Return [payee,centsAllocated] for every participant including zero allocations, sorted by ascending ASCII payee.
