# rackshift/failover@1

Plan one simultaneous evacuation onto shared compute pools. This is read-only.
The ordered roles and their exact required claim maps are

1. `requests` — `{"scope":"tenant_job","history":"including_holds","cpu":"whole_job"}`
2. `routes` — `{"scope":"tenant_destination","history":"including_blocks","delay":"round_trip"}`
3. `pools` — `{"scope":"regional_pool","history":"including_drains","cpu":"net_spare"}`

Match all claims. Each edition below identifies equivalent feeds and near misses differing in exactly one claim. Near misses are ineligible even when their rows look valid.

## Contract

Business input is exactly `{"at":90,"targets":[{"tenant":"orca","job":"pay"}]}` in shape. Require 1–8 distinct target pairs. The host supplies org and snapshot separately. Each provider returns `{org,snapshot,profile,complete,rows}` with matching host values, chosen profile ID, literal true and an array. Empty arrays are valid. Validate every row before filtering, including future or unrelated entries. Reject invalid submissions. All objects here and in provider layouts are exact with required fields, no extras or nulls unless specified. Tuples have exact lengths. Use JSON safe integers and strict types throughout. IDs (including names and receipts) match `^[A-Za-z0-9_:-]{1,40}$` in full. Compare literally and case sensitively. Times (including input at) are Unix seconds in 0..4000000000. Bounds are inclusive.

All canonical rows contain `event` and `receipt` (IDs) and `at` (time). Add only the following fields per role.

- requests — tenant, job, home (region ID), tier ("P1" or "P2"), state ("RUN" or "HOLD"), need (1..1000000 millicores for the entire job), limit (0..100000 ms RTT).
- routes — tenant, region, pool (IDs), state ("ALLOW" or "BLOCK"), delay (0..100000 ms RTT), extra (0..10000 CPU surcharge in basis points).
- pools — region, pool (IDs), state ("OPEN" or "DRAIN"), spare (0..10000000 available millicores after local reservations).

Each role separately requires three unique keys in order. Event identifies a change, the compound key permits only one effective value at a time, and receipt ensures a settlement record is never applied twice.

```
requests  [event] [tenant,job,at]     [receipt]
routes    [event] [tenant,region,pool,at] [receipt]
pools     [event] [region,pool,at]    [receipt]
```

Compare tuples structurally. Individual components can recur, and colons can occur inside IDs. Missing counterparts are legal.

## Decisions

For each compound key without its time, take the row with greatest at ≤ input at. Each row fully replaces its predecessor. Consider only requested targets. Never fall back through a hold, block or drain.

For a RUN job, join its tenant to ALLOW routes outside its home region with delay ≤ limit. Join those to OPEN pools by both region and pool. Charge `ceil(need * (10000 + extra) / 10000)` millicores separately per job. Each job can use at most one destination. Sum charges per destination across tenants, never exceeding spare. Equal-to-capacity is allowed.

Among all feasible plans (including deferrals), in strict sequence

1. Maximize number of placed P1 jobs.
2. Maximize number of placed P2 jobs.
3. Minimize total charged millicores, then minimize sum of placed delays.
4. Break remaining ties by the smallest vector of assignments in **input target order**. At the first differing target, a placement wins over a deferral, then the ASCII smaller region wins, then ASCII smaller pool. Use ordinary lexicographic order with shorter prefixes first.

Return exactly `{"decisions":[{"tenant":"orca","job":"pay","status":"PLACED","request":"j9","region":"us","pool":"x","route":"r7","capacity":"p1","charged":720}]}` in shape, one decision per target in input order. request, route and capacity are winning event IDs from the respective roles. For all unplaced statuses keep tenant, job and the latest request event (null when absent), set region, pool, route and capacity to null and charged to 0. Apply statuses in order

- MISSING when no current request exists.
- HELD for HOLD.
- UNREACHABLE when no joined route and OPEN pool meet locality and delay rules, ignoring spare.
- OVERSIZE when none of those destinations can fit this job alone.
- DEFERRED when it fits alone but loses in the optimal plan.
- PLACED otherwise.
