# Eight operational diagnostics from local records

A payment can fail twice and still succeed. An incident can look healthy at a single instant and still have relapsed. This candidate host lets an MCP caller ask about the order or the incident while deterministic code handles the joins and chronology.

These are eight isolated variants of existing inventory IDs. They use the existing runtime and [observation protocol](../../docs/observation-result.md). The qualified 108-tool CLI, catalog and standalone release stay unchanged. No provider sessions, credentials, write operations or automatic remediation are involved.

## Try the eight examples

From the repository root with Node 22.12+ and the frozen workspace dependencies installed, run the official-client check. It starts the stdio host in a separate process and prints each query and answer.

```sh
node packages/runtime/test/local-decisions-smoke.mjs
```

[Local source records](sources.json) contain no expected answers. The separate [eight example queries and expected results](cases.json) are hand-authored synthetic cases. The check compares the full answers, query echoes and source digests in JSON and summary modes, rejects caller-supplied paths and tests a separate three-file migration directory.

| Candidate | What the caller supplies | What the code resolves in the example |
| --- | --- | --- |
| `stripe_refund_reconciliation` | Charge alias, cutoff | Of 100 approved minor units, 60 are confirmed and 25 pending. The difference is −40 and 15 have no matching confirmed or pending amount. At cutoff 110, the second refund is counted once as confirmed. |
| `stripe_order_recovery` | Order creation window, event cutoff | Three failures in four resolved attempts. One order recovered. A second still has a pending attempt. No order has only failures. |
| `supabase_migration_integrity` | Revision, environment | Three applications. A matches, B differs and C has no recorded digest. Only the first file is verified. |
| `sentry_release_comparison` | Release, environment | On the same route and interval, 2% versus 1% among assigned requests. Keep 100 unassigned requests separate. |
| `vercel_canary_comparison` | Project, stage, minimum requests | Both checks pass, but five canary requests are below the required 100. The 19 percentage point difference is inconclusive. |
| `pagerduty_recovery_stability` | Incident, minimum stable minutes | A relapse resets the clock. The most recent uninterrupted recovery lasted 15 minutes against a requirement of 30. |
| `supabase_pool_pressure` | Project, start, minutes, utilization threshold | A missing minute separates two high-utilization minutes with queues. Persistence is inconclusive. |
| `cloudwatch_alarm_explanation` | Alarm, transition time | One breach in three slots, one normal and one missing. A two-of-three condition needs a missing-data policy to resolve this case. |

## Bind your own local records

Set your MCP client's command to Node and pass the absolute launcher path and an absolute path to an authorized JSON export as arguments. This command runs the same server from the repository root with the example records.

```sh
node packages/runtime/bin/local-decisions.mjs evidence/operational-decisions/sources.json
```

The launcher accepts one version 1 file with a nonempty `sources` array of unique `{id, data}` entries. Copy only the entries needed. A single entry exposes only that candidate. Run the following command to inspect the exact source field shapes and bounds. The provider validators also check relationships between fields.

```sh
node packages/runtime/bin/local-decisions.mjs --schemas
```

Use a trusted, immutable export scoped to one authorized audience. Every connected client can query the entire selection. Keep credentials, customer details and free text out. Use stable aliases. The host reads the file once at startup, validates the whole selection and keeps an in-memory copy. Restart to refresh. The maximum file size is 1 MiB. Callers cannot set file paths or supply data arrays. Results include the query, answer and SHA-256 of UTF-8 `JSON.stringify(data)` in the original parsed key order. Keep the file for audit. The digest identifies the supplied data and cannot prove authenticity or completeness. The full export stays local. The adapter recomputes each answer during validation and preserves the 20,000-byte report limit.

### Compare a real migration directory

Supply a trusted flat directory, a revision alias and an authorized history file containing the `history` object from the migration example. The host computes SHA-256 over the actual file bytes. It reads up to 24 files of at most 1 MiB each, with names like `20261212093000_add_index.sql`. The 14 digits are both the migration ID and the ordering key. Use that same ID in history. Descriptions use letters, digits, underscores or hyphens. Use a stable checkout with at most 256 directory entries. Duplicate versions, symlinked SQL files, unrecognized SQL names and empty plans prevent startup. No SQL is executed or returned.

```sh
node packages/runtime/bin/local-decisions.mjs --migrations ./supabase/migrations v9 ./history.json
```

Call `supabase_migration_integrity` with `{"revision":"v9","environment":"stage"}` for history scoped to stage. Only compare matching digest representations. If the deployment system did not retain applied hashes, keep them null. Rehashing today's checkout as historical evidence would hide changes. The tool does not reconstruct execution order or authorize a rollout.

## Limits of the evidence

- Export preparation remains outside the MCP call. There is no vendor API or raw vendor export compatibility claim. The host supplies identity links, scope, time units and coverage. Declare incomplete inputs explicitly. Missing observations cannot establish absence without the appropriate contract.
- Refund commitments come from the operator's approved request ledger. The example assumes a single immutable capture and distinct additive requests. Without an approved amount the comparison stays unknown. Attempts require stable order IDs and event IDs. Neither result establishes settlement or loss.
- Sentry uses final counters for distinct requests in disjoint partitions. Vercel uses stage assignments and aligned traffic buckets with identical population definitions. The comparisons are descriptive. They cannot prove cause, significance or safe promotion.
- PagerDuty needs an affected-service roster and status intervals. The latest continuous interval determines stability. Supabase pool persistence means at least two consecutive one-minute buckets with both high utilization and a positive queue on the same side. This threshold is an experimental convention.
- The alarm tool checks an explicit bounded M-of-N rule against period aggregates and the configuration effective at the transition. It does not emulate all CloudWatch evaluation behavior.
- These cases verify deterministic behavior on supplied records. Qualification for live collection, operator effort relative to existing workflows and production registration remain separate decisions.
