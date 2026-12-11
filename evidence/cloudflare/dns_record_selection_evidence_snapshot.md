# DNS record-selection evidence — offline qualification

- Catalog ID: `cloudflare/dns_incident_triage`.
- Explicit MCP name: `cf_dns_record_selection_evidence_snapshot`.
- Scope: `offline_snapshot`; the preserved live implementation remains unqualified.
- Strict source/findings structures: [snapshot.schemas.ts](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/cloudflare/src/tools/tl_dns_incident_triage/snapshot.schemas.ts).
- Analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/cloudflare/src/tools/tl_dns_incident_triage/snapshot.ts); complete operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/cloudflare/src/tools/tl_dns_incident_triage/MIGRATION.md).
- Local provider candidate (local commit): `3925c53790a6deb997cc2fb4c715807ad057f733`.

## Operator question and bounds

For these selected owner-alias/record-type pairs, which have exact witnesses in the supplied records, which have no match within a complete supplied selection, and which remain unresolved? Separately, what zone, reported DNSSEC and secondary-configuration observations were supplied?

The strict input accepts scope/zone aliases, capture time, fixed basis `supplied_dns_record_selection_evidence`, up to eight unique selected owner/type queries and twelve distinct record observations. Query selection, record selection, zone, DNSSEC and secondary context have independent complete/partial/unavailable source states. Aliases use 1–48 ASCII letters, digits, underscores or hyphens; known times use shared integer epoch seconds from 1 through 4,102,444,800.

Selected record types are A, AAAA, CNAME, MX, TXT, NS, SRV and CAA. Observed types additionally admit known other and unknown. Other is an explicitly excluded type, not an unknown value or wildcard. Each record retains an explicit known/unknown owner reference, normalized type, nullable proxy flag and nullable modification time. Query aliases, unique owner/type tuples and record aliases are validated independently. Equal query/record labels cannot substitute for an owner/type association.

Zone observations retain normalized status and nullable paused flag. DNSSEC retains a reported normalized status, without cryptographic verification. Secondary context explicitly distinguishes configured, not-configured and unknown; configured retains a nullable peer count from zero through one billion and nullable check time. The peer bound is a local serialization limit, not a provider-capability claim. Unavailable contexts require their unknown variants, and unavailable query/record sources must be empty. Partial-empty and complete-empty remain distinct.

All fields are required and strict. The contract accepts no domains, record contents, addresses, firewall endpoints, keys, DS data, raw payloads or credentials as dedicated fields. Caller-normalized aliases do not verify provenance or anonymization. Completeness concerns only the supplied selection, without asserting authoritative inventory, account coverage or pagination completion.

## Evidence and decision semantics

The join compares both owner and type. A known incompatible component excludes a row even if the other component is unknown. Two known matching components create an exact witness. Otherwise the row remains compatible but unresolved. Thus an unknown owner on a known AAAA record does not block a TXT negative, and a known mail owner with unknown type does not block a different owner's negative.

Any exact witness establishes observed presence under partial source data or alongside unresolved rows. Without an exact match, a no-match result requires a complete supplied record selection and zero compatible unresolved records. Partial/unavailable empty sources cannot establish a negative. This is bounded selection evidence, not proof of missing records elsewhere, failed DNS queries or expected configuration correctness.

Queries and records sort independently by alias. Every query retains all exact and unresolved record indexes; every record retains both reverse query-index lists. Exact reverse matches are limited to one by selected-tuple uniqueness. Unknown records can remain compatible with all eight queries. All unused records survive, including unknown metadata. Matched and unresolved record categories are disjoint because an exact tuple requires both key components known.

The score is **no-match queries / determinate selected queries × 100**, rounded to two decimals. Determinate means observed-present or bounded no-match. Confidence is **determinate queries / all selected queries**. Record multiplicity, proxy flags, timestamps and context do not change the denominator. The metrics are not resolution-failure, risk, cryptographic-validity or incident-cause scores.

Overall quality becomes partial for incomplete sources, unresolved queries or unknown record/context metadata, including unused records. A supplied error, disabled, paused or zero-peer value is known metadata and does not create a diagnosis. Explicit not-configured has no missing peer/time fields. Numeric confidence one can coexist with independent quality degradation and zero confidence penalty. Findings validation reconstructs every pair relation, witness, classification, reason, count, order, quality field and ratio.

The handwritten scored MCP case selects four queries. Query `a` has two exact A witnesses; `b` and `c` each have a distinct compatible unknown key; `d` has no exact or unresolved compatible row in the complete supplied selection. One bounded no-match among two determinate queries yields **score 50**, with **confidence 1/2**. Five record observations remain: two matched, two unresolved and one unused. Known reported DNSSEC error and secondary configuration with zero peers remain independent context.

The handwritten unscored case selects only `b` and `c`, retaining those same five records. Both queries remain unknown even though the record selection is complete, because each has a compatible unresolved row. Two records are unresolved and three are unused. Unavailable zone context remains distinct from the retained DNSSEC error label and configured secondary observation with zero peers and unknown check time. Coverage is zero and the share is null, without loss of context.

The adapter opts into `hugr/unscored/1`: `isError: true`, the compatible first text block `{"error":"insufficient_evidence"}`, full typed structured findings and a matching second JSON text block. JSON and Summary retain identical unscored evidence. Invalid arguments are not echoed or converted to findings. The canonical 20,000-byte cap fails explicitly without trimming, and existing runtime admission, timeout and cooperative-cancellation behavior is unchanged.

## Candidate identity and validation

The published candidate is [`8569135d09e1340f8ed73e2bfd88f3c743ea49b5`](https://github.com/gustavomhss/hugr_mcp/commit/8569135d09e1340f8ed73e2bfd88f3c743ea49b5), based on `f3803b6c70341c8e9d87c77520fabd97218d401a`. Its tree `02c27d56335ff61b87af4076fb3ba87aa70a4126` matches reviewed local candidate `50cac95463fb7927e72ed2f0f3233cf86d61ebcb` (local commit). The observed CI checkout merge is `fd1e793e46cc931b2e6f21eb6f4f4b16d2a85b82`, with the base and published candidate as its ordered parents and the same tree.

[Candidate Foundation CI 48897764019](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019): **PASS, 18/18 jobs, attempt 1**. The root independently verified the completed run, checkout merge, ordered parents, identical tree and actual provider/runtime job receipts. The [aggregate gate 150381908329](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150381908329) reports plan, core, workspace and standalone results all successful.

- Local frozen installation and provider typecheck: **PASS**, using corepack pnpm 10.32.1 without dependency or lockfile changes.
- Local complete Cloudflare suite: **218/218 tests across 25 files PASS**, including 32 new cases and all preserved regressions.
- [Cloudflare CI job 150380695926](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695926): typecheck and **218/218 tests across 25 files PASS**. The bound marker matches all local scored and full unscored measurements below.
- Local official-client candidate tests: **4/4 PASS**, with runtime typecheck PASS. Discovery, full literal findings, both text modes, full unscored evidence, strict invalid-input rejection and production quarantine are exercised.
- [Runtime CI job 150380695173](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173): typecheck and **158/158 tests across 38 files PASS**. Official-client discovery invokes output-schema validation; the four candidate tests retain complete literal findings, both text modes, full unscored evidence, invalid-input rejection and production quarantine.
- [Clean production-install job 150380621877](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621877): **80 scored + 80 unscored fixtures + 3 distinctions PASS**, both text modes, full evidence parity, unrelated working directory, production dependencies only and 11 excluded live SDK clients. This covers the prior 80-tool production registry.
- [Inventory job 150380621480](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621480): **80 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.

Independent provider review by the PagerDuty implementer and review of the adapter and complete manual root fixtures passed without blockers. That review is bound to local provider commit `3925c53790a6deb997cc2fb4c715807ad057f733` and shared fixture SHA-256 `0d4c06c4245957ebe441049a869d3a3477e5f83aec15f8a525bbf3065224a82d`. The two-object Cloudflare fixture subset, serialized with sorted keys and compact separators, has SHA-256 `86d57f9f4424f8964055976a75742b71b1581187b65ac258775afd54e3a04923`.

The candidate changes 19 files across the three providers and five runtime candidate files. Original handlers, fetchers, synthesis, formatting, schemas, metadata, types, indexes, regression tests, dependency versions, lockfile, shared protocol, runtime foundation and workflow remain preserved. Candidate registration and installation evidence cover **80** tools. [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) records the separate promotion and final exact-head gate for **83** tools; candidate success does not substitute for that later gate.

The final **83-tool** registration and production-install gate remains pending at this candidate receipt; [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) will retain its separate exact-head CI and merge evidence. The candidate's 80-tool installation result is not a substitute for that later gate.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in candidate CI | Corepack pnpm 10.32.1; unchanged dependency versions and lockfile |
| Preserved regressions and deterministic analysis | PASS locally and in candidate CI | 218 tests across 25 files; 32 new cases; imported live bodies and tests retained |
| Scoped live provider integration | N/A | Caller-supplied offline observations only; no provider or authorized-sandbox calls |
| Strict findings and complete object-size limits | PASS locally and in candidate CI | Reconstructed derived invariants, full evidence retention and measured fixtures below |
| Official SDK discovery and invocation | PASS | Runtime job 150380695173, 158 tests across 38 files, actual stdio and both text modes |
| Independent review of semantics and data handling | PASS | Separate provider reviewer plus candidate adapter and full literal fixture review |
| Comparative baseline, token, latency and model-utility benchmark | NOT_RUN | Serialization measurements establish none of those comparisons |

## Serialization measurements

The source fixtures are [card-incident-dns-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/runtime/test/card-incident-dns-cases.mjs), with complete handwritten findings and no analyzer-generated expected results. Full MCP response size includes duplicate text/structured content; structured bytes describe one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 14,448 |
| Summary MCP response | 7,303 |
| Identical scored structured content | 6,903 |
| Identical unscored structured content in both modes | 2,076 |

The [verified runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173) report `findingsParity: true` and `textModes: 2`. The official client used the checked-in synthetic inputs through actual stdio. These receipts imply no live provider access.

| Local provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 4,224 |
| Complete scored envelope with unused records and bounded no-match results | 11,133 |
| Complete scored envelope with twelve exact witnesses on one query | 11,110 |
| Complete scored envelope with one exact and 88 unresolved pairs | 10,729 |
| Full unscored outer record with long retained references | 6,350 |
| Full unscored outer record retaining 96 unresolved pairs in both directions | 6,008 |

The maximum-cardinality fixtures preserve all eight queries, twelve records, 48-character aliases, maximum accepted times/counts and independent context. The dense unresolved case retains all 96 pairs in both witness directions; the mixed scored case retains 88 unresolved pairs and one exact pair. Reporting time is fixed at `2026-01-01T00:00:00Z`. The full unscored record includes protocol, tool, error and all findings. `HUGR_DNS_RECORD_SELECTION_EVIDENCE_BOUND` records these specified measurements.

These are adversarial measurements, not an exhaustive mathematical maximum, token count, latency benchmark or model-utility claim. All evidence stays under the unchanged 20,000-byte cap without trimming. Provider-call absence is source-review-only, not an instrumented network trace. A comparable live baseline and token/latency/utility benchmark are **NOT_RUN**.

## Scope decision and limits

The preserved handler can convert a failed record lookup into an empty array and a missing-record diagnosis, converts null/failed secondary lookup into not-configured, and includes zone/DNSSEC labels plus account-level firewall presence in a cause ladder. The firewall data supplies no relationship to the queried zone. Those legacy behaviors remain unqualified and unchanged.

The new analyzer establishes only normalized record-selection and independent configuration evidence. It performs no DNS lookup or probe, wildcard expansion, suffix matching, provider call, DNSSEC verification, credential access, file read, discovery, persistence, execution or remediation. It establishes no outage, deletion, propagation failure, firewall interference, synchronization cause, affected resource or operational fix. No dependency is added; MIT, free, standalone and self-hosted operation is retained.

Live authorization, pagination, retries, rate limits, network timeouts and provider cancellation remain outside qualification. Consult [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) for the separate final registration head, final gate and merge receipt, alongside `recsesh2 / ronauo22 / hugr_mcp2`. This record does not claim a public release or qualification of the live handler.
