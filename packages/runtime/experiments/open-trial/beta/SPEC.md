# edge/offset@1

Simulate applying prepaid edge-compute passes to a batch of jobs. Resolve exactly two complete revision journals, in role order `bursts`, then `passes`. This is a fresh simulation per request. There are no earlier reservations to infer.

## Contract

Exact input example

```json
{"asOf":90,"requests":["RUN4","RUN2"]}
```

The application supplies `org` and `snapshot` separately. Each job in the nonempty, ordered, duplicate-free `requests` array is a token. A token consists of 1–16 uppercase ASCII letters or digits starting with a letter. `asOf` is an inclusive posting cutoff. All times use integer seconds on the same clock.

Required claim maps, unchanged between editions

* bursts `{"subject":"job","history":"revisions","meter":"elapsed"}` means per-job revision records of elapsed runtime before rounding.
* passes `{"subject":"pass","history":"revisions","balance":"issued"}` means per-pass revision records of full issued capacity.

Require the exact claims for each role. Provider documents list profiles and their claims. Near misses fail even with valid rows. Never infer semantics from profile names.

Both roles receive the exact JSON envelope `{"org":"LAB","snapshot":"S7","profile":"<profile ID>","complete":true,"rows":[]}`. Require the supplied org and snapshot, the selected profile ID, boolean true and an array of raw rows. Empty journals are valid. Reject invalid input, mismatches, incomplete data, malformed rows or duplicate keys before producing any decisions. Validate all rows, even future, superseded, cancelled and unrelated rows. All schemas are closed with every field mandatory. No implicit coercion, trimming or case folding. Numbers are JSON safe integers. Unless otherwise specified all numeric fields are 0 through 999999999 inclusive. Text formats must match the entire string. A decimal is ASCII digits without leading zeros except 0 itself.

## Canonical rows

```json
{"eid":"B1","job":"RUN4","version":2,"posted":89,"state":"live","tenant":"0017","tier":"GPU","end":80,"millis":1001}
{"eid":"P1","pass":"FLEX","version":1,"posted":70,"state":"live","tenant":"0017","tier":"ALL","start":80,"stop":99,"credits":6}
```

* Each role independently requires unique token evidence IDs `eid` and unique pairs (job, version) or (pass, version). Job and pass IDs are tokens. Version is positive. No continuity or posting order is guaranteed.
* State is exactly `live` or `void`. Tenant is exactly four ASCII digits including any leading zeros. Tier is `CPU` or `GPU`, with `ALL` also allowed for passes. Runtime `millis` is positive. Passes require start < stop. Zero credits is valid. No further temporal constraints.

## Decision procedure

1. In each role discard rows posted after asOf. For each job or pass keep the greatest **version** remaining, replacing the entire earlier record. A void pass disappears.
2. For each requested job, in precedence order, report `missing` if absent, `withdrawn` if void, `pending` if end > asOf. These cost zero, use no pass and cite only the surviving job eid if present.
3. Process remaining requested jobs by ascending end, then ascending job ID in ASCII order. Cost in credits is ceil(millis × weight / 1000), with CPU weight 1 and GPU weight 3. Multiply before rounding.
4. Candidates are surviving live passes for the same tenant covering the job's tier or ALL with start ≤ end < stop. Sort by ascending stop, then specific tier before ALL, then ascending pass ID in ASCII order. Include exhausted candidates. Each starts with its own credits. Choose the first candidate with sufficient remaining credits for the whole job. Deduct cost only from that pass and report `offset`. If none fits, deduct nothing and report `short` when candidates exist or `uncovered` otherwise. Keep the computed cost in both failures.
5. Return the following exact shape in **request order**, one decision per job. `using` is the selected pass eid or null. Evidence for processed jobs is job eid followed by **all** candidate eids in candidate order, even those after a match.

```json
{"decisions":[{"job":"RUN4","status":"offset","cost":4,"using":"P1","evidence":["B1","P1"]},{"job":"RUN2","status":"missing","cost":0,"using":null,"evidence":[]}]}
```
