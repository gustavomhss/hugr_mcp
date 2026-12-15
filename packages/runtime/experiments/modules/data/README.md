# @hugr/data

Standalone named imports. No MCP dependency.

- index(rows,keyFn,equal?) returns a Map, collapsing deep-equal duplicates.
  Conflicting duplicates throw. Optionally supply equal(old,row).
- group(rows,keyFn) returns a Map of arrays in input order.
  Both require non-null keys and use Map identity. Encode composite keys explicitly.
- reconcile(leftMap,rightMap) returns {matched,leftOnly,rightOnly}.
  matched contains [leftRow,rightRow] pairs, the other arrays contain rows.
- sumInt(iterable) rejects unsafe values and intermediate sums.
- await mapLimit(array,concurrency,async (item,i,signal)=>value,parentSignal?)
  returns results in order. A failure cancels queued work and signals siblings.
  Pass the signal on to cooperating I/O handlers.
