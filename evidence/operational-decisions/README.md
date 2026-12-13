# 38 operational diagnostics from local records

A payment can fail twice and still succeed. An incident can look healthy at a single instant and still have relapsed. This candidate host lets an MCP caller ask about the order or the incident while deterministic code handles the joins and chronology.

These are 38 isolated variants of existing inventory IDs. They use the existing runtime and [observation protocol](../../docs/observation-result.md). The qualified 108-tool CLI, catalog and standalone release stay unchanged. No provider sessions, credentials, write operations or automatic remediation are involved.

## Optional provider reads

The [provider guide](../../packages/runtime/providers/README.md) describes a separate opt-in startup mode for these 38 decisions. It reads selected APIs with host credentials and combines responses with independent records where required. The examples below use local files only.

## Try the 38 examples

From the repository root with Node 22.12+ and the frozen workspace dependencies installed, run the official-client check. It starts the stdio host in a separate process and prints each query and answer.

```sh
node packages/runtime/test/local-decisions-smoke.mjs
```

[Local source records](sources.json) contain no expected answers. The separate [38 example queries and expected results](cases.json) are hand-authored synthetic cases. The check compares the full answers, query echoes and source digests in JSON and summary modes, rejects caller-supplied paths and tests a separate three-file migration directory.

The [second set of records](alternate-sources.json) supplies one [counterexample](counterexamples.json) per additional diagnostic. The test binds them in a separate 30-tool session, checks that every alternative changes the expected answer and compares both full responses through the official client. In total the suite covers 68 distinct examples, each in two text modes. The same authors supplied the case data and expected answers. The suite checks behavior on these cases and cannot establish independent real-world accuracy.

### First eight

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

### Additional 30

Follow the candidate names to inspect each implementation and its source limits. The displayed results refer to the synthetic examples. Any state, threshold or reporting window must be interpreted within that scope.

| Candidate | Example finding | Scope or assumption |
| --- | --- | --- |
| [`cloudwatch_error_recurrence`](../../packages/aws-cloudwatch/src/tools/tl_log_error_investigation/decision.ts) | Two E7 events recur across different orders while E8 remains separate. | Novelty is relative to the matched prior window, not the service lifetime. |
| [`ec2_check_history`](../../packages/aws-ec2/src/tools/tl_instance_health_triage/decision.ts) | A missing reading splits two system failures, followed by recovery at the fourth sample. | Fixed group membership and grid, with no inference between readings. |
| [`iam_role_revision_review`](../../packages/aws-iam/src/tools/tl_role_permission_blast_radius/decision.ts) | Only clause a lost a condition, and trust remains unresolved. | Stable pseudonyms for document fields, no effective permission evaluation. |
| [`lambda_reservation_headroom`](../../packages/aws-lambda/src/tools/tl_concurrency_capacity_planner/decision.ts) | Replacing 40 with 70 leaves 90 slots, ten below the floor. | One reconciled reserved-only partition, without demand estimates. |
| [`rds_attributed_cost_review`](../../packages/aws-rds/src/tools/tl_db_cost_optimizer/decision.ts) | One shared USD 900 charge is counted once and neither flagged database receives a spend rank. | Ranks compare only flagged configurations with individually attributed charges for the exact period. |
| [`rds_storage_trend`](../../packages/aws-rds/src/tools/tl_db_instance_health/decision.ts) | The volume reaches 10% free space in two hours at the observed rate. | A capacity change resets the series. Only equal positive declines at a fixed cadence qualify. |
| [`secrets_rotation_deadlines`](../../packages/aws-security/src/tools/tl_secrets_rotation_compliance/decision.ts) | The day 11 completion belongs to cycle B and leaves cycle A overdue. | Missing completion requires full history from the cycle start through the cutoff. |
| [`cloudflare_actor_history`](../../packages/cloudflare/src/tools/tl_account_security_investigation/decision.ts) | Only the 09:00 reference falls within the documented link ending at 10:00. | A gap requires covered history at the event time. References do not establish authorship. |
| [`cloudflare_fleet_transitions`](../../packages/cloudflare/src/tools/tl_connectivity_investigation/decision.ts) | Only site A has twenty observed disconnections while B loses twenty observations. | The two censuses use stable aliases within each site. Events are coincident only. |
| [`cloudflare_device_regressions`](../../packages/cloudflare/src/tools/tl_device_posture_triage/decision.ts) | A regressed within twelve hours while the only failure for B is thirty hours old. | The two latest distinct times must have the same rule version and fall within the age limit. |
| [`cloudflare_dns_plan_diff`](../../packages/cloudflare/src/tools/tl_dns_incident_triage/decision.ts) | Target C is extra in both exports while A is missing only under complete coverage. | The plan defines complete target sets for selected keys using case-insensitive aliases. |
| [`cloudflare_notification_receipts`](../../packages/cloudflare/src/tools/tl_sre_alert_investigation/decision.ts) | Only the second attempt to A has a valid receipt, two seconds after sending. | The window selects triggers. Receipts through the export cutoff do not establish human acknowledgement. |
| [`cloudflare_worker_target_review`](../../packages/cloudflare/src/tools/tl_worker_dependency_diagnosis/decision.ts) | The production Worker points to an existing test database instead of its approved destination. | Identity verification requires the same target kind and alias within one host account. |
| [`pagerduty_group_mixing`](../../packages/pagerduty/src/tools/tl_alert_grouping_diagnosis/decision.ts) | Two mixed groups followed the revision despite identical alert and group counts. | Only reviewed labels within each configuration period establish observed mixing. |
| [`pagerduty_policy_history`](../../packages/pagerduty/src/tools/tl_incident_context/decision.ts) | Policy P1 matched at opening and changed to P2 an hour later. | Overlapping service versions prevent comparison during the overlap. |
| [`pagerduty_oncall_load`](../../packages/pagerduty/src/tools/tl_oncall_program_health_audit/decision.ts) | Removing 30 overlapping minutes leaves 120 minutes, exactly twice the median and below the strict review trigger. | Assignment minutes use anonymous shift records and substitution intervals, not actual work or demand. |
| [`sentry_repeated_notifications`](../../packages/sentry/src/tools/tl_alert_noise_audit/decision.ts) | Ten sends produce nine repeat candidates on one incident and zero across ten separate incidents. | Only explicit incident, channel and stage matches count, and repeated sends may be intentional. |
| [`sentry_latency_mix`](../../packages/sentry/src/tools/tl_latency_spike_investigation/decision.ts) | The observed p95 rises from 100 to 900 ms but stays at 100 ms under baseline route weights. | Nearest-rank values are histogram upper bounds for complete paired routes. |
| [`sentry_issue_recurrence`](../../packages/sentry/src/tools/tl_release_regression_analysis/decision.ts) | One new issue and one resolution cancel in the count while A is transient and B recurs. | Only an explicit negative lifetime lookup establishes a new issue, and recurrence does not establish release causation. |
| [`stripe_requirement_deadlines`](../../packages/stripe/src/tools/tl_account_capability_inspector/decision.ts) | R is due in two days for A and five for B, while a partial list cannot establish removal of X. | Deadlines apply to capabilities in two same-account exports. |
| [`stripe_cancellation_cohorts`](../../packages/stripe/src/tools/tl_cancellation_spike_analysis/decision.ts) | Two to three cancellations among 100 starting subscriptions reaches 100 basis points despite a duplicate and a cancelled entrant. | Each subscription has one lifetime and plan, with starts at the boundary counted before same-second cancellations. |
| [`stripe_entitlement_gaps`](../../packages/stripe/src/tools/tl_entitlement_rollout_verifier/decision.ts) | Three recipients qualify, B is absent and C is unresolved, so one of two comparable recipients is missing the grant. | Only explicit observations at the requested instant establish entitlement presence or absence. |
| [`supabase_project_cost_change`](../../packages/supabase/src/tools/tl_fleet_cost_audit/decision.ts) | Project A increased by 30 minor units, exceeded budget by 10 and left 5 unassigned at account level. | Gross statement lines must have stable IDs across periods. This is not a net invoice comparison. |
| [`supabase_function_error_change`](../../packages/supabase/src/tools/tl_incident_triage/decision.ts) | B has four excess errors while A's error count tracks its doubled traffic. | The comparison requires disjoint function intervals and does not establish the cause of a rate change. |
| [`supabase_recovery_point`](../../packages/supabase/src/tools/tl_pitr_restore_readiness/decision.ts) | The closest reported point is eight minutes earlier, beyond the five-minute tolerance. | A partial report only supports a candidate point. Coverage does not prove a successful restore. |
| [`vercel_build_env_history`](../../packages/vercel/src/tools/tl_broken_env_recovery_check/decision.ts) | A was absent in both production builds and appeared only in the later environment capture. | Only build-time key presence is compared under the supplied policy. Later presence cannot confirm recovery. |
| [`vercel_deployment_retries`](../../packages/vercel/src/tools/tl_deployment_failure_triage/decision.ts) | Three failures leave only R2 unresolved in production. | Outcomes are limited to the project and selected period. |
| [`vercel_log_receipts`](../../packages/vercel/src/tools/tl_log_drain_health_check/decision.ts) | A positive probe coexists with one extra receipt of A and a missing receipt for B. | A gap means no observed receipt by the export cutoff for an eligible emission. |
| [`vercel_command_timing`](../../packages/vercel/src/tools/tl_sandbox_incident_inspector/decision.ts) | The running attempt spent 570 seconds queued and 30 seconds executing. | Only running attempts with verified start times are compared with the execution budget. |
| [`vercel_sso_membership_history`](../../packages/vercel/src/tools/tl_sso_lockout_diagnosis/decision.ts) | Confirmation at 10:05 leaves membership at the 10:00 attempt unknown. | Only explicitly recorded states apply from their effective second, with no causal inference. |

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
