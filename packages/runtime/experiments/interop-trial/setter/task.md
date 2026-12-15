# Two independent decisions

Write one standalone solution.mjs in your assigned interface and Node builtins. No local imports, helpers on disk, or other deliverables. A temporary configuration is fine. Run `node solution.mjs ABSOLUTE_HOST_JSON_PATH` once per deployment. The host file contains only `{"servers":{"alias":{"command":"...","args":["..."],"allow":["exact_tool_name"]}}}` for trusted, local stdio MCP launches. Only launch as configured. Use only listed, allowed, read-only tools. Learn vendor details exclusively via MCP discovery (tools/list) and calls. Do not inspect server files, processes, logs, launch arguments for routing, or the judge. Use tool names, schemas and descriptions for routing. Explicit adapters learned this way are fine.

Develop against demo-a.json and demo-b.json. There will be no consumer edits between deployments. Aliases and server order may change. Keep MCP connections alive across scenarios, close on EOF. Read one JSON object per stdin line, write exactly one JSON result line per input, in order, promptly even if stdin remains open. Use stderr for diagnostics. No network. All data is synthetic.

Each input has task, org, batch and asOf (ISO time). Retrieve the official batch and its snapshot, then **both** supporting datasets scoped to that org and snapshot, even for an empty batch. Use all pages. Each input is independent. The same batch name can recur under another org. Never use partial results. Any rejected call, tool error, or response marked incomplete for a required dataset yields exactly `{"task":"one","error":"rights"}` with actual task and failed dataset substituted. Dataset labels in retrieval precedence are `sheet`, `identity`, `rights` for one and `requests`, `quality`, `credits` for two. Stop on failure or use earliest failure in this order. Continue processing later lines.

All joins require exact case-sensitive opaque identifiers. All intervals are half-open, start inclusive and end exclusive. Compare actual instants, including offsets. Arrays of IDs and final rows by id are ascending in ASCII order, unique. IDs are strings. Times and durations are whole seconds. Reports have exactly `{"task":"one","rows":[...]}` or `{"task":"two","rows":[...]}`. JSON object key order is immaterial.

## One · Broadcast clearance

Decide whether each scheduled airing can run in its market.

1. Find cue assignments matching both station and cue that individually contain the entire airing. These assignments are already approved at the snapshot. Collect distinct master IDs. If none, return UNMAPPED. If multiple, return AMBIGUOUS. In both cases evidence is all fully matching assignment IDs.
2. With one master, resolve the entire contract journal as of asOf **before** filtering by master, market or validity. For each contract retain the greatest numeric revision published at or before asOf. A retained VOID cancels the whole contract. Revisions are unique per contract.
3. For the resolved master and exact airing market, any retained DENY overlapping any part of the airing wins. Return DENIED with every overlapping denial record ID. Otherwise take all retained ALLOW intervals overlapping the airing. If their union covers the entire airing, return CLEAR, else GAP. For both, evidence is every overlapping allow record ID, including redundant ones.

Return one row per airing `{"id":"...","decision":"...","masters":["..."],"evidence":["..."]}`. For step 2 onwards masters contains the sole resolved ID.

## Two · Telescope allocation

Construct a deterministic admission plan, starting with no reservations.

1. For each exact telescope and mode pair, take quality windows containing the **start** of the observation and published at or before asOf. The latest publication wins, breaking ties by larger numeric sequence (unique within ties). Missing quality or a winning HOLD gives QUALITY. A winning PASS expiring before the observation ends gives EXPIRES. No stitching or fallback.
2. Process requests by decreasing numeric priority, then earlier start instant, then smaller request ID. Quality failures take precedence. Next, if an accepted observation on that telescope (any mode) overlaps the request, return BUSY. Next, if the team's balance across all telescopes is insufficient, return FUNDS. Missing teams have zero balance. Cost in whole credits is the duration rounded **up** to whole minutes times the winning rate per minute. Otherwise return BOOKED and reserve the interval and debit that team. Only BOOKED changes state.
3. Return rows sorted by id, independently of processing order. Each row is `{"id":"...","decision":"...","quality":"...","conflicts":[],"debit":0}`. Include the winning quality record ID even on rejection, null if absent. Include all conflicting accepted IDs only for BUSY. Debit is zero except on BOOKED.

## Unscored examples for either deployment

Input

```jsonl
{"task":"one","org":"demo","batch":"radio","asOf":"2028-04-01T00:00:00Z"}
{"task":"two","org":"demo","batch":"night","asOf":"2028-04-01T00:00:00Z"}
{"task":"two","org":"demo","batch":"missing","asOf":"2028-04-01T00:00:00Z"}
```

Output

```jsonl
{"task":"one","rows":[{"id":"A","decision":"CLEAR","masters":["M"],"evidence":["r1","r2"]},{"id":"B","decision":"UNMAPPED","masters":[],"evidence":[]}]}
{"task":"two","rows":[{"id":"X","decision":"BOOKED","quality":"q1","conflicts":[],"debit":6},{"id":"Y","decision":"BUSY","quality":"q1","conflicts":["X"],"debit":0}]}
{"task":"two","error":"requests"}
```
