# Edition two

Use the same contract, keys and decision rules. All times here are canonical seconds. Examples show individual raw rows.

## requests via open_nodes

`work-journal` is equivalent. `work-pods` changes cpu to "per_replica".

```json
{"key":{"account":"ivy","service":"scan"},"revision":["D",220,"L"],"source":"in","class":"urgent","intent":"move","microcores":712000,"maxMs":35}
```

key.account/service → tenant/job. revision → [event,at,receipt], source → home, class "urgent"/"normal" → P1/P2, intent "move"/"stop" → RUN/HOLD, microcores → need by exact division by 1000, maxMs → limit. Reject 712001 microcores.

## routes via read_query

`edge-audit` is equivalent. `edge-site` changes scope to "regional_default".

```json
{"row":"E","posting":"M","valid":220,"path":["ivy","out","a"],"denied":false,"metrics":[34,"1.25%"]}
```

row → event, posting → receipt, valid → at, path → [tenant,region,pool], denied true/false → BLOCK/ALLOW. metrics gives delay and a percentage string representing extra. Require unsigned decimal with exactly two fractional digits, no redundant leading zeros, literal percent sign. Remove dot and percent to obtain basis points (1.25% gives 125). Reject "1.2%".

## pools via read_text_file

`fleet-changes` is equivalent. `fleet-live` changes history to "open_only".

```json
{"record":["N","F"],"when":220,"location":{"region":"out","rack":"a"},"status":"ready","milli":3210}
```

record → [receipt,event], when → at, location.region/rack → region/pool, status "ready"/"evacuating" → OPEN/DRAIN, milli → spare. Reject "draining" for status.
