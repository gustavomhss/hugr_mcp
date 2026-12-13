# Standalone runtime foundation

The **108-tool offline source-checkout route is qualified**. [Current foundation gates](../../docs/foundation-gates.md) distinguish that accepted baseline from the separate [standalone archive contract](../../docs/distribution.md), operational-utility validation and public publication. The archive has its own packaged entrypoint; the installation instructions immediately below describe the checkout route.

### Install and connect from a source checkout

Requires Node.js 22.12+ and pnpm 10.32.1. From the repository root:

```sh
corepack enable
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/bin/hugr-mcp.mjs --catalog
```

The launcher resolves the local TypeScript loader and catalog relative to the checkout, not the client's working directory. It does not run pnpm during an MCP session. Use the client's normal stdio configuration, replacing both absolute paths with your installed paths:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/hugr_mcp/packages/runtime/bin/hugr-mcp.mjs"]
    }
  }
}
```

No credential configuration is required for the currently qualified offline tools. JSON is the default text policy. Set the optional environment variable only if the client consumes structured results. The launcher is a source-checkout entrypoint, not a published npm package or native executable. CI exercises a fresh production-dependency install on Linux and the launcher from an unrelated working directory. Full development tests use the existing full frozen install.

### Optional precompiled startup

To skip TypeScript loading on each connection, run this once after the frozen production install in a stable checkout. Use the same Node version and launcher.

```sh
pnpm --filter @hugr/mcp-runtime run build:standalone
node packages/runtime/bin/hugr-mcp.mjs --compiled --catalog
```

For stdio, put `"--compiled"` immediately after the launcher path in the client's argument list. Omit `--catalog`. Without the flag the launcher always uses the source tree, even if a build exists. Both paths validate the inventory and use the same CLI, result modes and registry.

The build bundles local modules under `packages/runtime/dist` and leaves the official SDK and Zod external. It uses the pinned esbuild binary for the installation platform. Keep the checkout in place. Rebuild after updating the checkout or dependencies, with no concurrent edits. At startup the compiled path checks the bundle, recorded module inputs, package manifests, lockfile, launcher and inventory against a local digest. A missing or stale build stops before serving MCP. The digest detects local drift. It provides no publisher authentication. To return to source mode, remove the flag.

### Registry scope

The runtime is local-only and uses the pinned official MCP SDK. No HuGR login, billing, license service, remote gateway or telemetry. It does not load provider credentials. The explicit registry contains the 108 reviewed offline Stripe, Vercel, Sentry, PagerDuty, CloudWatch, RDS, Lambda, Supabase, EC2, Cloudflare, IAM, AWS Security and AWS Security Ext snapshot implementations only. Original live handlers, the staged RDS live collector and synthetic test fixtures remain unregistered.

The offline catalog command reports candidate and design counts. By default, `tools/list` lists the complete explicit qualified registry; optional startup selection limits both discovery and invocation to the selected tools. Unknown names, invalid inputs, malformed outputs and oversized responses fail explicitly. Limits currently bound admission and response time; cancellation is cooperative, and timed-out calls occupy their slot until their work settles. These limits are not a sandbox or a guarantee of upstream cancellation.

No network server, execution outside reviewed handlers, package distribution release or live provider qualification is claimed here. Real provider wiring, local credential configuration, scoped persistence and provider-specific safety validation are separate gates.

### Select tools for a client

Start without arguments to expose all 108 qualified tools. To expose only a known tool, add `--tool` followed by its exact MCP name to the client's arguments:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/hugr_mcp/packages/runtime/bin/hugr-mcp.mjs",
        "--tool", "stripe_payment_attempt_outcome_snapshot"
      ]
    }
  }
}
```

Repeat `--tool NAME` to select several tools. For example, these are the three snapshots examined by utility48:

```sh
node packages/runtime/bin/hugr-mcp.mjs \
  --tool stripe_payment_attempt_outcome_snapshot \
  --tool pd_dependency_reachability_snapshot \
  --tool vercel_route_configuration_comparison_snapshot
```

The full qualified registry is validated before selection. Selected tools keep their complete descriptors and existing alphabetical discovery order. An excluded tool is absent from `tools/list` and cannot be invoked in that session. Selection is fixed at startup; restart the client process to change it.

Use exact names, with one separate argument after each `--tool`. Missing, empty, duplicate or unknown names, unsupported arguments and combining repeated-name selection with `--catalog` reject startup without echoing the supplied arguments. Aliases and wildcards are not accepted. Run `--catalog` alone to inspect the unchanged global inventory, including all 108 qualified entries.

Selection changes the client's available tools. It does not collect or normalize their inputs, change findings, or establish an operational advantage. The [selection contract and measurements](../../docs/tool-selection.md) distinguish discovery bytes from tokens, latency and the [retained negative utility48 comparison](../../benchmarks/utility48/RESULTS.md).

### Provider and comma-separated previews

Keep `--tool` separate from the preview filters. Pass `--provider aws-rds` after the launcher path to expose only the reviewed offline RDS tools for that server session. For an offline preview, run:

```sh
node packages/runtime/bin/hugr-mcp.mjs --catalog --provider aws-rds
```

Use one exact provider prefix from the catalog IDs. The selected catalog returns `provider` and `qualified`. The unfiltered catalog retains its original shape and counts. An unknown, empty or repeated selection fails startup. Both discovery and invocation use the same filtered registry after full catalog validation. The filter reduces serialized discovery data. It does not avoid loading the compiled tool modules or grant access to any provider.

For a recurring workflow spanning several providers, pass exact offline MCP names in one comma-separated argument. Preview the selection with the following command.

```sh
node packages/runtime/bin/hugr-mcp.mjs --catalog --tools aws_rds_event_volume_snapshot,pd_related_review_coverage_snapshot,stripe_payment_attempt_outcome_snapshot
```

Remove `--catalog` to start the server with that selection. The preview returns `tools` in request order and the corresponding `qualified` entries in catalog order. Missing, empty, repeated, unqualified and unknown names fail the entire selection. Spaces, wildcards and combining the two filters are unsupported. The operator chooses this list before the session. No filter is required for general discovery.

An optional `connected` record on a catalog ID tracks a separate read-only integration. Its name is reserved globally and it needs separate evidence. A candidate cannot be registered. Even an independently qualified connected variant requires an explicit host-supplied entry with matching ID, name and read-only external annotations. This CLI never supplies connected entries. The RDS collector remains an isolated candidate.

### Optional structured-output text policy

`HUGR_MCP_TEXT_MODE=json` (default) preserves the complete serialized JSON in the MCP text fallback and the validated structured output. For MCP clients explicitly verified to consume `structuredContent`, the operator may set `HUGR_MCP_TEXT_MODE=summary`: only the duplicate text fallback becomes a concise decision summary. The full validated structured result, including evidence and limitations, stays unchanged. This option is not suitable for text-only clients. Unknown values fail startup. Error results and noncanonical content are unchanged. No token savings are claimed without measuring the actual model/client path.

For the offline release issue delta, grouping observations, check duration, issuing evidence chain and RDS cost review snapshots, summary text also includes `observations` with selected counts and `limitation` with a tool-specific caveat. The release snapshot includes both new and resolved counts and the two directions of movement, so a zero net change remains distinguishable from zero activity. Summary fields omit row aliases. Clients should still read structured evidence for scope, per-row details and missing sources. If a supported projection cannot be built or would be larger than the full fallback, the server keeps the original text.

### Valid observations without a score

Valid but wholly unscorable observations retain `isError: true` and the first text block `{"error":"insufficient_evidence"}`. They now also return their complete, schema-validated findings in a separate `hugr/unscored/1` structured record and matching second JSON text block. JSON and Summary preserve the same error evidence. The discovery output schema explicitly accepts the successful and unscored records. This preserves the error code and first block; the complete response and discovery shape are extended. See [the unscored evidence contract](../../docs/unscored-evidence.md) for validation, byte limits and client compatibility.

### Available offline tools

- `stripe_price_migration_snapshot`: supplied stable subscription-item baseline/current price observations and optional eligible invoice line evidence (up to 24 items).
- `stripe_balance_reconciliation_snapshot`: supplied normalized ledger opening/closing balances and up to 40 signed unique postings across at most four currencies.

- `vercel_build_duration_snapshot`: one successful build compared with at most 30 explicitly comparable earlier observations (minimum three eligible baseline builds).
- `vercel_artifact_storage_snapshot`: measured sizes and tag groups for up to 50 unique selected artifact aliases; unknown sizes and cache status are explicit.

- `sentry_predeploy_issue_snapshot`: supplied distinct unresolved issue counts for up to 40 project aliases, preserving incomplete and unavailable observations.
- `sentry_backlog_review_snapshot`: supplied normalized unresolved high/medium issue aliases (up to 40), staleness and ownership-state review, no issue text or owner identities.

- `pd_required_field_presence_snapshot`: an explicit matrix of up to 24 services and 12 required-field aliases, distinguishing present, missing and unknown without accepting field values.
- `pd_service_recovery_snapshot`: before/after status pairs for up to 40 selected service aliases, without an all-clear or fleet recovery claim.

- `aws_cloudwatch_metric_statistics_snapshot`: sample-weighted aggregate statistics for up to 60 equal-duration slots; distinguishes missing from observed-empty buckets.
- `aws_cloudwatch_metric_deviation_snapshot`: descriptive comparison across comparable baseline (5–60 slots) and recent (2–30 slots) windows, requiring at least 80% coverage in each and a non-flat, numerically representable baseline.

- `aws_rds_cost_review_snapshot`: review supplied configuration observations for up to 24 selected aliases and optional context of up to 24 reservation observations. No actual savings or billing coverage claim.

- `aws_lambda_reserved_capacity_snapshot`: up to 32 supplied reservation states and optional normalized allocation budget, with an explicit reserved-only partition basis.
- `aws_lambda_provisioned_allocation_snapshot`: up to 32 supplied requested/allocated pairs and normalized lifecycle observations. No actual runtime-health or cold-start claim.
- `aws_lambda_function_url_posture_snapshot`: supplied Function URL AuthType and normalized policy statements; requires both public invocation actions and recognizes explicit Deny, incomplete evidence and the two URL-specific conditions. Not a full AWS IAM authorization evaluator.

- `supabase_project_charge_review_snapshot`: up to 24 selected supplied gross-charge and budget observations in one currency and interval; explicit partial amounts and add-on subsets.
- `supabase_connection_utilization_snapshot`: up to 32 supplied comparable count/capacity pairs in one normalized measurement basis with an explicit review threshold; no causal diagnosis.

- `stripe_cancellation_rate_snapshot`: compares complete supplied subscription-cohort cancellation counts across equal-duration windows; no MRR or causal inference.
- `sentry_release_error_rate_snapshot`: compares supplied distinct request/error counts before and after an explicit release time; no causal or rollback claim.
- `vercel_canary_check_evidence_snapshot`: preserves up to 40 selected check outcomes and separate lifecycle observations; no rollout approval.

- `stripe_refund_amount_review_snapshot`: compares supplied confirmed refund amounts and accounting expectations; pending and inconsistent amounts remain distinct.
- `stripe_entitlement_cohort_snapshot`: reconciles up to 24 supplied disjoint aggregate cohorts of distinct expected recipients, separating observed presence, confirmed absence and unknown; no live entitlement lookup or eligibility claim.
- `pd_grouping_observation_snapshot`: compares supplied aggregate distinct alert counts and nonempty group counts; no alert noise, strategy or tuning claim.
- `supabase_projected_connection_budget_snapshot`: compares supplied observed and hypothetical additional connections against matching budgets; no actual capacity or scale readiness claim.
- `vercel_release_flag_comparison_snapshot`: compares supplied anonymous ordinary release flag expectations and observations, preserving confirmed absence and unknown; no security assessment or rollout action.
- `aws_rds_event_volume_snapshot`: compares supplied distinct routine database event counts in equal-duration windows against an absolute increase threshold; no cause or health claim.
- `pd_related_review_coverage_snapshot`: summarizes supplied aggregate distinct candidate-pair review outcomes, preserving unreviewed pairs; no incident discovery or merge decision.
- `stripe_payment_attempt_outcome_snapshot`: compares supplied aggregate distinct payment-attempt outcomes, preserving pending and unknown; no fraud, conversion or financial action claim.
- `sentry_incident_phase_duration_snapshot`: compares supplied anonymous software incident milestone intervals, preserving missing timestamps and inconsistent chronology; no causal or performance claim.
- `supabase_migration_sequence_evidence_snapshot`: compares supplied ordered anonymous migration observations, preserving known prefix, confirmed gaps and unknowns; no deploy approval.
- `stripe_dispute_amount_reconciliation_snapshot`: reconciles supplied aggregate historical dispute outcome amounts in one currency; no win prediction, net loss or financial recommendation.
- `pd_communication_schedule_snapshot`: compares supplied anonymous software status update deadlines and publication observations; no content assessment or publishing approval.
- `stripe_terminal_inventory_count_snapshot`: reconciles supplied anonymous aggregate inventory counts against supplied expectations, preserving shortfall and excess separately; no configuration compliance claim.
- `aws_lambda_work_count_reconciliation_snapshot`: reconciles supplied disjoint aggregate work-unit count partitions; no delivery, loss or processing health claim.
- `cf_workload_throughput_snapshot`: compares supplied anonymous aggregate completed-work counts and durations with supplied reference targets; no capacity or incident claim.
- `aws_cloudwatch_paired_count_series_snapshot`: compares supplied aligned aggregate count series, retaining missing values and signed differences; no live metric retrieval or causal claim.
- `vercel_check_duration_snapshot`: compares supplied anonymous ordinary CI check durations with supplied budgets; no success or promotion claim.
- `stripe_delivery_duration_distribution_snapshot`: compares supplied anonymous completed-delivery duration bands against a supplied boundary, preserving unknowns and overflow; no endpoint or all-delivery failure claim.
- `pd_handoff_record_evidence_snapshot`: compares supplied anonymous request and acknowledgment documentation observations; no actual handoff or escalation conclusion.
- `supabase_storage_volume_reconciliation_snapshot`: reconciles supplied disjoint aggregate object counts and logical bytes; no compliance, integrity or loss claim.
- `sentry_release_issue_delta_snapshot`: compares supplied aggregate new and resolved issue counts, preserving signed differences; no release attribution or backlog movement claim.
- `pd_workflow_rehearsal_repeatability_snapshot`: compares supplied anonymous ordinary rehearsal outcome pairs, retaining stable failure and changes in either direction; no workflow selection or execution claim.
- `supabase_build_repeat_size_snapshot`: compares supplied repeated artifact sizes against a supplied tolerance; no byte identity, reproducibility or deployment readiness claim.
- `aws_cloudwatch_evaluation_sequence_snapshot`: supplied aligned evaluation slots, adjacent changes and consecutive observed outside-reference runs; unknown slots break runs and comparisons, with no alarm or health inference.
- `cf_interruption_interval_union_snapshot`: supplied coverage and interruption intervals, merged without double counting; uncovered time remains unclassified and covered time alone does not establish health.
- `vercel_subscription_manifest_overlap_snapshot`: supplied expected, observed and intersection counts, retaining missing and unexpected members separately; equal cardinalities do not establish equal membership.
- `pd_assignment_burden_snapshot`: compares supplied anonymous aggregate unique assignment minutes against a median multiplier; no identities or personnel decisions.
- `supabase_recovery_window_evidence_snapshot`: compares supplied target times with reported recovery intervals, preserving gaps and incomplete evidence; no restore authorization or actual recoverability claim.

- `sentry_latency_quantile_snapshot`: compare up to 24 supplied, compatible latency-quantile pairs and sample counts in equal-duration windows; no metric queries or causation.
- `vercel_deployment_outcome_snapshot`: summarize up to 40 supplied distinct attempt outcomes by production, preview or unknown target; no production-impact or rollback conclusion.
- `aws_rds_storage_headroom_snapshot`: review up to 32 supplied matching usable-capacity and free-space observations; no growth, availability or sizing claim.

- `aws_ec2_status_check_snapshot`: up to 24 supplied normalized running-instance status-check observations; impaired, all-OK and incomplete are distinct, without cause or health certification.
- `sentry_alert_frequency_snapshot`: up to 32 supplied rule-attributed distinct incident counts; partial counts are lower bounds, not false-positive noise.
- `vercel_log_drain_evidence_snapshot`: up to 24 supplied anonymous drain configuration and probe observations; an observed probe success is not ongoing delivery assurance.

- `aws_ec2_address_binding_snapshot`: reconciles up to 24 supplied selected address bindings against explicit target expectations; unknown observations remain distinct from known unassociated addresses, with no cost, release or connectivity conclusion.
- `pd_dependency_reachability_snapshot`: observed dependent unions and cycles across up to 24 supplied service aliases, 64 directed dependency edges and one to four focus aliases; incomplete graph evidence is preserved, with no actual impact or independence claim.
- `vercel_certificate_validity_snapshot`: compares up to 24 supplied X.509 validity intervals at an explicit assessment time, including both endpoints and an inclusive review horizon; partial endpoints retain signed deltas, with no trust, renewal or live TLS assurance.

- `aws_cloudwatch_log_event_selection_snapshot`: selects up to 24 supplied normalized events by an explicit time window, category and severity, retaining matched, excluded and indeterminate records and matched-stream counts.
- `pd_change_window_association_snapshot`: associates up to 24 supplied change offsets with an inclusive review window, retaining chronology, signed deltas, all nearest-time ties inside the window and unavailable-time distinctions.
- `vercel_env_presence_transition_snapshot`: compares supplied presence expectations with baseline and current observations for one target, retaining independent checks and distinguishing sustained matches, new matches, new mismatches and persistent mismatches.

- `aws_iam_action_pattern_snapshot`: matches up to 12 supplied candidate actions against up to 8 selected statements and 4 patterns per statement, preserving Allow and Deny witnesses independently, unknown patterns and the explicit denominator; no effective permission or overprivilege verdict.
- `aws_secrets_rotation_timing_snapshot`: compares up to 24 supplied completion timestamps and rotation deadlines with explicit age and horizon boundaries, preserving configuration, absent records, unknowns and dates after assessment independently; no compliance or rotation-success assurance.
- `aws_detective_related_reference_overlap_snapshot`: compares typed finding and finding-group references across up to 6 supplied investigations, preserving a reverse reference index and pairwise observed counts; no finding-group membership, attack path or security conclusion.

- `aws_ec2_ingress_rule_match_snapshot`: matches up to 12 supplied IPv4 TCP/UDP probes against up to 12 selected ingress rules, retaining canonical CIDRs and every matching or unresolved rule reference; no live reachability or effective-access conclusion.
- `stripe_capability_requirement_transition_snapshot`: compares up to six selected capabilities across two supplied observations of the same account, retaining independent status/request changes, complete-list requirement deltas and deadline timing; no account-readiness or payment-causation conclusion.
- `aws_inspector_finding_selection_snapshot`: classifies up to 24 supplied findings against explicit status, severity, exploit and fix criteria, preserving native categories, independent field checks and known exclusions despite missing observations; no risk or remediation-priority verdict.

- `aws_cloudwatch_log_signature_recurrence_snapshot`: recurring caller-normalized log signatures within an explicit window; retains all rows and exact group witnesses, including unknown times and signatures. No cause, onset or health inference.
- `aws_ec2_interface_relationship_snapshot`: supplied same/different expectations for selected VPC, subnet and attached-instance relationships; retains missing, unknown and detached endpoints without claiming connectivity.
- `aws_macie_bucket_finding_threshold_snapshot`: operator-defined per-bucket finding thresholds with explicit severity and attribution uncertainty; partial lists have no finite upper bound. No risk or scan-completeness claim.

- `aws_guardduty_finding_detail_snapshot`: supplied numeric severities against an explicit minimum, preserving unknown fields, type/resource groups and capture-relative update ages. No account-wide threat or live detector-completeness claim.
- `pd_incident_automation_definition_snapshot`: explicit supplied service associations for action/workflow definitions, retaining runner assignment and recorded timestamps. No workflow execution, readiness or success claim.
- `vercel_access_group_assignment_comparison_snapshot`: separately supplied source/target member and project assignments, with exact role-label differences and absence established only by complete lists. No effective-permission or migration outcome claim.

- `cf_worker_binding_target_snapshot`: joins up to 12 supplied Worker bindings with up to 12 lookup observations by exact target kind and alias, retaining missing references, reported not-found targets, identity mismatches, inconclusive bindings, reverse witnesses and unused lookups. No runtime health, root-cause or rollback conclusion.
- `supabase_jwt_configuration_inventory_snapshot`: inventories up to 24 supplied function verification flags and 24 secret-name classifications, retaining independent PostgREST presence flags; the share and coverage use function flags only. Accepts no secret material as dedicated fields and establishes no signing-key dependency, authentication success or rotation impact.
- `stripe_payment_action_evidence_snapshot`: reviews primary action-field presence for up to 16 supplied intent observations, preserving unknown eligibility, independent return-URL and card-capability observations, and known other statuses outside the comparison denominator. No authentication outcome, customer-cohort inference or action execution.

- `cf_device_posture_evidence_snapshot`: joins up to 12 selected devices with supplied focal-rule posture results, fleet observations and an explicit integration reference; retains the posture-by-fleet table, unused records and unknowns. Only known focal posture results enter the score; no actual compliance, integration-health or causal conclusion.
- `sentry_replay_issue_association_snapshot`: joins up to 16 selected replay error references through explicit associations to issue observations, retaining confirmed-unlinked, confirmed-absent and unresolved states, shared-issue reverse witnesses and unused records. No identifier coercion, resolution-rate or escalation claim.
- `vercel_edge_config_fingerprint_snapshot`: compares up to 16 supplied comparable metadata observations with one designated reference using exact digest aliases; retains independent signed item-count and timestamp offsets, including when the reference digest is unknown. No propagation, freshness, project-association or rollback conclusion.


- `stripe_issuing_evidence_chain_snapshot`: audits two explicit links across up to 8 selected disputes, 8 transaction lookups and 8 authorization lookups; compares requested and returned identities, blocks traversal after a transaction mismatch, and retains independent timestamps, approval observations and unused reverse witnesses. No financial, fraud, settlement or legal-outcome conclusion.
- `vercel_release_target_reference_snapshot`: joins up to 6 stage targets and 6 alias targets with 12 deployment lookup observations; retains identity mismatches, unused records and independent current-stage resolution, including observed zero traffic. No production routing, stability, health or rollback conclusion.
- `cf_bgp_prefix_event_association_snapshot`: associates up to 8 selected prefix aliases with 8 announcements and 8 events in each of two source-labeled families using exact references; preserves full witnesses and allows a bounded no-match result only with complete event sets and no unknown event references. No attack, affected-prefix, routing-legitimacy or risk conclusion.

- `stripe_card_authorization_evidence_snapshot`: compares up to 16 supplied authorization observations with one explicit focal card reference, retaining independent card identity/status, known other-card and absent references, unknown membership, and bounded pending-presence witnesses. No cancellation-effectiveness, financial-exposure or compliance-clearance conclusion.
- `pd_incident_service_context_snapshot`: joins up to 6 selected incidents to 6 service lookup observations and compares policy references and team sets of at most 4 aliases each. Identity mismatches block metadata attribution; independent unknown dimensions, partial team witnesses and unused services remain visible. No response-ownership, urgency, cause or impact conclusion.
- `cf_dns_record_selection_evidence_snapshot`: compares up to 8 selected owner-alias/type pairs with 12 supplied records, retaining exact and compatible unresolved witnesses in both directions. No-match requires a complete selection without a compatible unknown row; zone, reported DNSSEC and secondary configuration remain independent. No DNS-resolution, cryptographic-validity or incident-cause conclusion.

- `stripe_authorization_cohort_snapshot`: groups up to 12 supplied authorization observations by exact currency and merchant-category aliases inside an inclusive window, preserving unknown membership, approval flags and separate signed minor-unit sums. No currency conversion, spending, fraud, request-finality or financial-outcome conclusion.
- `sentry_incident_rule_association_snapshot`: traces up to 6 selected incidents through 6 incident lookups and 6 rule lookups, requiring returned-identity matches at each step. Preserves explicit gaps, unresolved chains, independent metadata and raw references from unused or mismatched incidents. No active-duration, severity, threshold-breach or incident-cause conclusion.
- `vercel_sandbox_command_age_snapshot`: evaluates reported running AND creation age above an explicit threshold for up to 12 command observations, retaining separate context from 6 sandbox lookups. Preserves false predicates with an unknown component, future timestamps, exit codes and unused lookup evidence. No execution-duration, hang, orphan, quota or termination conclusion.

- `aws_iam_role_permission_scope_snapshot`: classifies up to 24 supplied normalized permission statements from at most 20 policy aliases and 12 independent trust statements, preserving Allow/Deny observations, condition states, incomplete selections and known-subset ratios in full unscored evidence. No effective-permission, role-compromise or blast-radius evaluation.

- `cf_alert_notification_association_snapshot`: associates up to 12 supplied notification rows with one explicit policy alias and inclusive time window, retaining unknown references, independent alert-type comparisons, policy identity/metadata, three presence states with distinct reasons and up to 6 Logpush observations. No notification-delivery, silence, service-health or incident-cause conclusion.
- `vercel_sso_access_evidence_snapshot`: joins up to 6 selected users to 6 membership and 6 invitation lookups by requested alias, checking returned identities and retaining absent, unknown, omitted and unused evidence with independent SAML context. Only determinate selected membership confirmations enter the share; no authentication, effective-access or lockout-cause decision.
- `supabase_network_address_membership_snapshot`: compares up to 12 supplied IPv4 addresses with 8 CIDRs, preserving all 96 possible pair witnesses in both directions, host-bit normalization and independent reported configuration status. A bounded nonmember requires a complete known range set; no live ban, reachability, threat or enforcement conclusion.

- `stripe_warning_dispute_association_snapshot`: compares up to 8 supplied disputes with 8 warnings by explicit charge references, preserving all 64 possible pair witnesses in both directions, repeated-charge dispute rows and independent signed chronology. A bounded no-match requires a complete warning selection without unresolved references; no Radar-effectiveness, fraud-prevention, dispute-rate or financial-exposure conclusion.
- `sentry_issue_event_detail_snapshot`: joins up to 8 selected issue-event references with 8 requested detail lookups, checking returned-event and focal-issue identities independently. Preserves explicit absence, missing and unused lookups, timestamp discrepancies and normalized exception/frame/breadcrumb/context observations; no event-loss, severity, forensic-completeness or incident-cause conclusion.
- `supabase_function_error_evidence_snapshot`: aggregates up to 8 supplied nonoverlapping function execution/error count pairs with 8 inventory observations, retaining exact forward/reverse joins and independent API counts. The descriptive error share is execution-weighted; known zero pairs contribute coverage without a rate denominator. No function-health, security, cross-population rate or root-cause conclusion.

The three additions above passed local isolated official-client discovery and invocation, complete scored/unscored literal findings, both text modes and strict invalid-input rejection. [Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797) passed 18/18 jobs with the 90-tool production registry; its isolated fixture contained only these 3 candidates, which stayed quarantined from that candidate production CLI. Final registration, installation and merge are recorded separately in [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42). The final 93-tool gate requires 93 scored + 93 unscored + 3 distinction cases, both text modes, exact registry parity and all 11 excluded live SDK clients; the candidate run does not claim that later result.

- `sentry_prevent_repository_context_snapshot`: reviews up to 8 supplied finding observations and 8 VCS integration observations for one explicit repository scope. Retains raw resolution/severity counts under scope mismatch, independent repository identity and metadata, matching-provider activity and signed capture offsets. Only known resolutions in a matched finding scope enter the share; no blast-radius, secret-exposure or scan-readiness conclusion.
- `supabase_auth_identity_chronology_snapshot`: compares up to 8 supplied identity sign-in observations with an identity-checked focal profile after checking each row's owner. Retains before/same/after relations, explicit unresolved reasons, every signed capture offset, provider groups and reciprocal indexes, including unknown or foreign owners. No session-validity, compromise, OAuth-grant or revocation conclusion.
- `vercel_route_configuration_comparison_snapshot`: compares up to 8 supplied route expectations with 8 requested project/route lookups, checking both returned identities before exact requested type, destination and method-set comparisons. Preserves explicit absence, known mismatches alongside unknown criteria, not-requested fields, missing/unexpected methods, header-name context and unused lookups. No authentication-enforcement, authorization or public-exposure conclusion.

The three batch43 additions passed local provider typecheck/full suites and four isolated official-client tests on their first executions. Their six complete literal expectations were frozen independently before analyzer review. Candidate production remains the preserved **93-tool** registry, and the isolated fixture exposes exactly **3** candidates; its [Foundation CI run 48927331719](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) passed **18/18 jobs**, including 93 scored + 93 unscored + 3 distinction installation cases and all four isolated batch tests. Root and an independent reviewer checked all nine complete measurement markers and the installation receipt. This candidate result is separate from final production registration. The final **96-tool** registration, installation and merge gate is tracked in [the batch PR](https://github.com/gustavomhss/hugr_mcp/pull/47), requiring 96 scored + 96 unscored + 3 distinction cases, JSON and Summary parity, exact registry parity and all 11 excluded live SDK clients.

- `vercel_firewall_control_comparison_snapshot`: compares three explicitly expected enabled/disabled/not-requested states with identity-checked attack-mode and firewall-configuration lookups, retaining eight rules and eight bypass observations as independent context. False, absent and unknown remain distinct; no attack, normalization-readiness, security-effectiveness or remediation conclusion.
- `cf_fleet_interval_event_association_snapshot`: associates up to eight explicit fleet count intervals with eight events by focal location and inclusive supplied time bounds, retaining up to 64 interval/event pairs through reciprocal matching/unresolved indexes and recoverable nonmatching complements, with independently known count deltas. Reversed/missing bounds remain unresolved unless identity excludes a pair; no connectivity-cause, session, user or device attribution conclusion.
- `cf_dlp_profile_configuration_snapshot`: compares reported validation presence for up to eight enabled profile entries after independent lookup/collection identity checks, retaining eight gateway rules with up to four explicit profile references each and separate logging context. Disabled/unknown entries and false conjunction components remain visible; no payload, detection-accuracy, true/false-positive or enforcement conclusion.

Batch44 preserves all 96 preceding tool descriptions byte for byte and in their original order. Its root-authored complete literal expectations were frozen before analyzer review; connectivity's reviewer independently recalculated all 72 oracle relations before source review, then sent aggregate totals to its implementer before the commit closed. The implementer reports source and tests were already written. Local runtime typecheck and **4 official-client tests / 1 file** passed on their first executions, preserving complete scored/unscored findings and JSON/Summary parity. Candidate production remains **96 tools** with exactly **3** candidates in the isolated fixture. The initial [Foundation run 48932433884](https://github.com/gustavomhss/hugr_mcp/actions/runs/48932433884) failed one unrelated legacy Sentry ranking assertion; its new provider/runtime suites and 96-tool installation passed. The corrected candidate 1111bfca1b390b93af6c88568ea107c5b3c363e1 changes only that test beyond the original 16 candidate files, which remain byte-identical. [Corrected CI 48933439698](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698) passed **18/18 jobs and 190/190 steps**, including runtime 182/44 and the 96 scored + 96 unscored + 3 distinction installation cases. Root verified actual checkout, ordered parents and tree, all nine complete measurement markers and the full installation receipt; an independent reviewer confirmed all 18 full logs and 17 checkout records. This remains candidate evidence at 96 production tools. Local promotion subsequently passed typecheck and 18 tests / 2 files on first execution, invoked the three new names and rejected their legacy names, and retained all six runtime markers. Promotion suite SHA-256: `c3bb354d486d158c4806d73ef5db1bc6d3c881a65bab03b8811da63e5ca6236b`. The separate [final registration, installation and merge gate](https://github.com/gustavomhss/hugr_mcp/pull/50) expands to **99 tools**, requiring 99 scored + 99 unscored + 3 distinction cases, both text modes, exact registry parity and all 11 excluded live SDK clients. No static review or earlier candidate receipt establishes a later execution result.

- `vercel_firewall_exception_reference_snapshot`: reviews exact address-alias references between up to eight supplied exceptions and eight rules with four conditions each. Independent scope checks, raw equalities, unknown relations, operators and negation remain visible; no condition evaluation, effective bypass, risk or removal-safety conclusion.
- `cf_identity_provider_application_snapshot`: resolves up to eight applications with four explicit provider references each against eight requested account/provider lookups. Retains confirmed absence, omitted lookups, returned-identity disagreements, reciprocal and unused witnesses, and independent SCIM metadata; no authentication, authorization, synchronization or incident-cause conclusion.
- `cf_waf_group_configuration_snapshot`: compares reported on/off/default_off modes for up to eight groups after package lookup, collection and row identity checks, preserving eight rulesets and eight overrides as independent context. Keeps raw mode/count distinctions and signed timestamps; no pattern evaluation or effective-enforcement conclusion.

- `cf_account_actor_reference_snapshot`: Offline: review exact actor-alias references between supplied audit events and scoped member/token inventories, retaining reciprocal witnesses and independent action, time and two-factor configuration observations. No compromise or authorization conclusion.
- `cf_campaign_indicator_issue_snapshot`: Offline: review explicit dataset/event membership and literal typed references between supplied indicators and issue observations, retaining unresolved relationships and independent severity/resolution context. No exposure or campaign-attribution conclusion.
- `cf_route_tunnel_reference_snapshot`: Offline: review exact supplied route nexthop/tunnel endpoint references with account-scope checks, complete reciprocal witnesses and independent configuration context. No forwarding, availability or reachability conclusion.
- `cf_email_url_verdict_snapshot`: Offline: resolve supplied email URL findings against caller-selected existing scan observations, separating identity, verdict availability, raw flags and chronology. No scan execution or email risk classification.
- `cf_waf_custom_rule_state_snapshot`: Offline: review supplied custom-rule enabled states after resolving ruleset references and checking zone, kind and phase, retaining reciprocal references and independent IP Access metadata. No enforcement or incident conclusion.
- `cf_radar_period_comparison_snapshot`: Offline: compare supplied normalized category percentages across explicit periods with series, filter and unit checks, preserving exact percentage-point deltas and independent BGP/outage chronology. No traffic-volume or causal claim.

The publication cap is **20,000 UTF-8 bytes per canonical scored envelope or complete unscored outer record**. It does not cap the duplicated MCP transport. For the specified Vercel route case, structured content was 10,502 bytes while the full JSON MCP response was 22,266 bytes because the text fallback repeated the complete evidence. The same content remained present in Summary structured output. These are specified-fixture measurements, not token, latency or model-utility claims.

All listed offline tools require no provider credentials, read no files, make no provider requests and perform no mutation. Supply normalized, non-sensitive aliases and observations; the tools do not attest data provenance, bank settlement, cache efficiency, storage cost, release readiness, account-wide compliance, fleet recovery, metric health, statistical significance, database migration feasibility, or live account correctness. See the tool migration specifications and evidence records in the repository. Preserved live handlers and pending designs remain outside the qualified registry.

## Imported-ID qualification complete

All 108 imported IDs have individually reviewed offline snapshot adapters in the explicit registry. Their complete findings survive absent scoring denominators through `hugr/unscored/1`. The production installation matrix checks one scored and one unscored case per registered adapter plus three distinction cases in both JSON and Summary modes, exact discovery parity, an unrelated working directory, production dependencies only and exclusion of 11 live SDK clients. [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records the final 108-tool gate separately from [candidate Foundation](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504) at the 102-tool baseline. The CLI remains a source-checkout launcher; public distribution packaging is a separate gate.
