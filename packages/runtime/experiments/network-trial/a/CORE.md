# Quayside transfer desk

Input is exactly `{"at":T}`, an integer tick from 0 through 1000000. Three complete journals follow in fixed role order. Each row is a JSON object with exactly the listed fields in the given canonical order. All fields required. ID means a nonempty ASCII string fully matching `[A-Za-z0-9:.-]{1,32}`. Every field is an ID except state (exact string enum) and the integers below. Bounds are inclusive, no nulls.

1. **loads** — event, receipt, port, box, rev, posted, state, dest, ready, due, value. State is "booked" or "void". Claims `{"basis":"port-box","promise":"arrival","weight":"commercial-value"}`.
2. **trains** — event, receipt, port, run, rev, posted, state, dest, gate, eta, slots. State is "listed" or "cancelled". Claims `{"basis":"port-run","cutoff":"inclusive","capacity":"boxes"}`.
3. **alerts** — event, receipt, port, bulletin, rev, posted, state, target, start, end, loss, delay. State is "issued" or "lifted". Claims `{"basis":"port-bulletin","window":"gate-half-open","effects":"additive"}`. Target may also be the literal "*" meaning every run at this port.

Integers are posted, ready, due, gate, eta, start, end (0..1000000), rev and value (1..1000000), slots, loss and delay (0..1000000). Require ready <= due, gate <= eta, start < end wherever present. Each journal independently requires unique tuples in this order — (event), (receipt), then (port,box,rev) for loads, (port,run,rev) for trains or (port,bulletin,rev) for alerts. Compare components exactly, case sensitive. There is no foreign key requirement.

## Snapshot at tick t

Within each journal group on the first two fields of its third unique tuple. Among rows with posted <= t take greatest rev per group, regardless of posting order. Only booked, listed and issued winners respectively are active. Older revisions never reappear after a withdrawal unless reconstructing an earlier snapshot. No visible winner means absent. Unless specified use t = T.

An active alert covers a train if ports match, target equals run or "*", and start <= gate < end. Subtract all covering losses from slots, flooring the result at zero. Add all covering delays to eta to get arrival. Gate never moves. Coverage includes zero effects.

An option for an active load is an active train with identical port and dest, positive remaining slots after alert losses, gate >= both ready and t, and arrival <= due. Evaluate each load independently unless allocating slots explicitly. All arithmetic is exact integer arithmetic. Order strings by ascending ASCII bytes, shorter prefix first. Compare tuples and lists lexicographically by their elements, integers numerically. Use exact output fields, no extra metadata. All evidence IDs denote winning rows in the relevant snapshot.
