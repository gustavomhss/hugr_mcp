# BGP prefix/event associations — offline qualification

- Catalog ID: `cloudflare/bgp_anomaly_investigation`.
- Explicit MCP name: `cf_bgp_prefix_event_association_snapshot`.
- Scope: `offline_snapshot`; the preserved original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/cloudflare/src/tools/tl_bgp_anomaly_investigation/snapshot.ts).
- Full operator contract and preservation boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/cloudflare/src/tools/tl_bgp_anomaly_investigation/MIGRATION.md).
- Local provider candidate (local commit): `5f020b199b5f50fa872711defdff27971d085f0e`.

## Operator question and bounds

Which selected prefix aliases have exact matches among the supplied announcement and source-labeled event observations, which event associations remain unresolved, and which observations are unused?

The strict input accepts scope and capture time, the fixed basis `supplied_exact_prefix_event_associations`, independent complete/partial/unavailable source states, and at most eight selected prefix aliases, eight announcements, eight hijack-labeled events and eight leak-labeled events. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Capture and known event times use shared integer epoch seconds from 1 through 4,102,444,800.

Selected prefixes and observation identities are unique within each independent family. The same label can appear in different namespaces without creating a relationship. Every announcement or event has an explicit prefix reference: known with an alias, or unknown. There is no absent-reference variant that could masquerade as an absence of events. A known reference to an unselected prefix is accepted and retained as unused. Events additionally require an independently nullable observation time. Unavailable sources must be empty; complete-empty, partial-empty and unavailable selections remain distinct.

## Evidence and decision semantics

Associations require exact, case-sensitive prefix-reference equality. Observation identifiers never substitute for prefix references. No ASN-role inference, CIDR parsing, subprefix inclusion or address-space expansion occurs. Announcements remain independent context and cannot establish an event association.

A selected prefix with an exact match in either event family is `observed_match`, even when the other family is unavailable or another record has an unknown reference. A prefix without a match is `no_match_in_supplied_set` only when both supplied event collections are complete and every event prefix reference is known. Any unknown event reference could belong to an otherwise unmatched selected prefix and therefore blocks those negative conclusions, without erasing existing positives. Incomplete event sources likewise prevent a bounded negative. Unknown announcement references do not block event classifications.

The score is selected prefixes with observed event matches divided by selected prefixes with a determinate association state, multiplied by 100 and rounded to two decimals. Determinate means observed match or no match in the two complete supplied event sets. Confidence is determinate selected prefixes divided by selected prefixes. Each prefix counts once even if it has multiple events or matches both families. Announcement counts, event multiplicity, timestamps and unselected references cannot inflate either denominator.

No-match conclusions are confined to the supplied sets, without claiming no event exists elsewhere. Hijack and leak are source-family labels, not independently established attacks. The share is not risk, severity, routing legitimacy, affected address space or operational impact.

Findings retain every selected prefix, observation, source state and independent timestamp in canonical order. Per-prefix forward index lists contain every announcement and event witness. Each supplied observation has a reverse prefix index or null when its reference is unknown or unselected. All unused rows remain complete. Unknown references and timestamps, including unused context, and incomplete source states make quality partial. A timestamp after capture remains an independent observation without a freshness, simultaneity or causality verdict. Metadata degradation can coexist with full association confidence and a zero confidence penalty. Findings validation reconstructs joins, both witness directions, classifications/reasons, counts, ratios, quality and ordering.

The handwritten scored MCP case selects four prefixes. One has events from both families, one has a hijack-labeled event and two have no matching events in complete sets with known event references. Two positives among four determinate prefixes yield score 50 and confidence one. Unknown announcement references and two unknown event times remain independent degradation; duplicate announcement witnesses and known unselected events remain visible.

The handwritten unscored case retains all four selected prefixes and all four announcements, including two known witnesses for one selected prefix. Its partial hijack-labeled selection has one unknown prefix reference and one known unselected reference; the leak-labeled source is unavailable and empty. Every selected event association remains unknown, while both unused event rows and their independent timestamps remain. Nonempty unresolved selections have zero coverage and null share; empty selections have null coverage. Conversely, two complete empty event sets can support a scored zero for nonempty selected prefixes. Announcement presence alone never supplies that score denominator.

The adapter opts into `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}`, and complete typed findings in structured content plus the matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments`, without echoing input or manufacturing findings. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping rows or witnesses. Existing runtime admission, timeout and cooperative cancellation apply without an additional guarantee.

## Candidate validation and independent review

The published candidate is [`61bc078604029a831922ed3486ad7cfdf186b93e`](https://github.com/gustavomhss/hugr_mcp/commit/61bc078604029a831922ed3486ad7cfdf186b93e), based on `3b9fbc8b4fd4e7a2ec7f983cb5fac7a8479e0bb0`. Tree `53236faa9805bba48cf7978a70301155874e5cc4` matches locally reviewed candidate `7906982dcc360924192617458bee4a90ec450f54`. The verified CI checkout merge is `978017b40b9ea05f7899b2fdd5fbe46c192b7a03`, whose ordered parents are the base and published candidate and whose tree matches exactly.

[Candidate Foundation CI 48892252529](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**. The root independently verified the completed run, exact checkout merge, parents, tree and actual job logs.

- [Cloudflare job 150361726144](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726144): typecheck and **186/186 tests across 24 files PASS**. The provider bound markers match the local measurements below; original regressions remain intact.
- [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229): typecheck and **154/154 tests across 37 files PASS**. Official-client candidate tests exercise discovery, complete handwritten expected findings, JSON/Summary parity, full unscored retention, invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150361552039](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361552039): **77 scored + 77 unscored fixtures + 3 distinctions PASS**, both text modes, findings parity, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 77-tool production baseline, not registration proof for the three additions.
- [Inventory job 150361551714](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361551714): **77 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.
- [Aggregate gate 150363067560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150363067560): plan, core, workspace and standalone results all succeeded.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in Linux CI | Corepack pnpm 10.32.1, unchanged frozen lockfile, provider candidate linked above |
| Original regressions and deterministic analysis | PASS locally and in Linux CI | 186 tests across 24 files, including 30 new snapshot tests; original live bodies and tests retained |
| Scoped live provider integration | N/A | Offline caller-supplied normalized evidence only; no provider or sandbox calls |
| Canonical findings and complete object-size limits | PASS locally and in Linux CI | Strict findings reconstruction, canonical preparation and measured fixtures below |
| Official SDK candidate transport | PASS | [Runtime job 150361726229](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229), actual stdio with both text modes and complete literal findings |
| Independent review and data-handling limits | PASS | Provider and manual root cases reviewed by an independent Vercel implementer, separate from this provider's implementer; no blocking finding remained |
| Comparative latency/token/utility benchmark | NOT_RUN | Serialization receipts do not establish a comparable live baseline or model-quality improvement |

The root also reviewed all three analyzers and migration contracts and verified preservation through exact diff scopes and export-only manifest changes. Independent reviews covered the root candidate adapters and complete literal cases. The shared fixture file SHA-256 is `c9b71d0c08848b77506f93f4d6eb3ae624b98b4a710e6cee933235acde0bd2bd`. Original handlers, schemas, metadata, types, indexes, regression tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

The candidate's production registry and clean-install receipt cover **77** tools. [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) is the durable record for the separate catalog/registry promotion and final exact-head production-install gate covering **80** tools. Candidate proof does not substitute for that later registration gate.

## Serialization measurements

The source fixtures are [issuing-release-bgp-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/61bc078604029a831922ed3486ad7cfdf186b93e/packages/runtime/test/issuing-release-bgp-cases.mjs), with complete handwritten expected findings and no analyzer-generated oracle. Full MCP response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 14,066 |
| Summary MCP response | 7,093 |
| Identical scored structured content | 6,718 |
| Identical unscored structured content in both modes | 2,137 |

The actual [runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48892252529/job/150361726229) report `findingsParity: true` and `textModes: 2`. The client used the checked-in synthetic observations through actual stdio; no live provider access is implied.

| Provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 4,879 |
| Complete scored envelope with unused observations and bounded no-match classifications | 11,644 |
| Complete scored envelope with 24 dense forward witnesses on one prefix | 11,608 |
| Complete scored envelope with one positive and seven unknown prefixes | 11,569 |
| Complete unscored outer record with unknown reasons and unused context | 7,207 |
| Complete unscored outer record retaining dense announcement witnesses | 7,198 |

The fixtures use eight selected prefixes and eight records in each of three observation families, 48-character aliases, extreme accepted timestamps and fixed reporting time `2026-01-01T00:00:00Z`. Every record and forward/reverse witness is retained. `HUGR_BGP_PREFIX_EVENT_ASSOCIATION_BOUND` reports the maximum measured scored and unscored sizes with cardinalities and source-review basis; the unscored record includes protocol, tool, error and the full findings object.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency benchmark or agent-utility comparison. The 20,000-byte canonical cap is unchanged, and oversize publication fails without trimming. Source review establishes zero provider calls; the `source_review_only` label is not instrumented network tracing. No superiority claim follows from serialized size.

## Scope decision and limits

The original handler fetches route statistics, prefix-to-AS mappings, event lists and ASPA records. It converts failed event lookups into empty arrays with separate degradation labels, derives legitimacy from event counts and ASPA status, and marks announced organization prefixes as impacted without requiring a corresponding event for each prefix. Those collection behaviors and conclusions remain preserved and unqualified. The new analyzer requires exact supplied event witnesses and keeps announcement presence separate.

This scope is distinct from throughput arithmetic, interruption intervals, Worker target lookups and device posture evidence. It accepts no actual addresses, CIDRs, ASNs, role identities, topology, route payloads, provider confidence values, ASPA/RPKI records, account IDs or credentials as dedicated fields. It does not establish an attack, outage, traffic loss, reachability change, routing legitimacy, authorization, affected address space or root cause.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or new dependency and performs no provider request, credential lookup, file read, account discovery, persistence, command execution or remediation. MIT, free, standalone and self-hosted operation is preserved. Alias syntax and declared completeness cannot establish anonymization, authorization, stable alias meanings or provenance. Live paging, denied access, retries, rate limits, network timeouts and provider cancellation remain outside this qualification.

Consult [PR #38](https://github.com/gustavomhss/hugr_mcp/pull/38) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that candidate CI validated the later registration head or a public runtime release.
