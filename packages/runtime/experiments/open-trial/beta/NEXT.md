# Replacement providers

The example rows map to the same canonical examples in SPEC. Keep all canonical constraints and decision rules.

## bursts via open_nodes

Profile `strand-5` has the required bursts claims. Profile `strand-3` differs only in `history` = `latest` (earlier revisions omitted).

```json
{"node":"B1","key":["RUN4",2],"postedAt":89,"active":true,"ownerId":17,"meter":{"engine":"G","finish":80,"micros":1001000}}
```

node → eid, key is exactly [job,version], postedAt → posted, boolean active true / false → live / void. ownerId is integer 0–9999 padded on the left with zeros to form tenant. meter.engine C / G → CPU / GPU. meter.finish → end. meter.micros must be a positive integer multiple of 1000 up to 999999999000. Divide by 1000 for millis. Reject e.g. `"micros":1001001`.

## passes via read_query

Profile `delta-2` has the required passes claims. Profile `delta-8` differs only in `subject` = `wallet` (pooled account records).

```json
{"event_id":"P1","pass_id":"FLEX","revision":"1","written":70,"status":"I","bill_to":"0017","engine":"*","from_sec":80,"length_sec":19,"capacity":"6cr"}
```

event_id → eid, pass_id → pass, revision is a decimal string for version, written → posted, status I / X → live / void. bill_to is the tenant string unchanged. engine c / g / * → CPU / GPU / ALL. from_sec → start, positive length_sec added to start gives stop. capacity is decimal credits immediately followed by cr. Reject e.g. `"engine":"all"`.
