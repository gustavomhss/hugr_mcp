# Decision analyses · 1.5 preview

**Did webhook delivery recover?** In two synthetic histories, the delayed share among completed deliveries falls from 10% to 8%. When all starts count, one history worsens from 10% to 54% outside the deadline. The other improves from 64% to 54%. The delivery analysis distinguishes those cases and follows each delivery through the receiver, queue and consumer acknowledgment.

These three opt-in analyses use the existing CLI and stdio runtime. They appear under `analyses` in `--query-catalog`. The 47 diagnostic plans, eight Studio recipes and 108 offline tools keep their existing contracts. The visual editor does not author analysis documents.

| ID | Decision and experiment | Evidence path |
| --- | --- | --- |
| [delivery_recovery](delivery-recovery.md) | Compare adjacent cohorts at the same deadline. Identify the last observed stage of each missed delivery. | Local receiver attempts and consumer events, optional independent starts |
| [rollout_exposure](rollout-exposure.md) | Move a 60-second gap from an idle interval to a deviation. Exposure changes from 0 to 20 B requests. | Two scoped CloudWatch diagnostics, imported or collected at startup |
| [settlement_reconciliation](settlement-reconciliation.md) | Find opposite capture differences of −10 and +10 minor units even when invoices, captures and ledger gross all sum to 200. | Local linked invoices, captures and ledger entries |

## Try the packaged commands from source

From the repository root with the workspace dependencies installed, use the launcher below. An installed preview archive provides the same commands through `hugr-mcp`. All commands in this block run offline.

```sh
cli="$PWD/packages/runtime/bin/local-decisions.mjs"
node "$cli" --query-demo delivery_recovery
node "$cli" --query-demo rollout_exposure
node "$cli" --query-demo settlement_reconciliation
node "$cli" --query-schema rollout_exposure
casefile="$PWD/packages/runtime/examples/rollout-exposure.json"
node "$cli" --query-plan "$casefile"
node "$cli" --query-execute "$casefile"
```

To obtain an editable synthetic document from an installed package, run `hugr-mcp --query-example delivery_recovery`. Use an absolute path to your own private JSON file. Keep the original evidence and the exact software revision for replay. Avoid secrets, free text and customer identifiers. The limit is 1 MiB per file. Duplicate object keys, unknown roles and unbound sources are rejected.

## Bind evidence once, reuse a question

An analysis is a reviewed operator with named, typed input roles and a validated result. A version 1 document maps each role to a distinct host alias. Changing aliases requires evidence compatible with the role contract. A plan may add one to six numeric checks on fields listed by `--query-schema ID`. For example, this portable question asks whether at least 20 requests were definitely exposed, even if exact traffic within a partially covered period is unknown.

```json
{
  "version": 1,
  "analysis": "rollout_exposure",
  "bindings": { "rollout": "traffic", "latency": "timings" },
  "checks": [{ "field": "metrics.missingB.lower", "op": "gt", "value": 19 }]
}
```

Save that question separately and supply a host file containing only `version` and the `sources` object from the example. Run `hugr-mcp --query-execute /absolute/question.json /absolute/host.json`. For planning and serving, put `sources` alongside the plan in one private document. The file cannot specify code, URLs to fetch or tools to invoke.

Without additional checks, `outcome` mirrors `result.outcome`. With checks, the outer outcome requires all checks to pass. Operators are `eq`, `lt` and `gt`. Missing measurements, unresolved comparison periods, reported gaps or an inconclusive primary result make this policy inconclusive. The original decision, coverage, limitations and row references remain under `result`. A check on a lower bound only tests that bound. A below-threshold lower bound cannot establish that the true exposure is also below threshold.

## Serve and verify

Start `hugr-mcp --query-serve /absolute/analysis.json` in an MCP client. Optionally append the `snapshotSha256` from planning to reject any changed binding or evidence at startup. The single tool is named `sq_` followed by the analysis ID. It accepts only `{}`. Repeated calls return the same startup result. Restart to refresh. The host chooses the data and the agent can never pass file paths or change scope.

For read-only AWS collection, follow the [CloudWatch selection guide](rollout-exposure.md). The explicit form `hugr-mcp --compose /absolute/selection.json rollout_exposure` collects once at startup. The read ceiling includes two account checks, up to eight data pages and one statistics call. Provider charges are possible. Local analysis documents never trigger collection.

The trace includes the input mode, actual provider reads, a SHA-256 for each role and digests of the plan, snapshot and result. Hashes use UTF-8 JSON with recursively sorted object keys and original array order. The plan excludes `sources`. The snapshot hashes `{planSha256, evidence}` where evidence is the trace's ordered source list. The result hashes the findings before adding `trace.resultSha256`. CloudWatch also retains each native diagnostic hash and collection start. Hashes establish content equality. They cannot independently verify the operator's population or coverage declarations.

## Extend the runtime

[Shared operators](../../packages/runtime/providers/composition/operators.mjs) handle interval intersection, bounded allocation, one-to-many joins and comparisons of adverse event rates. The [analysis registry](../../packages/runtime/providers/composition/analysis.mjs) validates role bindings and numeric checks and constructs the observation envelope. New operator implementations require explicit code review. Only data bindings and numeric checks are configurable through documents. The existing 20,000-byte observation cap still applies.

The [runtime tests](../../packages/runtime/providers/analysis.test.mjs) cover portable plans, schema parity, pinned snapshots, MCP invocation and simulated CloudWatch reads. The per-analysis suites exercise the contrasting cases in the table. Synthetic results do not establish field performance or a savings estimate.
