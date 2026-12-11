# aws_detective_related_reference_overlap_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `aws-security-ext/detective_finding_groups`; MCP name: `aws_detective_related_reference_overlap_snapshot`.
- Qualification scope: **offline_snapshot**; original live code and legacy names remain unqualified.
- Exact reviewed candidate: [`08e6eddbf582cf77d2629b4bebc19713b00bcb08`](https://github.com/gustavomhss/hugr_mcp/commit/08e6eddbf582cf77d2629b4bebc19713b00bcb08).
- Tested merge reference: `b962a01c6b7a92bd32fe448186c7b53f8365a1c5`, combining this candidate with base `1cb985c607ee98ab93158d686e63c938df05b462`; its tree matches the candidate exactly.
- Operator question: Which typed finding or finding-group references recur across supplied investigation observations, and what observed overlap exists between each pair?
- Source: [snapshot.ts](../../packages/aws-security-ext/src/tools/tl_detective_finding_groups/snapshot.ts); fixtures: [snapshot.test.ts](../../packages/aws-security-ext/src/tools/tl_detective_finding_groups/snapshot.test.ts); complete contract: [MIGRATION.md](../../packages/aws-security-ext/src/tools/tl_detective_finding_groups/MIGRATION.md).

No live Detective collection, finding-to-group membership edges, inferred threat relationships, severity, attack paths, shared cause, independence or security assurance.

Strict bounded normalized observations are supplied by the caller. Identity, authorization to inspect the original evidence, normalization, provenance and selection completeness remain caller responsibilities. The implementation loads no credentials, invokes no provider client, reads no files, persists no history and performs no mutation. Its bounded synchronous calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; it adds no independent cancellation guarantee.

## Analytical and transport semantics

Finding aliases and finding-group aliases have separate namespaces. The sorted reverse reference index is the deduplicated typed union and preserves every investigation association. Each unordered investigation pair retains same-kind observed overlap counts. If either list is unavailable, all pair overlap counts are null; a partial available pair can retain a known observed zero. Score is distinct typed references present in at least two investigations divided by the distinct observed typed union. Confidence is complete investigation lists divided by selected lists. Partial positive unions can score with zero complete-list fraction; the score is not a bound or estimate for the complete provider dataset. An empty observed union is unscored and retains complete-empty, partial-empty and unavailable observations separately.

Every supplied analytical observation is retained. Canonical ordering is deterministic and input data is not mutated. The migration specification records the exact grammar, bounds, missing/empty/partial states, unsupported legacy claims and domain-specific partitions.

Valid observations without a defensible score preserve full typed findings through `hugr/unscored/1`. They retain `isError: true`, the original `insufficient_evidence` first text block and a second complete JSON block identical to structured content. No successful decision, score or confidence is invented. Unscored JSON and Summary responses are identical. Invalid inputs produce sanitized `invalid_arguments` without supplied details or analytical payloads.

## Candidate validation

[Foundation CI 48825832601](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601) passed **18/18 jobs**. The [provider job 150126729871](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126729871) passed **24 tests**, including **17 new analytical cases**. The [runtime job 150126729894](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126729894) passed **126 tests**, including four new real-stdio tests for this batch.

The [candidate standalone job 150126643010](https://github.com/gustavomhss/hugr_mcp/actions/runs/48825832601/job/150126643010) passed with the preceding 58 scored fixtures, 58 unscored fixtures and three distinction cases in JSON and Summary modes, from an unrelated working directory after a production-only frozen install. It also proved that all **11** live SDK clients are unresolvable from their respective IAM, AWS Security and AWS Security Ext owner packages.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen installation, relevant typechecks and original regressions | PASS | Complete Foundation run and provider/runtime jobs above |
| Deterministic analysis, boundaries and missing/empty/partial evidence | PASS | 17 new analytical cases and independent source review |
| Strict input, retained canonical findings and 20,000-byte payload gate | PASS | Provider fixtures and measurements below |
| Official SDK discovery, invocation and scored JSON/Summary parity | PASS | Fixed-clock real subprocess fixture, discovery before invocation |
| Complete unscored findings and identical text/structured evidence | PASS | Exact findings and both text blocks asserted in both modes |
| Sanitized invalid input and candidate/legacy production quarantine | PASS | Four batch runtime tests at the candidate head |
| Development-only SDK isolation and clean production installation | PASS | Owner-relative checks for all 11 clients; pinned versions unchanged |
| Independent analytical, integration and promotion source reviews | PASS | Separate read-only reviewers; no local project execution |
| Live provider permissions, collection or authorized account testing | N/A | No live provider path is invoked or qualified |

Analytical review was performed by `rotation_qualification`; integration/dependency review by `rotation_qualification`; and promotion review by `finding_groups_qualification`. These are independent agent source reviews, not claimed human GitHub approvals. Original imported implementation files and regression tests remain unchanged. The lockfile changes only four importer blocks; its external package resolutions and snapshots remain byte-identical to the base.

## Serialization measurements

The maximum-bound scored fixture retains six investigations, 24 distinct typed references including six group references, 64 reference occurrences and all 15 pair rows. Its envelope measured **18,780 bytes**. The maximum-investigation unscored fixture measured **5,519 canonical record bytes**.

| Synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 12890 |
| Scored response with Summary text policy | 6546 |
| Identical scored structured content in either policy | 6156 |
| Unscored structured content, identical in either policy | 1502 |

These are exercised fixture measurements, not exhaustive maximum-size proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts duplicate scored text while preserving complete structured evidence. Unscored errors are not compacted. The payload bound applies to the canonical envelope or unscored record, not the complete MCP response containing text and structured copies. The literal `providerCalls: 0` markers are supported by pure-source inspection and are not instrumented network traces. No superiority claim is inferred from byte size.

## Decision and production registration

Accept the bounded offline implementation on the candidate CI and source-review evidence above. Register only its explicit snapshot name and retain rejection of the original live name. Catalog, registry, production invocation, scored install fixtures and unscored matrices must agree on **61 qualified tools out of 108 IDs**, spanning all 13 provider workspaces.

The separate promotion commit and final Linux CI are recorded in [PR #30](https://github.com/gustavomhss/hugr_mcp/pull/30) before merge. That registration gate must pass every Foundation lane and invoke all 61 scored plus 61 unscored fixtures and the three retained distinction cases in both text modes, from an unrelated working directory after a production-only frozen install, with all 11 SDK exclusion checks preserved. No live integration or public runtime distribution is certified by this record.
