# Repeat a saved Smart Query

Save a question in [local Studio](saved.md), then list the available IDs. For example, a saved checkout question named `checkout_health` can compare route latency with payment failures every five minutes.

```sh
hugr-mcp --query-list
hugr-mcp --query-watch checkout_health 300 12 --rolling
hugr-mcp --query-history checkout_health
```

The watcher starts immediately, waits the requested seconds after each run, and exits after the specified count. Choose 60–86400 seconds and 1–1000 runs. It runs in the foreground. Ctrl+C stops further iterations. A provider error stops the watcher and preserves prior entries. Each live iteration makes a fresh collection using the selected providers. The per-run request limit shown in Studio applies again each time. Provider charges can accumulate. Reserve `--query-run ID` for a single full report without saving history.

By default, runs reuse the saved periods. To record the same fixed query once, run `hugr-mcp --query-watch my_query 60 1`. Saved examples always replay synthetic data. Live queries enforce normal retention limits.

**Rolling periods** keep the saved duration and move both adjacent windows forward. The later window ends two minutes before the current UTC minute to allow for ingestion. This mode requires either live completed-work data or the checkout pair of route latency and payment failures. It rejects synthetic data, pinned exports, fixed order populations and fixed deployment lists. Save a new selection when those records change.

## Reading a comparison

The watcher prints one JSON object per successful run. The offline history command returns the retained runs in order. Each one includes the collection periods, recording time in Unix seconds, synthetic and rolling flags, decision and comparison with the preceding retained run.

- For a numeric result, `changeInDelta` compares the two reported differences. If a deficit changes from −12 to −5 completed jobs, this is +7. A conflict, incomplete evidence, unsafe integer subtraction or incompatible units suppresses that value.
- Checkout reports show state transitions for each signal. A change from `met` to `unknown` indicates an evidence gap. Coincidence alone cannot identify a cause.
- A changed saved configuration or a switch between fixed and rolling windows starts a new comparison baseline. Use a separate ID when changing accounts or endpoints via environment variables. The profile fingerprint covers the saved recipe and host selection only.

## Storage and recovery

The watcher retains up to 64 summaries per ID under `~/.hugr-mcp/query-history/ID.json`. It uses an owner-only directory and owner-only files on POSIX. The summaries are unencrypted and may contain sensitive aggregate results. They exclude raw provider rows, credentials and host mappings. Deleting the profile does not erase its separate history. Remove the corresponding JSON file with the watcher stopped to erase the summaries.

While a run is active, a second writer to the same ID fails with `history_busy`. A hard interruption can leave a private `ID.json.pending` file. Confirm no writer is active before removing that file. A malformed or non-private history fails closed before collection.

[Focused tests](../../packages/runtime/providers/query-history.test.mjs) cover fixed and moving windows, aborts and failures, comparison rules, storage checks and retention.
