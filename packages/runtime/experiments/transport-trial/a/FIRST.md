# Edition one

Each example is a raw row in the common envelope. Map fields as specified and apply all canonical constraints. In this edition ts is numeric Unix milliseconds divisible by 1000, mapped to at in seconds.

## requests via read_text_file

`rq-ledger` is equivalent. `rq-active` changes history to "running_only".

```json
{"id":"J","ack":"A","ts":93000,"owner":["red","sync"],"from":"hq","priority":1,"paused":false,"cpu":"640m","rtt":20}
```

id → event, ack → receipt, owner → [tenant,job], from → home, priority 1/2 → P1/P2, paused true/false → HOLD/RUN. cpu is a positive decimal integer string followed by lowercase m, no leading zeros, giving need. rtt → limit. Reject cpu "0.64" without the required unit.

## routes via git_show

`rt-policy` is equivalent. `rt-ping` changes delay to "one_way".

```json
{"commit":["R","B",93000],"account":"red","to":{"site":"dr","name":"c"},"access":"yes","micros":18000,"tax":125}
```

commit → [event,receipt,ts], account → tenant, to.site/name → region/pool, access "yes"/"no" → ALLOW/BLOCK, micros → delay by exact division by 1000, tax → extra. Reject 18001 micros.

## pools via open_nodes

`cp-headroom` is equivalent. `cp-size` changes cpu to "installed".

```json
{"node":["dr","c"],"change":{"ref":"P","ticket":"C","ts":93000},"mode":1,"free":[2,7]}
```

node → [region,pool], change.ref/ticket → event/receipt. mode 1/0 → OPEN/DRAIN. free is [nonnegative whole cores, remaining millicores 0..999] giving spare. Reject boolean true for mode.
