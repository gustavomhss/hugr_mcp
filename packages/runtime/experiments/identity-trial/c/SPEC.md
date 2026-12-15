# Harbor export pool

`harbor/settle@1` settles a batch of quarter-hour energy exports under capped purchase offers. Resolve exactly two roles in order, `meters` then `offers`. Both must attest to their full claim maps (exact string values).

- meters `{"direction":"export","history":"all","clock":"receipt","interval":"start"}` gives export readings including every correction and void, timestamped by receipt and identified by interval start.
- offers `{"market":"export","history":"all","clock":"receipt","quota":"batch"}` gives export purchases including every revision and withdrawal, timestamped by receipt, with a quota per offer for this batch.

Use only a matching complete envelope `{org,snapshot,profile,complete,rows}` per role. The first two fields must equal the host values, profile must equal the chosen profile ID, complete must be boolean true and rows an array, possibly empty. Validate both feeds before settlement. Reject the whole request on invalid data, even outside the requested scope or cutoff. Never infer semantic equivalence from a tool name or ID.

## Contract

Shapes are exact JSON objects or fixed tuples as shown, with all fields mandatory. No coercions beyond specified mappings. Identifiers are case-sensitive nonempty strings matching `[A-Za-z0-9._:|-]+` in full. Compare by ASCII code, shorter prefix first. All numbers are nonnegative safe integers. Times are UTC minutes from the same epoch. No local offsets.

Business input is `{cutoff,slots:[{grid,port,start},...]}`. Slots are a nonempty list of distinct triples. Grid and port together identify a connection. Every slot and meter start is divisible by 15.

Canonical rows follow. Event, audit, grid, port and plan are identifiers. Posted is receipt time.

- meters `{event,audit,grid,port,start,posted,state,amount,unit}`. State is `actual`, `estimate` or `void`. Unit is `mWh` or `Wh`. Multiply Wh by 1000 for mWh. Converted amount is at most 10000000000.
- offers `{event,audit,grid,port,plan,posted,state,from,to,rate,basis,cap}`. State is `live` or `withdrawn`. Time band satisfies from < to. Rate in integer microcredits per `kWh` or `MWh` (basis) and cap in mWh are each at most 10000000000. Zero is valid. Voids and withdrawals carry all fields.

Enforce these three independent unique keys per feed across all its rows, in order. Compare compound keys component by component. Delimiters can occur inside identifiers.

- meters `[["event"],["grid","port","start","posted"],["audit"]]`
- offers `[["event"],["grid","port","plan","posted"],["audit"]]`

## Settlement

1. Keep rows posted at or before cutoff. For each connection keep the latest meter per start and latest offer per plan by posted, before filtering on state or band. Each revision replaces the entire previous row.
2. Process requested slots only, by ascending start, grid, port. Return `{"decisions":[...]}` in **original input order**. Each element is exactly `{result,meter,offers,winner,micros}`. Meter is the selected meter event or null. Offers is an ordered array of offer event IDs. Default to [] for offers, null for winner and 0 for micros.
3. Missing meter gives result `missing`. Otherwise void gives `void`, estimate gives `estimate`, then zero actual gives `empty`. Stop that slot on the first such result.
4. For positive actuals list **all** live offers at this connection covering the full interval [start,start+15) inside [from,to), including exhausted offers. Rank by higher exact price per MWh (multiply kWh rates by 1000), then earlier to, then smaller plan. No candidates gives `uncovered`.
5. Pick the first ranked candidate whose remaining quota fits the entire amount. If none fits, result is `limited`. Never split. Each selected live revision starts with its own full cap. Only a win deducts the exact amount. On success return `sold`, winner equal to the winning event and micros equal to amount in mWh times price per MWh divided by 1000000000, rounded once to the nearest integer with exact halves going to the even integer. Products may exceed safe integer precision. Even a zero payout consumes quota.
