# Press reservations · forge/press@1

Plan a shift from three independent histories. Read roles in order. Required exact claim maps are

1. `orders` — `{"scope":"site_job","history":"including_void","due":"inclusive_finish"}`
2. `routes` — `{"scope":"site_part_model","history":"including_off","duration":"nominal_seconds"}`
3. `slots` — `{"scope":"site_press_slot","history":"including_hold","speed":"percent_of_nominal"}`

Each edition lists equivalent profiles with these claims and incompatible profiles differing by one claim. Match semantics by claims, never by profile name. Require a complete envelope `{org,snapshot,profile,complete,rows}` with host org and snapshot, selected profile ID, literal true and an array (possibly empty). Reject any mismatch or invalid data. Read only.

## Data contract

Input is exactly `{asOf,allowAlt}` where asOf is an integer 0..1000000 and allowAlt is boolean. For example `{"asOf":305,"allowAlt":true}`. All objects have exactly the indicated properties. Arrays representing tuples have exactly the given length. Require JSON types without coercion. Numbers are safe integers. All canonical rows have the following mandatory fields, in any property order.

|role|fields|unique business key in order|
|---|---|---|
|orders|event, site, job, tick, ref, part, ready, due, tier, state|site, job, tick|
|routes|event, site, part, model, tick, ref, seconds, mode|site, part, model, tick|
|slots|event, site, press, slot, tick, ref, model, open, close, speed, state|site, press, slot, tick|

- tick is an update sequence 0..1000000. ready, due, open, close are shift minute offsets 0..1440, with ready < due and open < close. seconds is 1..86400. speed is 1..400.
- tier is "rush" or "normal". Order state is "live" or "void". Route mode is "main", "alt" or "off". Slot state is "free" or "hold".
- Remaining fields are case-sensitive nonempty strings containing only ASCII letters, digits, colon, underscore and hyphen. Leading zeros matter. Compare strings in ASCII order.
- Within each role enforce three unique keys in order, [event], the listed business tuple, [ref] (independent audit receipt). Validate all rows and keys before filtering, including future or inactive rows. Compare tuple components independently. A colon may belong to any identifier.

## Decisions

In each role discard tick > asOf. For every business tuple excluding tick keep only its greatest remaining tick. Never fall back from a cancellation or denied route. Ignore identities with no retained row. Process all sites in a single plan.

For each retained live order join on (site, part) to retained main routes and, if allowAlt, alt routes. Join each such route on (site, model) to retained free slots. A candidate starts exactly at max(ready, open). No shifting later. Its finish is start plus ceil(seconds × 100 / (60 × speed)) in minutes. Keep it only if finish ≤ due and finish ≤ close.

Choose a global plan with at most one candidate per order and at most one order per slot. On the same (site, press), chosen runs must have disjoint [start, finish) intervals even across models. Touching endpoints are legal. Only actual runs occupy time. Optimize in this strict priority order

1. Maximize rush orders booked.
2. Maximize all orders booked.
3. Minimize booked alt routes counted per use.
4. Minimize sum of booked finish minutes.
5. Minimize lexicographically the sequence of per-order tuples in decision order. Use [0, route event, slot event] for bookings and [1] otherwise. Compare components in turn.

Return exactly `{"decisions":[...]}`, one entry per retained order sorted by (site, job) ascending. Each entry is exactly `{order,status,route,slot,start,finish}`. order is the order event ID. A "BOOK" entry supplies the chosen route and slot **event IDs** and integer minutes. Otherwise set all four of route, slot, start, finish to null and assign the first applicable status

- "VOID" if the order is void
- "NO_ROUTE" if it has no permitted retained route
- "NO_FIT" if it has no candidate before contention
- "BUMPED" if feasible in isolation but omitted from the winning plan.
