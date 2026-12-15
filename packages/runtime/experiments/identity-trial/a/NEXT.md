# Replacement adapters

Use the same SPEC. Each equivalent profile carries exactly its role's SPEC claims. Each near miss changes only `history` to `"latest_only"` and uses the same row layout.

## pools via open_nodes

Equivalent `bindery/postings@2`, near miss `bindery/closing@2`.

```json
{"id":"e71","audit":["j2",7,203],"press":"Q","item":{"number":"08","plate":"L4","collection":"C","day":191},"value":[18,2],"flag":1}
```

id → event, audit is [trace,rev,posted], press unchanged. item contains number → run, plate, collection → series and day → used. value is [whole dollars,remaining cents], both nonnegative integers with remaining cents <100. Combine exactly to cents. Integer flag 1 → LIVE, 0 → VOID. Reject e.g. flag `true`.

## splits via read_query

Equivalent `studio/changes@2`, near miss `studio/roster@2`.

```json
{"receipt":"j13","change":{"id":"e5","day":199,"sequence":2},"party":["W","C","L4"],"term":{"first":175,"length":29},"ppm":125000,"withdrawn":false}
```

receipt → trace. change maps id → event, day → posted, sequence → rev. party is [payee,series,plate]. term contains first → start and positive integer duration length in days, end = first + length. ppm is integer parts per million divisible by 100, bps = ppm / 100. Boolean withdrawn false → ON, true → OFF. Reject e.g. ppm `125001`.
