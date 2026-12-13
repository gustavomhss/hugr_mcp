# Investigations across providers

These six opt-in questions run against one host-selected service and environment. Each case is a fixed snapshot. No new entry enters the qualified offline catalog. All six reuse the observation protocol, validated analyzers and the existing stdio server.

## Decision rules

| Question | Primary evidence | Independent checks and limits |
| --- | --- | --- |
| `investigate_revenue_drop` | Compare complete Stripe revenue statements in adjacent equal windows, in one currency | Check failed-only Stripe orders, higher Sentry release error rates and persistent Vercel deployment failures. Failed orders alone cannot establish lost money. |
| `investigate_deployment_regression` | Higher Sentry release error rates in matched route windows or more CloudWatch errors after a change | Compare persistent Vercel failures for the selected deployment target. A recovered retry is distinct from a persistent failure. No cross-system revision identity is inferred. |
| `investigate_latency_spike` | Rising Sentry p95 at baseline route mix or a rising sample-weighted CloudWatch mean | Check queued Supabase pool pressure and observed Cloudflare monitoring interruptions. Distinguish route mix changes from a slower service. |
| `investigate_incident_blast_radius` | PagerDuty impacted service aliases at the observation time | Look for contemporaneous CloudWatch errors or a verified Sentry event. Selected PagerDuty dependency paths are possible exposure only. Never count reachable services as affected. |
| `investigate_cost_anomaly` | Compare complete AWS, Supabase and Vercel cost statements per provider, retaining signed deltas | Rank increases within one currency. Compare with attributed RDS and Supabase project costs. Never add a component to its parent bill or infer a bill from build time. An increase is a review signal, not a statistical outlier test. |
| `investigate_payment_failure` | Stripe failed-only orders as of the selected cutoff, with recoveries and unresolved attempts separate | Check a verified Sentry event and Cloudflare interruption intervals. Join by observation window only. A cohort is not an exact failure timestamp. A cutoff after the case end makes this signal inconclusive; cutoff equal to the end is supported. |

Time is UTC Unix seconds. A case covers `[start,end)`. Never count a touching boundary as overlap. Startup binds a bounded source set once. A report retains unavailable, incomplete and out-of-window evidence explicitly. Cross-provider overlap supports a hypothesis to check, never a causal verdict. Unsupported scopes, duplicate identities or malformed inputs are rejected. No remediation is executed.

## Try the six questions without credentials

Use this branch with [the runtime dependencies installed](../README.md#local-installation-source-checkout), or use the experimental archive from this branch's successful Foundation run. These commands are **not in the public beta 1**. The experimental package still uses the beta 1 filename for CI. Keep it separate from published downloads. A new version and explicit publication are separate decisions.

From the repository root, preview the [synthetic case](../packages/runtime/examples/investigation.json). This command reads the case and any selected finance file locally. It does not connect to provider accounts. The plan lists eligible questions, missing sources and the collectors selected for startup. It does not test permissions or guarantee the queries will succeed.

```sh
node packages/runtime/bin/local-decisions.mjs --investigation-plan "$PWD/packages/runtime/examples/investigation.json"
```

Add a server to your MCP client. Use absolute paths and replace the launcher with the extracted `package/bin/hugr-mcp-experimental.mjs` when using a CI artifact. The case file is a separate example in the repository.

```json
{
  "mcpServers": {
    "investigations": {
      "command": "node",
      "args": [
        "/path/to/hugr-mcp/packages/runtime/bin/local-decisions.mjs",
        "--investigate",
        "/path/to/hugr-mcp/packages/runtime/examples/investigation.json"
      ]
    }
  }
}
```

Try asking the agent to run `investigate_latency_spike` with `{}`. Ask for `{"detail":"evidence"}` to inspect the queries, aliases and event windows. In this example the adjusted p95 rose from 100 ms to 900 ms, with queued connections during the measurement and 35 seconds of overlapping monitor interruption. The data cannot establish which requests waited for the pool.

### One case, one authorized selection

Use `version: 1` and choose one non-sensitive `service` alias, `environment`, `start` and `end`. Choose the Vercel `target` independently (default `production`, also accepts `preview`). Bind the same service, environment, account set and time basis across inputs. You own this mapping. The launcher checks explicit service and environment fields and rejects Stripe test mode for prod/production. It cannot verify aliases against organizations, join customers to errors or infer which revision received traffic. Sentry issue events may span environments and are marked incomplete.

Use either or both source formats below. Each of the 13 [supported source IDs](../packages/runtime/providers/investigation-signals.mjs) can occur once.

- For automatic collection, use an existing [provider selection](../packages/runtime/providers/README.md#select-sources) row with `id`, `options`, optional `connection` and supported evidence bindings. Supply `query` only for arguments the underlying analyzer still needs after host binding. Use `--provider-schemas` to inspect the options. Provider permissions, expenses and limits apply unchanged.
- For an offline analysis, use `id`, `data` and `query` with an existing local analyzer. Use `--schemas` to inspect its record format. The server recomputes the result from the records. Precomputed MCP responses are not accepted as data.

For example, the following case uses automatic Stripe and Sentry collection. Replace the synthetic IDs and times with an authorized test PaymentIntent, organization, project and issue. Pick a recent closed period for Sentry and a case window containing the creation of the PaymentIntent through collection. Only run `--investigate` after selecting the resources and providing the scoped credentials via the host environment.

```json
{
  "version": 1,
  "service": "shop",
  "environment": "test",
  "start": 1699999700,
  "end": 1700000000,
  "questions": ["investigate_payment_failure"],
  "sources": [
    {
      "id": "stripe/payment_failure_triage",
      "options": { "live": false, "paymentIntent": "pi_A" }
    },
    {
      "id": "sentry/issue_triage_and_forensics",
      "connection": { "region": "global" },
      "options": { "organization": "acme", "projectId": "123", "issueId": "77", "start": 1699999700, "end": 1700000000, "toleranceSeconds": 5 }
    }
  ]
}
```

Omit `questions` for automatic discovery. A question needs a primary source and at least two different providers selected. Payment evidence can expose the revenue question and RDS plus project costs can expose the cost question even without statements. These return an inconclusive financial result until comparable statements are supplied. To narrow discovery, specify the exact names and remove unused sources. Invalid, duplicate or unused selections fail before network access.

The server collects once at startup and reuses the results across all questions. Clients can only change the level of detail. Restart to take a new snapshot. The default is strict startup. Optional `isolateProviders: true` keeps healthy groups when another provider fails. A failed group is reported as unavailable and a completely failed collector batch stops startup. Expired evidence blocks affected calls. Use a separate session for refresh or encrypted history. Keep trusted files private and within the 1 MiB file limit. The existing [collection budgets](../packages/runtime/providers/README.md#coverage-and-boundaries) apply.

### Financial evidence

Use `finance` inline or `"finance":{"file":"/absolute/private/statement.json"}` to import a normalized JSON export. Match `service`, `environment`, `start` and `end` exactly to the case. Each provider has one statement. Stripe represents revenue on a consistent operator-selected accounting basis. AWS, Supabase and Vercel represent separate costs. No billing credential or extra billing request is inferred from a statement.

Each statement supplies `provider`, uppercase `currency`, `baselineStart`, `complete` and up to 1,000 lines with unique non-sensitive `id`, UTC `at` and signed integer `minor` amounts. The prior period ends at case start and has the same duration. Explicit zero lines can document a known zero period. Empty periods and incomplete statements are unknown. Different currencies prevent ranking. Do not include the same cost twice or compare inconsistent accounting bases. See the example file for all four statements.

### Reading results

- `outcome` concerns the primary observation. `coverage` and `gaps` describe the remaining evidence. A partial result can contain a directly observed signal. The case excludes aggregates crossing a boundary rather than prorating them.
- `timeline` orders measurement intervals and one-second event buckets. The first actual overlapping interval per positive cross-provider pair appears in `overlaps`. `hypotheses` gives follow-up checks and names the two sources behind each. The full tool never asserts causality.
- `evidence` includes mode, metrics and source/query SHA-256 digests. They identify inputs, not authenticity. Summary shows up to six intervals and three labels per source. Evidence mode adds normalized queries and expands these caps to 24 and 12. Omitted counts remain explicit. The validated envelope retains the 20,000-byte limit.

### Verification

Run `node packages/runtime/test/investigations-smoke.mjs` for the official SDK stdio check. In `packages/runtime`, run `node --import tsx --test providers/investigations.test.mjs` for synthetic collector and decision tests. Foundation also checks the extracted Linux package. The tests cover every profile and all 13 projections, with scope errors, partial observations, disjoint intervals, denial, recovery, cost attribution and mixed currencies. They establish no live-account compatibility or comparative performance claim.
