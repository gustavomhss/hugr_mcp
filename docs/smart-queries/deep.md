# Multi-source Smart Queries

A team sees a slower build, unchanged artifact bytes and the same number of configuration keys. Did compilation slow, did individual artifacts grow and did the team add keys while an issue baseline was already above its limit?

Run `release_hidden_growth` over the project's manifests, comparable builds and Sentry release baseline. The query checks a positive time delta **on the compile row**, verifies the project and revisions across the manifests, and matches the new revision to the baseline release. A slower install alone gives `not_observed`. A baseline for another release gives `inconclusive`. Confirm independently that the build revision maps to the selected release. The evidence cannot assign blame for the slowdown.

## Review identity and population before collection

The 1.5 catalog sets `linked: true` on these 23 plans. The host must independently identify the evidence that belongs together. An agent cannot supply this review over MCP. For a fully local example using [three synthetic Vercel sources](../../packages/runtime/examples/reviewed-build.json), run these commands from the repository root after installing dependencies.

```sh
selection="$PWD/packages/runtime/examples/reviewed-build.json"
node packages/runtime/bin/local-decisions.mjs --query-plan "$selection" release_policy_review
node packages/runtime/bin/local-decisions.mjs --compose-demand "$selection" 0
```

In the stdio session ask the client to plan `release_policy_review` and execute the receipt. Expect `linked: true`, `observed` and zero provider reads. In a copy, change one review's population and repeat. Expect `inconclusive`. Changing a source project without updating its reviewed anchor also invalidates the link.

The preview lists `requiredReviews` and `missingReviews`. Each selected source carries a private `review` with three fields.

- `case` and `population` are shared aliases. The operator attests that these specific resources correspond to the same operational case and reviewed population. For example, verify the release-to-build revision mapping and the monitor-to-payment population mapping against independent deployment and service records. Use distinct aliases for distinct reviews.
- `anchors` contains precisely the fields listed for that diagnostic, using literal dotted keys. Values normally come from reviewed, normalized options. The prefixes `connection.` and `answer.` denote connection settings and expected answer values. For arrays supply the lowercase SHA-256 of compact UTF-8 JSON with object keys sorted recursively, preserving array order. See [field definitions](../../packages/runtime/providers/composition/review.mjs) and [synthetic values](../../benchmarks/smart-queries/reviews.json). Verify anchors independently before writing the selection. Never copy them from a response simply to make the query pass.

A preview checks presence. During execution the host checks the anchors against the collected selection, binds each review to the source digest and checks shared account and project dimensions where available. A missing or mismatched binding prevents a conclusion. The aliases are operator attestations. They cannot independently verify cross-provider ownership, causal links or the membership of every record. For checkout, the selected challenge must open in the recent authorization window and a measured interruption must overlap that window. This does not establish that the interruption affected the selected attempt.

Earlier saved custom plans retain their original rules. Reopen the current template to adopt these checks. Legacy version 1 compositions retain their original predicates.

## Run a reviewed query

Inspect the [plans](../../packages/runtime/providers/composition/deep.mjs) with `hugr-mcp --query-catalog`. For each step, configure the exact source ID in a [local selection](../../packages/runtime/providers/README.md). Some diagnostics require host-supplied manifests or incident schedules. Verify accounts, service relationships, clocks and periods. Use only the required authorized sources.

For the example, select `vercel/artifact_storage_audit`, `vercel/edge_config_investigation`, `vercel/build_cache_health` and `sentry/pre_deploy_baseline_snapshot`. Use this command as the MCP server and call `smart_query_saved` with an empty object.

```sh
hugr-mcp --compose /absolute/selection.json release_hidden_growth
```

The [agent workflow](composition.md) supports reviewing a plan with `smart_query_catalog` and checking it with `smart_query_validate`. A saved query reduces the number of MCP calls in the client. Provider collection still takes place for selected sources. A dependency that blocks a later check does not undo provider reads. No template changes traffic, updates an incident or moves money.

## What to investigate

Each template requires all its conditions. A failed guard, ambiguous required identity, inconsistent time boundary or blocked dependency leaves the outcome inconclusive. An observed result applies only to the reviewed evidence.

| Template | Sources | Decision and evidence boundary |
| --- | ---: | --- |
| `release_hidden_growth` | 4 | Check compile time and changes behind flat totals before treating a release as unchanged. |
| `cutover_review` | 6 | Review failed checks, rollback targets, flag surprises, configuration additions, issue limits and ownership together. Failed checks gate the rollback evaluation. |
| `incident_record_gaps` | 4 | Review deployment candidates, action associations without execution evidence, missed updates and conflicting mitigation times for one incident. |
| `outage_communications` | 4 | Reconcile route notices, monitored interruptions and reporting gaps inside one window. Events can occur at different times. |
| `shift_triage` | 3 | Assign follow-up on overdue transfers, contradictory decisions and active unowned errors at a shared cutoff. |
| `maintenance_recovery` | 3 | Compare rising maintenance events, interruption evidence and a failover regression under unchanged criteria. |
| `reporting_clock_conflict` | 3 | Check event clocks and missed updates before choosing a single mitigation time. |
| `checkout_mix_review` | 3 | Distinguish rising portfolio declines from a flat fixed-mix rate while reviewing a pending challenge and an interruption. Confirm cohort membership separately. |
| `delivery_denominator` | 3 | Check unresolved deliveries, queue growth and interruptions before declaring recovery from a lower delayed share. |
| `settlement_exceptions` | 3 | Look behind a balanced closing ledger for an interim difference, a wrong invoice subtotal and losses. Separate reconciliation is required for attribution. |
| `dispute_evidence_gaps` | 3 | Match a lost dispute to an earlier warning. Multiple candidates make the join inconclusive. Pending transaction references can concern other disputes. |
| `worker_capacity` | 4 | Review worker readiness, queue shortfall, replica limits and rising database maintenance at one cutoff before scaling. |
| `partition_cutover` | 3 | Detect offsetting partition differences by summing byte deltas while checking replica headroom and the transfer queue. |
| `release_ownership` | 4 | Identify releases needing promotion, issue ownership and timestamp review. Confirm project and event mappings before assigning work. |
| `recovery_handoff` | 4 | Review pool headroom after a failed exercise check alongside overdue transfers and communication gaps at the review cutoff. |

### Additional reviewed workflows

| Template | Decision and evidence boundary |
| --- | --- |
| `release_policy_review` | Compare key additions, a persistent control deviation and an expired exception at the final review. |
| `checkout_continuity` | Match an expired service certificate to the interrupted monitor and count distinct moved readers at the same cutoff. |
| `incident_owner_review` | Identify a missing service field on the overdue incident and require an observed path to the selected dependency. |
| `traffic_denominator_review` | Check for rising share with falling event counts during an interruption and routing notice. |
| `routing_review` | Review new routing ambiguity alongside interruption and notice windows. |
| `incident_follow_up` | Check for open campaign work and expired message evidence at an overdue incident update cutoff. |
| `replica_change_review` | Check proposed address coverage loss, connection headroom and active function policy deviations in one project. |
| `release_reporting_review` | Locate deployment notification channels to check alongside a high issue baseline and active unowned errors. |

## Reproduce the paired benchmark

After workspace dependency installation, run the following from the repository root. The default run uses synthetic provider fixtures and stays offline.

```sh
cd packages/runtime
node --import tsx --test providers/deep-queries.test.mjs
node --import tsx ../../benchmarks/smart-queries/compare.mjs
```

The [case definitions](../../benchmarks/smart-queries/cases.mjs) cover four questions, each with a positive, negative and inconclusive example. Variants change provider inputs before parsing and collection. Examples include an install-only slowdown, a different incident, partial transfer coverage and a stale queue window. Each case has an explicit expected outcome. The [runner](../../benchmarks/smart-queries/compare.mjs) alternates which arm goes first and serves both from the same snapshot.

- **Diagnostics** calls each selected tool through the MCP SDK. In the offline control a separately written decision function reads the answers.
- **Smart** calls a single saved query through the same SDK. In the offline control it reads the query outcome.

This evaluates fixed retrieval and synthesis. It excludes discovery, model-directed tool selection, provider latency, startup and connection setup. A control run on these fixtures scored 12/12 for both paths, with 45 diagnostic calls and 12 saved calls. The saved results included more structured evidence bytes in that run. Measure both directions before claiming savings. Control accuracy checks consistency with labeled cases and cannot predict model accuracy on customer data.

### Optional local model

With a trusted local model already running on the loopback interface, use the following from `packages/runtime`. Replace `MODEL_NAME` with the loaded model name. The runner uses only the local chat completions endpoint at `http://127.0.0.1:11434/v1/chat/completions` and rejects redirects. Use a service that processes requests locally and supports non-streaming JSON replies.

```sh
node --import tsx ../../benchmarks/smart-queries/compare.mjs --model MODEL_NAME
```

The model receives the same question and criteria in both arms, plus each arm's structured MCP evidence. The prompt omits expected labels and scenario names. There are 24 independent requests. An invalid answer counts as incorrect. Transport failures stop the run.

The JSON report records each pair and totals for accuracy, MCP calls, UTF-8 bytes of the structured evidence, elapsed milliseconds and reported prompt and completion tokens. Timing starts after the client handshake and includes synthesis. Byte counts exclude tool definitions, protocol framing and the duplicate text rendering. Missing token metrics remain `null`, including in the control. Repeat model runs under the same serving conditions before drawing a performance conclusion.

### Let the local model choose tools

For a local model with function calling, opt into the agent loop. The same 12 labeled cases run twice, with a fresh conversation and an in-memory MCP client each time.

```sh
node --import tsx ../../benchmarks/smart-queries/compare.mjs --model MODEL_NAME --agent
```

Both arms offer the selected diagnostics. The Smart arm additionally offers `smart_query_saved` for the reviewed question. The model selects tools from their published names and descriptions and receives each structured result. It may choose individual diagnostics even when the saved query is available. The runner accepts only an empty argument object and one invocation per listed tool. It permits up to six model turns per arm per case, including the final answer. Each model request has a two-minute timeout.

Each row records the actual tool sequence, model turns, elapsed time and token usage summed across **all turns**, including tool selection and the final response. Missing usage on any turn leaves that metric unknown. A completed run requires the saved result or all underlying results plus a valid outcome. Unsupported guesses, invalid calls, missing evidence and model request failures appear as incomplete, count against accuracy and cause a nonzero exit after the report. The offline test uses an injected assistant to verify routing, rejection and accounting. Its scripted choices and token counts are test inputs.
