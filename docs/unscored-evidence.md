# Valid offline observations without a defensible score

## Contract

A qualified offline tool can receive valid observations but lack a defensible decision denominator. Examples include unknown evaluation slots, missing samples, a flat baseline, pending outcomes and a known empty manifest union. These cases retain their analytical findings and remain errors for callers expecting a scored decision.

The runtime publishes a separate versioned record:

```json
{
  "protocol": "hugr/unscored/1",
  "tool": "qualified_snapshot_name",
  "error": "insufficient_evidence",
  "findings": {}
}
```

The actual findings use the existing tool-specific schema and preserve all supplied analytical distinctions. No score, verdict, timestamp, confidence or scope is invented to fit a successful `hugr/1` envelope.

## MCP representation and compatibility

`isError` remains `true`. The first text block remains exactly `{"error":"insufficient_evidence"}`. A second text block contains the complete serialized `hugr/unscored/1` record, and `structuredContent` contains the same record.

This preserves the error code and first text block used by existing clients. The full response gains a second block and structured evidence; consumers that assume a single block must handle the documented extension. Successful `hugr/1` envelopes keep their existing format and scoring semantics.

The output schema advertised during discovery is an object accepting either the existing successful envelope or the new unscored record. Clients must validate the advertised schema rather than assume a top-level `properties.protocol` layout. The pinned official TypeScript SDK validates present structured content even when `isError` is true; tests discover tools before invoking them so that this validation is exercised.

References: [MCP structured results](https://modelcontextprotocol.io/specification/2025-11-25/server/tools#structured-content), [pinned SDK client](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.29.0/src/client/index.ts) and [pinned SDK schemas](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.29.0/src/types.ts).

## Publication boundary

Only explicitly opted-in, reviewed offline adapters can attach findings through `UnscoredSnapshotFailure`. The runtime supplies the fixed protocol, configured tool identity and fixed error code. Generic errors, staged live adapters, invalid inputs and arbitrary exception text do not gain an evidence payload.

Before publication, the runtime validates JSON representability, the strict outer record and the tool-specific findings schema. It compares original and validated JSON without depending on object key order, rejecting transformations or dropped fields. The canonical payload is limited to 20,000 UTF-8 bytes; excess fails explicitly without truncation. This is a payload bound, not a cap on the complete MCP response with its text and structured copies.

JSON and Summary return the same complete unscored error response. Summary continues to compact only successful duplicate text. Cancellation and timeout take precedence over late findings.

## Coverage and limits

All 90 currently qualified offline adapters opt in. Existing qualified tools retain their analytical implementations, input schemas, names, catalog qualification scopes and unscored evidence behavior. The unregistered live RDS adapter keeps its existing classified errors.

Examples of bounded snapshots covered by this contract include the following. `aws_ec2_address_binding_snapshot` retains all supplied expectations and binding observations when every observation is unknown. `pd_dependency_reachability_snapshot` retains the supplied graph and derived findings when every dependency list is unavailable or no selected non-focus denominator exists. `vercel_certificate_validity_snapshot` retains supplied endpoints and independently known signed deltas when no complete interval is comparable. Each returns typed findings without inventing a score or successful envelope.

The event and comparison snapshots retain their own missing-denominator distinctions. `aws_cloudwatch_log_event_selection_snapshot` preserves all selected events and per-criterion checks when no known in-window selector population can be scored. `pd_change_window_association_snapshot` retains known change chronology, review radii and distinct unavailable-time reasons when the reference or comparison times are missing or the selection is empty. `vercel_env_presence_transition_snapshot` retains independently known baseline/current checks and presence changes when no complete three-way comparison is available.

The action, rotation and reference snapshots also retain independent observations when their score denominator is absent. `aws_iam_action_pattern_snapshot` preserves known Deny matches and unresolved Allow evidence. `aws_secrets_rotation_timing_snapshot` preserves known deadlines, absent records and completion dates after assessment even when no completion age is comparable. `aws_detective_related_reference_overlap_snapshot` distinguishes known empty, partial empty and unavailable investigation lists when their observed typed-reference union is empty.

The ingress, capability and finding snapshots retain the same full-evidence behavior. `aws_ec2_ingress_rule_match_snapshot` preserves the supplied rules, canonical CIDRs and unresolved rule witnesses when no selected probe can be classified. `stripe_capability_requirement_transition_snapshot` retains request, requirement and deadline comparisons even when no status pair is comparable. `aws_inspector_finding_selection_snapshot` retains all field observations and criteria checks when no row is determinate; known native categories remain distinct from null fields.

The Worker, JWT configuration and payment action snapshots preserve independent evidence when their comparison denominator is absent. `cf_worker_binding_target_snapshot` retains all bindings, exact typed-target lookup observations, reverse witnesses and unused lookups when no binding is determinate; an omitted lookup remains inconclusive even under a complete declared lookup selection. `supabase_jwt_configuration_inventory_snapshot` retains PostgREST presence flags and secret-name classifications when no function verification flag is known. `stripe_payment_action_evidence_snapshot` retains all action shapes, independent return-URL presence and card-capability flags when no primary action material is comparable. For each tool, an empty eligible denominator has null coverage, while a nonempty wholly unknown comparison population has zero coverage; neither receives an invented zero score. Complete-empty, partial-empty and unavailable selections retain their distinct states.

The device-posture, replay-association and Edge Config snapshots preserve contextual evidence when their primary comparison cannot be scored. `cf_device_posture_evidence_snapshot` retains fleet observations, rule/integration relationships, the posture-by-fleet table and unused posture records when no selected device has a known focal-rule result. `sentry_replay_issue_association_snapshot` retains explicit mappings, issue statuses and unused observations when every selected reference remains unresolved; missing mappings and issue observations stay unknown even under complete declared selections. `vercel_edge_config_fingerprint_snapshot` retains all supplied metadata and independently known count/time differences when the designated reference digest is unknown. Empty primary selections have null coverage, while nonempty wholly unscorable selections have zero coverage; neither becomes an invented zero score.


The Issuing, release-target and BGP snapshots also preserve their complete typed source evidence when their primary denominator is absent. The [complete hand-computed cases](../packages/runtime/test/issuing-release-bgp-cases.mjs) retain full expected findings rather than generating expectations from the analyzers:

- `stripe_issuing_evidence_chain_snapshot`: two unresolved selected disputes retain distinct missing-lookup and unknown-reference reasons, all four supplied transaction lookups and all three authorization lookups. Independent timestamps, true/false/null approval observations and raw reverse references remain available, including the authorization reference of an unused mismatched transaction. Those records cannot silently complete a selected chain.
- `vercel_release_target_reference_snapshot`: one stage target and two alias targets remain unresolved while the current stage is independently observed with traffic zero. All three unused deployment observations retain their returned identities, statuses and creation timestamps; empty witness arrays do not erase them. Current-stage evidence does not add a scored reference.
- `cf_bgp_prefix_event_association_snapshot`: four selected prefix associations remain unresolved under partial/unavailable event sources and an unknown event prefix reference. All four announcements, both supplied event rows, unused observations and the unavailable empty event family remain visible. Two known announcement witnesses for one prefix do not establish an event association.

Each nonempty unresolved primary selection has zero resolution coverage and a null score share. Empty primary selections have null coverage. Full unscored records preserve every accepted row and source state in JSON, Summary and structured content; no evidence is trimmed and no unknown observation becomes a zero score.

The card-authorization, incident/service-context and DNS-selection snapshots preserve independent dimensions even when their comparisons cannot be scored. Their [complete hand-computed cases](../packages/runtime/test/card-incident-dns-cases.mjs) retain full literal findings:

- `stripe_card_authorization_evidence_snapshot`: five selected authorizations retain a matched card observation labeled canceled, its creation offset, known nonpending status with unknown membership, explicit other-card/absent references, and both unresolved pending witnesses. Unknown membership remains eligible even with known nonpending status; only known other-card and absent references leave the coverage denominator. Current canceled metadata does not establish cancellation effectiveness or supply a score.
- `pd_incident_service_context_snapshot`: all six incident observations and five service lookups survive, including three identity-matched joins, a returned-identity mismatch, explicit no-service and an omitted lookup. Unknown policy references and partial team sets leave all ten eligible dimensions unscored while preserving observed team witnesses, known status/urgency and both unused service observations. An explicit no-service reference excludes its two dimensions; unresolved references stay eligible.
- `cf_dns_record_selection_evidence_snapshot`: two owner/type queries remain unresolved in a complete record selection because each has a compatible unknown key. All five records remain, including three unused rows; unavailable zone context, a known reported DNSSEC error, configured secondary state with zero reported peers and unknown check time remain separate observations. None supplies a DNS failure or cause conclusion.

These snapshots distinguish an empty eligible denominator, with null coverage, from a nonempty unresolved denominator, with zero coverage. A known independent observation or bounded negative may remain available without a scored comparison. Both text modes and structured content retain every accepted field and witness under the same unscored publication contract.

The authorization-cohort, incident/rule-association and sandbox-command-age snapshots preserve their separate comparison and context dimensions when no score can be supported. Their [complete hand-computed cases](../packages/runtime/test/authorization-incident-sandbox-cases.mjs) retain full literal findings:

- `stripe_authorization_cohort_snapshot`: all nine authorization rows survive when every known in-window approval becomes unknown. Two exact currency/category cohorts retain their witnesses and separate signed sums of 250 and −50 minor units; five ungrouped rows, known outside-window approval flags, unknown-time membership, missing keys and null versus zero amounts remain visible. The seven eligible rows have zero comparison coverage. Group membership and known amounts do not manufacture an approval denominator or a cross-currency total.
- `sentry_incident_rule_association_snapshot`: all six selected chains remain unresolved while retaining six incident lookups and six rule lookups. Returned-identity mismatches, unknown incident/rule outcomes, an unknown rule reference and an omitted incident lookup remain distinct. A mismatched incident's known raw rule reference and an unused incident's raw reference survive without completing a selected chain. Known statuses, signed timestamp offsets, zero window/threshold values and unused rule metadata remain available.
- `vercel_sandbox_command_age_snapshot`: all eight command predicates remain unknown while all five sandbox lookups, forward/reverse witnesses and independent exit codes remain visible. Known old creation ages with unknown status, missing times with reported running, and future offsets retain different reasons. Matching sandbox identity, reported stopped/running labels and known exit codes never supply the missing predicate component.

These nonempty unresolved cases have zero numerical coverage and a null share; empty eligible selections instead retain null coverage. Unknown metadata and unrelated observations remain visible even when another comparison is determinate. JSON, Summary and structured content preserve the same complete unscored record under the unchanged canonical-object limit.

The IAM role-scope snapshot also preserves a known-subset ratio when a complete permission decision cannot be supported. Its [complete hand-computed cases](../packages/runtime/test/iam-role-scope-cases.mjs) retain all six permission statements, all four trust statements, scope metadata and source states. One unknown permission action leaves five of six permission observations complete. Three of four comparable Allow statements remain broad, so `broadAllowSharePercent` retains the descriptive value 75 while `scoreStatus: "unknown_permission_facts"` prevents a scored envelope. The separate trust observations preserve a known wildcard Allow, a Deny, a scoped service principal and an unknown condition. Neither the known ratio nor the trust context manufactures an aggregate decision. Empty selections retain null ratios; incomplete selection and unknown permission facts remain distinct reasons for complete unscored evidence.

The alert-notification, SSO-access and IPv4-membership snapshots preserve their independent context when a primary comparison cannot be scored. Their [complete hand-computed cases](../packages/runtime/test/alert-access-network-cases.mjs) retain literal findings authored before analyzer derivation review:

- `cf_alert_notification_association_snapshot`: all ten notification rows remain unresolved while all four Logpush observations survive. A returned-policy identity mismatch preserves its raw enabled/type metadata without attributing it to the selected policy; explicit focal references, unknown references, known timestamps, missing times and signed Logpush offsets remain distinct. Matching alert types or known Logpush fields do not create a policy association.
- `vercel_sso_access_evidence_snapshot`: all six selected users remain unresolved while six membership lookups and six invitation lookups survive, including two unused rows from each source. Unknown confirmation, explicit unknown lookup outcomes, returned-identity mismatch and missing requested lookups remain separate. An accepted invitation and an identity-matched team with enforced-but-unknown connection status do not create a confirmed member.
- `supabase_network_address_membership_snapshot`: all six address comparisons remain unresolved under a partial four-range selection. Two known addresses retain eight nonmatching pair witnesses; four unknown addresses retain sixteen unknown pairs. Every pair remains indexed in both directions, and all normalized CIDR bounds plus the reported `not_applied` configuration remain visible. Those negative pairs cannot establish overall nonmembership in an incomplete set.

Each nonempty unresolved primary selection has zero numerical coverage and a null score share; empty primary selections instead have null coverage. Both text modes preserve the complete `hugr/unscored/1` record. The [candidate Foundation run 48920268030](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030) passed the isolated cases and the existing 87-tool installation matrix. [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41) is the separate final registration, 90-tool installation and merge record; the candidate receipt does not itself certify that later gate.

A checked-in matrix includes one valid unscorable fixture for each registered tool and additional cases distinguishing known empty from unavailable, absent samples from flat baseline, and unknown capacity from zero capacity. Production stdio and the clean production-only installation both exercise the exact matrix in JSON and Summary modes. Existing scored and partial-result regressions remain required.

Findings describe supplied observations. This record does not prove provenance, completeness or correctness of those inputs, and it does not qualify live provider access. Historical qualification records remain evidence for their named commits; this runtime contract supersedes the earlier transport limitation tracked in [issue #16](https://github.com/gustavomhss/hugr_mcp/issues/16).
