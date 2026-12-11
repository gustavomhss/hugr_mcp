# Incident/service context — offline qualification

- Catalog ID: `pagerduty/incident_context`.
- Explicit MCP name: `pd_incident_service_context_snapshot`.
- Scope: `offline_snapshot`; the preserved live implementation remains unqualified.
- Strict source/findings contract: [snapshot.schemas.ts](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/pagerduty/src/tools/tl_incident_context/snapshot.schemas.ts).
- Analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/pagerduty/src/tools/tl_incident_context/snapshot.ts); full operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/pagerduty/src/tools/tl_incident_context/MIGRATION.md).
- Local provider candidate (local commit): `8f2881238bfacf47889cbb4cc9091d54699c6116`.

## Operator question and bounds

Which supplied incidents can be joined to the explicitly referenced service observation, and which observed policy references or team sets agree, differ or remain unknown within those identity-verified pairs?

The strict input accepts scope and capture context, fixed basis `supplied_incident_service_context`, independent incident/service source states, up to six distinct incident observations and six distinct requested service lookups. Every incident and service may retain up to four unique team aliases. Aliases use 1–48 ASCII letters, digits, underscores or hyphens; capture time uses shared integer epoch seconds from 1 through 4,102,444,800. Source and team states are complete, partial or unavailable. Unavailable selections must be empty, while complete-empty and partial-empty remain distinct.

Each incident retains its alias, service reference, policy reference, team set, normalized status and urgency. References are explicitly known with an alias, none or unknown. Each service lookup retains requested alias, found/confirmed-absent/unknown outcome, returned alias, policy reference, team set and normalized status. A found lookup requires a returned alias. Non-found outcomes require null returned identity, unknown policy/status and unavailable-empty teams, preventing unsupported metadata from entering comparisons.

All fields are required and strict. Duplicate identities within each family, duplicate team aliases, contradictory source states, cross-variant fields, unsupported properties and excess bounds are rejected. Namespace equality alone does not create an association. No event/log payloads, custom-field values, descriptions, acknowledgement records, templates, user identities, contact data, raw provider IDs, URLs or credentials are accepted as dedicated fields. Alias syntax cannot establish anonymization or provenance.

## Evidence and decision semantics

A known incident service reference selects only the exact requested service alias. The lookup index is retained even for an unknown, confirmed-absent or mismatched result, but policy/team metadata becomes comparable only after the returned service identity matches. A returned identity is never an alternative lookup key. An omitted lookup remains unknown even in a declared complete collection; confirmed absence is a distinct supplied outcome without a deletion or access-denial inference.

Each incident keeps independent policy and team comparisons with explicit reasons. Policy comparison requires two known-or-none references: equal known aliases or two none references are same; different known aliases or known/none are different; an unknown reference leaves that dimension unknown. Team comparison requires both sets to be complete, including explicit empty sets. Partial or unavailable sets remain unknown even if their listed members coincide. A difference in one dimension does not erase uncertainty in the other.

Exact identity pairs retain all common-team index pairs and unmatched indexes in each direction. With partial team evidence, unmatched means no equal alias in the other supplied list; it does not establish absence outside that list. Unresolved service identities have no team-comparison witnesses, while their original incident and lookup metadata remain intact. Service records retain reverse incident-reference indexes, including unsuccessful identity resolution, and every unused service observation survives.

The score is **different policy/team dimensions / comparable dimensions × 100**, rounded to two decimals. There are exactly two selected dimensions per incident. Only explicit no-service references make their two dimensions not applicable. Unknown references, omitted lookups, confirmed-absent lookups and identity mismatches remain eligible but non-comparable. Confidence is **comparable dimensions / eligible dimensions**, where eligible equals twice the incident count minus not-applicable dimensions. Sharing a service does not deduplicate incident comparisons, and team-set size does not weight them.

No comparable dimension returns complete typed findings without a score. An empty eligible denominator has null coverage; a nonempty unresolved denominator has zero. Overall quality considers all source and metadata observations, including unused records. Unknown required placeholders on confirmed absence are not extra metadata defects. Independent uncertainty can coexist with full numeric coverage and a zero confidence penalty. The strict findings schema reconstructs every identity resolution, comparison, reason, witness, order, count, fraction and percentage.

The handwritten scored MCP case retains six incidents and five service lookups. Three incident-service identities match, one returned identity differs, one incident explicitly has no service reference and one requested lookup is omitted. Five of ten eligible dimensions are comparable: three same and two different, producing **score 40** and **confidence 1/2**. A partial team set retains common and unmatched witnesses while its set comparison stays unknown. Two service observations remain unused.

The handwritten unscored case preserves those same six incidents, five service lookups, three verified joins and two unused services. Unknown policy references and partial team sets on the three matched incidents leave all ten eligible dimensions unknown. Known status/urgency, explicit absence, identity mismatch, omitted lookup and observed team witnesses remain visible. These observations do not invent ownership, incident urgency, cause or impact.

The runtime adapter opts into `hugr/unscored/1`, preserving `isError: true`, the compatible first text block `{"error":"insufficient_evidence"}`, complete structured findings and the same outer record in a second JSON text block. JSON and Summary preserve identical evidence. Invalid input remains `invalid_arguments` without echoing data or adding findings. Oversized canonical output fails at the unchanged 20,000-byte cap without trimming. Runtime admission, timeout and cooperative-cancellation guarantees are unchanged.

## Candidate identity and validation

The published candidate is [`8569135d09e1340f8ed73e2bfd88f3c743ea49b5`](https://github.com/gustavomhss/hugr_mcp/commit/8569135d09e1340f8ed73e2bfd88f3c743ea49b5), based on `f3803b6c70341c8e9d87c77520fabd97218d401a`. Its tree `02c27d56335ff61b87af4076fb3ba87aa70a4126` matches reviewed local candidate `50cac95463fb7927e72ed2f0f3233cf86d61ebcb` (local commit). The observed CI checkout merge is `fd1e793e46cc931b2e6f21eb6f4f4b16d2a85b82`, with the base and published candidate as its ordered parents and the same tree.

[Candidate Foundation CI 48897764019](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019): **PASS, 18/18 jobs, attempt 1**. The root independently verified the completed run, checkout merge, ordered parents, identical tree and actual provider/runtime job receipts. The [aggregate gate 150381908329](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150381908329) reports plan, core, workspace and standalone results all successful.

- Local frozen installation and provider typecheck: **PASS**, using corepack pnpm 10.32.1; 239 packages reused, zero downloads, no dependency or lockfile changes.
- Local complete PagerDuty suite: **237/237 tests across 26 files PASS**, including 35 new cases and all preserved regressions. The full suite ran once after stabilization.
- [PagerDuty CI job 150380695233](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695233): typecheck and **237/237 tests across 26 files PASS**. The bound marker matches all local sparse, dense, mixed and full unscored measurements below.
- Local official-client candidate tests: **4/4 PASS**, with runtime typecheck PASS. Discovery, complete literal findings, both text modes, full unscored evidence, invalid-input rejection and production quarantine are exercised.
- [Runtime CI job 150380695173](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173): typecheck and **158/158 tests across 38 files PASS**. Official-client discovery invokes output-schema validation; the four candidate tests retain complete literal findings, both text modes, full unscored evidence, invalid-input rejection and production quarantine.
- [Clean production-install job 150380621877](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621877): **80 scored + 80 unscored fixtures + 3 distinctions PASS**, both modes, full evidence parity, unrelated working directory, production dependencies only and 11 excluded live SDK clients. This covers the previous 80-tool registry.
- [Inventory job 150380621480](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621480): **80 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.

Independent provider review by the Stripe implementer and review of the candidate adapter and complete literal fixtures passed without blockers. The shared fixture SHA-256 is `0d4c06c4245957ebe441049a869d3a3477e5f83aec15f8a525bbf3065224a82d`. The candidate changes 19 files across the three providers and five runtime candidate files; original live bodies, schemas, metadata, types, indexes, regression tests, dependencies, lockfile, shared protocol, runtime foundation and workflow are preserved.

The candidate registry and install receipt cover **80** tools. [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) records the separate catalog/registry promotion and final exact-head install gate covering **83** tools. Candidate proof does not substitute for that later gate, whose receipt is not claimed here.

The final **83-tool** registration and production-install gate remains pending at this candidate receipt; [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) will retain its separate exact-head CI and merge evidence. The candidate's 80-tool installation result is not a substitute for that later gate.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in candidate CI | Corepack pnpm 10.32.1; unchanged dependency versions and lockfile |
| Preserved regressions and deterministic analysis | PASS locally and in candidate CI | 237 tests across 26 files; 35 new cases; imported live bodies and tests retained |
| Scoped live provider integration | N/A | Caller-supplied offline observations only; no provider or authorized-sandbox calls |
| Strict findings and complete object-size limits | PASS locally and in candidate CI | Reconstructed derived invariants, full evidence retention and measured fixtures below |
| Official SDK discovery and invocation | PASS | Runtime job 150380695173, 158 tests across 38 files, actual stdio and both text modes |
| Independent review of semantics and data handling | PASS | Separate provider reviewer plus candidate adapter and full literal fixture review |
| Comparative baseline, token, latency and model-utility benchmark | NOT_RUN | Serialization measurements establish none of those comparisons |

## Serialization measurements

The source fixtures are [card-incident-dns-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/runtime/test/card-incident-dns-cases.mjs), with full handwritten expected findings and no analyzer-generated oracle. Full MCP response bytes include text/structured duplication; structured bytes describe one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 21,700 |
| Summary MCP response | 10,740 |
| Identical scored structured content | 10,348 |
| Identical unscored structured content in both modes | 5,227 |

The [verified runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173) report `findingsParity: true` and `textModes: 2`. The official client used the checked-in synthetic inputs through actual stdio. These receipts imply no live provider access.

The 21,700-byte full JSON MCP response contains both text and structured copies. Its canonical scored record is 10,348 bytes, so the unchanged 20,000-byte canonical cap remains intact. The cap applies to one canonical record, not the complete duplicated transport response.

| Local provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality supplied input | 6,639 |
| Complete scored envelope with sparse team witnesses | 14,664 |
| Complete scored envelope with dense team and shared-service witnesses | 15,582 |
| Complete scored envelope with matched and mismatched lookups | 14,703 |
| Full unscored outer record with mismatched service identities | 9,491 |
| Full unscored outer record with dense witnesses and unknown dimensions | 10,416 |

The fixtures preserve all six incidents, six service observations and four team aliases per set, using 48-character aliases, the maximum capture epoch and reporting time `2026-01-01T00:00:00Z`. Scored measurements pass `prepareQualifiedEnvelope`. Both unscored measurements include protocol, tool, error and all findings. `HUGR_INCIDENT_SERVICE_CONTEXT_BOUND` records these specified measurements and the source-review basis.

The unchanged 20,000-byte cap is enforced without trimming. These measured examples do not establish an exhaustive maximum, token count, latency or model-utility improvement. Provider-call absence is established by source review, not instrumented network tracing. A comparable live baseline and token/latency/utility benchmark are **NOT_RUN**.

## Scope decision and limits

The original handler enriches an incident without validating the returned service identity, uses the first supplied acknowledgement as the first acknowledgement, maps triggered status to an ownership assertion and high urgency to P1 guidance. Optional failures and mode-dependent omission further change the assembled prose. Those behaviors, imported sources and tests remain unqualified and unchanged.

The new scope compares explicit references and observed sets. It does not infer configuration drift, current routing correctness, actual responders, acknowledgements, severity, incident chronology, service health, cause, affected resources or an escalation requirement. Capture time supplies context without freshness or temporal-equivalence claims. Differences between observations need not be errors.

No provider request, SDK, credential lookup, file read, discovery, persistence, event collection, publishing, execution or remediation occurs. No dependency is added. MIT, free, standalone and self-hosted operation remains intact. Live authorization, paging, retries, rate limits, timeouts and provider cancellation are outside this offline qualification.

Consult [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) for the separate final registration head, final gate and merge receipt, alongside `recsesh2 / ronauo22 / hugr_mcp2`. This record does not claim a public release or live-handler qualification.
