# quay/boarding@1

Decide which unaccompanied trailers would board nominated ferries. This is a read-only simulation. Use exactly two complete journals, in order, `trailers` then `sailings`. Fetch each once for the whole request, including when its peer is empty.

## Contract

Input is `{asOf,orders:[{ref,rank,lot,run}, ...]}`. Each order requests one whole trailer lot on one run. Orders are nonempty. The ref is unique per request, rank is numeric priority (lower first), and lots and runs may repeat.

Each source supplies JSON `{org,snapshot,profile,complete,rows}`. The application supplies org and snapshot separately as opaque strings. Require exact matches to these strings, the selected equivalent profile ID, literal boolean true for complete, and an array of raw rows (possibly empty). Require the following exact string claim maps for their respective roles. The provider sheets identify the equivalent profiles and the alternatives with one changed claim. Never substitute an alternative.

```json
{
  "trailers":{"entity":"lot","history":"all_revisions","mass":"gross","length":"including_hitch"},
  "sailings":{"entity":"run","history":"all_revisions","mass":"free_payload","length":"free_lane"}
}
```

History includes superseded and void records. Compare total trailer mass and space including hitch against unallocated payload and lane length on each run. Normalize rows to these exact shapes.

* trailers `{id,lot,rev,seen,state,port,ready,height,g,mm}`. State is "clear", "held" or "void".
* sailings `{id,run,rev,seen,state,port,depart,height,g,mm}`. State is "open", "closed" or "void".

The ref and evidence id are strings matching `[A-Z][A-Z0-9]{0,15}` in full. Lot and run are four-digit strings, port is a three-digit string. All digits are ASCII. Height is "standard" or "tall", expressing trailer class or maximum deck class. All other canonical fields here are JSON integers. asOf (decision cutoff), seen (first visible), ready and depart are UTC epoch minutes in 0..99999999. Rank and revision rev are in 1..999. Mass g is grams in 0..99999999 and length mm is millimetres in 0..99999, both strictly positive on trailers. Endpoints are inclusive.

Require exact keys, types, formats and ranges throughout, including on future, unused and void rows. Within each role require unique evidence ids and unique (lot,rev) or (run,rev) pairs across all rows. Reject invalid requests or sources entirely, with no business answer. Do not coerce, round or skip invalid rows.

## Decision

Independently for each lot and run, discard rows with seen greater than asOf, then select the largest rev remaining. Arrival order and timestamps do not break revision precedence. Voids remain evidence. Start each selected run with its full stated free balances and all lots unassigned.

Process orders by ascending rank, then ascending ref (ASCII lexical). Always look up both selected rows. Use the first applicable code.

1. `lot_unknown` if no lot row, `lot_void` if void, `held` if held.
2. `run_unknown` if no run row, `run_void` if void, `closed` if closed.
3. `departed` if depart <= asOf, `port` if ports differ, `late` if ready > depart, `height` if tall trailer on standard deck.
4. `taken` if this lot already boarded any run in this simulation.
5. `payload` if lot g exceeds remaining run g, `lane` if lot mm exceeds remaining run mm.
6. Otherwise `board`. Only this result assigns the lot and subtracts both amounts from that run. There is no backtracking.

Return exactly `{"decisions":[{"ref":"R3","code":"board","lotId":"A1","runId":"F1","left":[100,90]}]}` in structure, with one entry per order in **original input order**. Use both selected evidence ids even for failures, JSON null for each missing row independently. Left is [remaining grams, remaining millimetres] immediately after this order in processing order for board, JSON null for every other code.
