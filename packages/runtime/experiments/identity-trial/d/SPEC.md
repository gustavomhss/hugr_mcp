# Rail disruption desk • rail/rescue@1

Plan replacement journeys after a line closure. This is a simulation. Read exactly two roles in order, `parties` then `trains`. The business input is exactly `{"asOf":540,"transfer":12}` with both values configurable. asOf is a minute on the service day and transfer is the minimum minutes between trains (1–120). All clocks share a service day and zone. Minute 0 is midnight, 1439 is the final minute.

## Required semantics

Each role needs these exact string claims. Match by meaning using the edition's documented profiles. A near miss cannot answer, even for apparently unaffected records.

* parties `{"population":"disrupted","history":"all","budget":"whole_party"}` covers disrupted bookings with every revision and a spending cap for the entire party.
* trains `{"service":"nonstop","history":"all","seats":"remaining"}` covers nonstop train runs with every revision and seats still available before this simulation.

Both feeds must be JSON objects with exactly `{org,snapshot,profile,complete,rows}`. Require the host's org and snapshot unchanged, an equivalent profile for that role and edition, literal true completeness, and an array of rows (possibly empty). Reject the entire request on any malformed or mismatched input or duplicate key, including in future, superseded or inactive records. Never coerce, trim, fold case or ignore extra fields. Objects have exactly the specified keys and tuples exactly the stated length. Numbers throughout are JSON safe integers. All ranges inclusive.

## Canonical rows

Rows are flat objects. Both roles have `event, rev, audit, posted, state, from, to`. event is a source event ID, audit an independent settlement journal ID, rev a revision number (1–9999), posted a minute, from and to distinct station codes. Stations match `[A-Z]{3}` in full and join across feeds by exact equality. All IDs including agency, ref, rail and run are strings matching `[A-Z0-9][A-Z0-9:|-]{0,31}` in full. Leading zeros and punctuation matter.

* parties adds `agency, ref, rank, size, ready, by, budget`. state is "WAIT" or "VOID". rank 1–9, size 1–99 passengers, ready and by minutes with ready < by, budget 0–999999 cents.
* trains adds `rail, run, depart, arrive, seats, cents`. state is "RUN" or "OFF". depart and arrive are minutes with depart < arrive, seats 0–999 passengers, cents 0–999999 per passenger.

Each role independently requires three unique keys across all rows in order

1. event (evidence lookup)
2. (agency, ref, rev) for parties or (rail, run, rev) for trains (one statement per scoped revision)
3. audit (prevents replay of a journal entry with new identifiers)

Compare tuple components separately. For example ("U|V","W") and ("U","V|W") are different.

## Allocation and exact answer

Within each role discard rows with posted > asOf then select greatest rev per scoped pair (first two components of key 2). A higher rev wins regardless of posting order. Omit groups without a visible revision. OFF removes that run and VOID still needs a decision.

Process all selected parties in ascending rank then ASCII lexicographic event order (shorter prefix first). Return exactly `{"decisions":[{"request":"EX7","status":"BOOK","legs":["RX4"],"cost":380}]}` with one object per selected party in processing order. request and legs are winning revision event IDs, legs in travel order. Do not include other fields.

* VOID gives "VOID", empty legs and zero cost.
* For WAIT enumerate simple paths of 1–3 RUN trains from origin to destination without repeating a station. First departure must be at least max(ready, asOf), each next departure at least previous arrival plus transfer, final arrival at most by. Cost is size times the sum of cents. Require cost ≤ budget.
* Prefer earliest arrival, then lowest total cost, then fewest trains, then ASCII lexicographically smallest sequence of leg event IDs (compare element by element).
* If any such path has at least size seats remaining on **every** leg, choose the best among those, report "BOOK" with its legs and cost, and deduct size on every chosen leg before the next party. Never split a party or revisit earlier choices.
* Otherwise if paths exist ignoring capacity, report "FULL" with the best such path and its cost as evidence, deducting nothing. With no such path report "NONE", empty legs and zero cost.
