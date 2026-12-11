# aws_iam_action_pattern_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `aws-iam/policy_overprivilege_scan`; MCP name: `aws_iam_action_pattern_snapshot`.
- Qualification scope: **offline_snapshot**; original live code and legacy names remain unqualified.
- Exact reviewed candidate: [`08e6eddbf582cf77d2629b4bebc19713b00bcb08`](https://github.com/gustavomhss/hugr_mcp/commit/08e6eddbf582cf77d2629b4bebc19713b00bcb08).
- Tested merge reference: `b962a01c6b7a92bd32fe448186c7b53f8365a1c5`, combining this candidate with base `1cb985c607ee98ab93158d686e63c938df05b462`; its tree matches the candidate exactly.
- Operator question: Which of the supplied candidate action strings match selected Allow or Deny Action patterns, and which absence claims remain unknown?
- Source: [snapshot.ts](../../packages/aws-iam/src/tools/tl_policy_overprivilege_scan/snapshot.ts); fixtures: [snapshot.test.ts](../../packages/aws-iam/src/tools/tl_policy_overprivilege_scan/snapshot.test.ts); complete contract: [MIGRATION.md](../../packages/aws-iam/src/tools/tl_policy_overprivilege_scan/MIGRATION.md).

No raw policy parsing, NotAction, resource or condition evaluation, effective authorization, policy precedence, overprivilege, privilege escalation or AWS action-existence validation.

Strict bounded normalized observations are supplied by the caller. Identity, authorization to inspect the original evidence, normalization, provenance and selection completeness remain caller responsibilities. The implementation loads no credentials, invokes no provider client, reads no files, persists no history and performs no mutation. Its bounded synchronous calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

The namespace is literal and matching is case-insensitive and anchored to the whole candidate action. Global * and action-segment * and ? use bounded dynamic programming without a regex cache. Every matching canonical pattern index is retained under its original statement alias. Allow and Deny are independent evidence sets; neither cancels the other. A positive match remains known. A missing match becomes unknown if that effect has unavailable patterns or the selected collection is partial. Score is Allow-matched candidates divided by candidates with determinate Allow states; confidence is that denominator divided by all supplied candidates. Both are descriptive, with unknowns excluded explicitly. A partial selection can consequently score 100% among its positive determinate candidates. Complete empty statements yield a genuine zero; partial empty statements have no score. Known Deny evidence remains visible when the Allow denominator is absent.

Every supplied analytical observation is retained. Canonical ordering is deterministic and input data is not mutated. The migration specification records the exact grammar, bounds, missing/empty/partial states, unsupported legacy claims and domain-specific partitions.

Valid observations without a defensible score preserve full typed findings through `hugr/unscored/1`. They retain `isError: true`, the original `insufficient_evidence` first text block and a second complete JSON block identical to structured content. No successful decision, score or confidence is invented. Unscored JSON and Summary responses are identical. Invalid inputs produce sanitized `invalid_arguments` without supplied details or analytical payloads.

## Candidate validation

[Foundation CI 48825832601](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601) passed **18/18 jobs**. The [provider job 150126729763](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126729763) passed **40 tests**, including **30 new analytical cases**. The [runtime job 150126729894](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126729894) passed **126 tests**, including four new real-stdio tests for this batch.

The [candidate standalone job 150126643010](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126643010) passed with the preceding 58 scored fixtures, 58 unscored fixtures and three distinction cases in JSON and Summary modes, from an unrelated working directory after a production-only frozen install. It also proved that all **11** live SDK clients are unresolvable from their respective IAM, AWS Security and AWS Security Ext owner packages.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation, relevant typechecks and original regressions | PASS | Complete Foundation run and provider/runtime jobs above |
| Deterministic analysis, boundaries and missing/empty/partial evidence | PASS | 30 new analytical cases and independent source review |
| Strict input, retained canonical findings and 20,000-byte payload gate | PASS | Provider fixtures and measurements below |
| Official SDK discovery, invocation and scored JSON/Summary parity | PASS | Fixed-clock real subprocess fixture, discovery before invocation |
| Complete unscored findings and identical text/structured evidence | PASS | Exact findings and both text blocks asserted in both modes |
| Sanitized invalid input and candidate/legacy production quarantine | PASS | Four batch runtime tests at the candidate head |
| Development-only SDK isolation and clean production installation | PASS | Owner-relative checks for all 11 clients; pinned versions unchanged |
| Independent analytical, integration and promotion source reviews | PASS | Separate read-only reviewers; no local project execution |
| Live provider permissions, collection or authorized account testing | N/A | No live provider path is invoked or qualified |

Analytical review was performed by `finding_groups_qualification`; integration/dependency review by `rotation_qualification`; and promotion review by `finding_groups_qualification`. These are independent agent source reviews, not claimed human GitHub approvals. Original imported implementation files and regression tests remain unchanged. The lockfile changes only four importer blocks; its external package resolutions and snapshots remain byte-identical to the base.

### Failure retained and corrected

The [first candidate run 48825047098](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825047098) at `3a98c404add56223dfc87091500fc52921581649` failed the maximum scored IAM publication check with `payload_too_large`: 39 provider tests passed and one failed. The correction removed an optional advisory action and shortened repeated envelope prose. Matching code, input limits, complete findings, witness references, scored fixture observations and unscored behavior were unchanged. The same maximum input and strict 20,000-byte validation remain in the suite; a pre-validation byte marker now makes future failures measurable. The corrected candidate passed all 40 provider tests. IAM intentionally emits an empty `next_actions` array.

## Serialization measurements

The maximum scored fixture retains eight 48-character statement aliases, four distinct 96-character patterns per statement, twelve distinct 96-character candidate actions and all 96 statement witnesses with every matching pattern index. Its partial envelope measured **19,158 bytes**. The separate maximum unscored all-Deny fixture retains all known witnesses and asserts a canonical record below 20,000 bytes; its exact size is not logged.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 9362 |
| Scored response with Summary text policy | 4782 |
| Identical scored structured content in either policy | 4417 |
| Unscored structured content, identical in either policy | 1300 |

These are exercised fixture measurements, not exhaustive maximum-size proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts duplicate scored text while preserving complete structured evidence. Unscored errors are not compacted. The payload bound applies to the canonical envelope or unscored record, not the complete MCP response containing text and structured copies. The literal `providerCalls: 0` markers are supported by pure-source inspection and are not instrumented network traces. No superiority claim is inferred from byte size.

## Decision and production registration

Accept the bounded offline implementation on the candidate CI and source-review evidence above. Register only its explicit snapshot name and retain rejection of the original live name. Catalog, registry, production invocation, scored install fixtures and unscored matrices must agree on **61 qualified tools out of 108 IDs**, spanning all 13 provider workspaces.

The separate promotion commit and final Linux CI are recorded in [PR #30](https://github.com/gustavomhss/hugr_mcp/pull/30) before merge. That registration gate must pass every Foundation lane and invoke all 61 scored plus 61 unscored fixtures and the three retained distinction cases in both text modes, from an unrelated working directory after a production-only frozen install, with all 11 SDK exclusion checks preserved. No live integration or public runtime distribution is certified by this record.
