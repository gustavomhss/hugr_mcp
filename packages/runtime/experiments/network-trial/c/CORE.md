# Certificate retirement ledger

The only business input is `{"at":T}`. T and all times are integers 0..1000000. Every row is an exact JSON object. All fields are required. Integers are safe, bounds inclusive. IDs are ASCII strings matching the entire pattern `[A-Za-z0-9:.-]{1,24}`. Enum strings are case sensitive. The first two fields in every list are IDs. The three journals in order are

1. `meterReads` — event, receipt, plant (ID), vintage (integer 2000..2099), stamp (time), kwh (integer 0..1000000), state (verified or void).
   Unique tuples in order are (event), (receipt), (plant,vintage,stamp).
   Claims `{"basis":"net-kwh","clock":"posted","scope":"plant-vintage"}`.
2. `certLots` — event, receipt, lot (ID), stamp (time), plant (ID), vintage (integer 2000..2099), first (integer 1..1000), count (integer 1..50), expires (time), state (valid or revoked).
   Unique tuples in order are (event), (receipt), (lot,stamp).
   Claims `{"basis":"serial-range","expiry":"exclusive","overlap":"lowest-lot"}`.
3. `retirementOrders` — event, receipt, buyer (ID), ticket (ID), stamp (time), plant (ID or literal "*"), vintage (integer 2000..2099), qty (integer 1..50), due (time), weight (integer 1..9), state (open or cancelled).
   Unique tuples in order are (event), (receipt), (buyer,ticket,stamp).
   Claims `{"basis":"whole-mwh","deadline":"inclusive","scope":"buyer-ticket"}`.

Check each unique tuple independently per journal across its entire history including future or inactive rows. Compare tuple components directly. IDs can contain colons. Ignore source order. Sort numbers numerically and strings by ASCII, shortest prefix first. All stated sorts ascend unless specified.

At a snapshot time t keep the greatest stamp ≤ t per revision identity (last unique tuple without stamp). Each revision replaces the entire previous row, with no fallback. A missing or void meter supports zero serials. A verified meter supports serials 1 through floor(kwh/1000) at its exact plant and vintage. A valid lot with t < expires claims supported serials from first through first+count−1. Each physical unit (plant,vintage,serial) belongs to the ASCII-smallest claiming lot. Discard unclaimed units. Each unit supplies exactly one MWh.

A unit matches an order at the same vintage and either the exact plant or an order plant of "*". Order identity means (buyer,ticket). Queue order is due, then decreasing weight, then buyer, ticket. Unit order is owning lot's expires, lot ID, then serial. Each task starts with a fresh ledger. Emit only the specified JSON object, with no extra fields.
