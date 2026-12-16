At the agricultural cooperative's planning freeze, which satellite passes should we reserve for crop imagery, and how many strips should each acquire? Use the outstanding requests from growers, the forecast acquisition opportunities and the cooperatives' downlink entitlements. The input is {"at":100} with the freeze minute replaced as needed. All times use one absolute minute clock.

Reconstruct the plan as known at the freeze. Ignore publications after that minute. Among the remaining publications take the highest numbered revision independently for each request within a cooperative, each globally named pass, and each voucher within a cooperative and downlink pool. Each revision fully replaces its predecessor. Make these choices before testing quantities, coverage or dates.

Include every request with positive outstanding strips, even one past its deadline. A reduction leaves only the new quantity to fill. A pass can acquire for exactly one request if used, and a request can use at most one pass. The agricultural district must match, and acquisition must be strictly after the freeze and no later than the request deadline. Choose a positive whole number of strips up to both the outstanding quantity and the pass capacity. A zero capacity withdraws a pass.

For each cooperative and downlink pool, sum the grants less cumulative cancellations on all its vouchers valid at the freeze (start inclusive, end exclusive). Missing credit means zero. Every acquired strip consumes the full per-strip MiB of its pass from that cooperative's balance in the pass's pool. All reservations together must fit each balance. There are no other conflicts.

For each reservation multiply the number of strips by the request's points per strip and by (100 minus the forecast cloud percentage), then divide by 100 rounding down once. Add the full completion bonus afterward only if all outstanding strips were assigned. Unserved requests score zero.

Maximize total points across the whole plan, then maximize the number of fully filled requests, then minimize total MiB used. Break remaining ties by comparing requests in ascending cooperative code then local request code. At the first different assignment, prefer served over unserved, then the smaller pass code, then more strips. Compare all codes in ascending case-sensitive ASCII order unless otherwise specified.

Return just a JSON object with a single "decisions" array in that same request order. Each entry is an array in this order
[cooperative code, local request code, pass code, assigned strips, earned points including any bonus, MiB used, evidence].
Evidence is an array of publication identifiers. Give the selected request revision first, then the selected pass revision, then every contributing voucher revision in ascending voucher code order, including valid vouchers with zero net credit. For an unserved request use an empty string for the pass, three numeric zeros and only the selected request publication in evidence.
