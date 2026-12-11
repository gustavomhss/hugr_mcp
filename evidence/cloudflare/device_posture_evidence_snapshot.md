# Device posture evidence — offline qualification

- Catalog ID: `cloudflare/device_posture_triage`.
- Explicit MCP name: `cf_device_posture_evidence_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/cloudflare/src/tools/tl_device_posture_triage/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/cloudflare/src/tools/tl_device_posture_triage/MIGRATION.md).

## Operator question and bounds

For selected device aliases and one focal rule, which supplied posture results are true, false or unknown, which fleet and integration observations join, and which evidence remains unused or unavailable?

The strict input accepts one scope alias, focal-rule alias, capture time and fixed observation basis. Independent source states accompany at most 12 selected devices, 16 posture observations, 12 fleet observations and 6 integration observations, plus an explicit rule integration reference. All aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Each selected-device alias, posture device/rule pair, fleet device alias and integration alias is unique within its source. Unavailable collections must be empty, and an unavailable rule cannot assert a known or absent integration reference.

Posture results are required true, false or null. Fleet observations retain connected/disconnected/other/unknown categories and independently nullable timestamps. The rule reference is known with an alias, explicitly none, or unknown. Integration configuration presence is true, false or null; false represents observed absence or emptiness, while null remains unknown. No configuration contents or credentials are accepted as dedicated fields.

## Evidence and decision semantics

Posture joins require both the selected device alias and focal rule alias. A result for another rule or an unselected device remains unused and never enters the selected-device denominator. Fleet joins use device alias independently. Sorted output arrays retain forward indexes and reverse device witnesses, including null indexes for unused observations. A matched null posture result remains a used observation even though it is not comparable.

An omitted focal result stays unknown even under a complete declared selection. Missing fleet evidence remains unknown rather than disconnected. Explicit source unavailability and observed unknown values retain separate reasons. The posture-by-fleet table crosses the three posture categories with the four fleet categories and can be traced to the retained selected-device rows; it establishes no shared event time or cause.

An explicitly absent rule reference differs from an unknown reference, a matching supplied integration, omission from a partial selection and source unavailability. A known reference omitted from a complete integration selection becomes `not_in_complete_selection`: absence from that declared selection only. It does not establish resource nonexistence, no rule reference or a broken integration. Every integration observation retains its referenced flag, including unused records. Configuration presence does not change the relationship classification or posture denominator.

The score is reported false results divided by reported true plus reported false focal-rule results among selected devices, multiplied by 100 and rounded to two decimal places. Confidence is known true/false focal results divided by selected devices. Each selected device counts once. Fleet evidence, integration flags, timestamps, other rules and unselected devices cannot inflate either denominator. These are supplied-result shares, not actual compliance, risk, authentication or integration-health measurements.

Incomplete sources, unresolved selected relationships or unknown fields in retained observations keep the report partial. Independent metadata gaps can coexist with posture coverage one and a zero numerical confidence penalty. Known false configuration presence and an explicitly absent rule reference are not themselves unknown data. The findings schema reconstructs joins, reverse witnesses, categories, counts, the complete cross-tab, coverage and canonical ordering.

Without a known focal posture result, complete typed findings remain available without a score, including fleet categories, rule/integration evidence, unrelated posture results and all unused records. Empty selected-device denominators have null coverage; nonempty wholly unknown focal selections have zero coverage. Complete-empty, partial-empty and unavailable selections retain distinct states. Known all-pass evidence can produce a scored zero; omitted results cannot.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly instead of dropping records or witnesses. Existing runtime admission, timeout and cooperative cancellation apply without a new guarantee.

## Candidate validation and independent review

The published candidate is [`1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19`](https://github.com/gustavomhss/hugr_mcp/commit/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19), based on `bd41d1b8129a4380936926de7bd9c21246de5b3d`. Its tree `9b8c5eb9e48ad8640d59c189604339d1bfb80ea7` matches the locally reviewed candidate `b65105fb4962b34e8b9ebf02bb67111bf099b8da`.

Linux CI tested merge `058904c8dfb708fbb71633eea1330bb2975bdd83`, whose ordered parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48886856090](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**.

- [Cloudflare job 150342969398](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969398): typecheck and **156/156 tests across 23 files PASS**. Original regressions remain intact.
- [Runtime job 150342969467](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969467): typecheck and **150/150 tests across 36 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates SDK output-schema validation.
- [Clean production-install job 150342830138](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830138): **74 scored + 74 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 74-tool production baseline; it does not establish registration of the three additions.
- [Inventory job 150342830544](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830544): the candidate catalog remained at **74 qualified out of 108 imported IDs**.
- [Aggregate gate 150344489320](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150344489320): all required plan, core, workspace and standalone results succeeded.

Local provider typecheck passed, and the full Cloudflare suite passed 156 tests across 23 files, including 25 new analytical cases. Independent agents cross-reviewed the provider analyzers, root adapters and complete literal fixtures. This provider's reviewer was distinct from its implementer; no blocking findings remained. Imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

[PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 74-tool production baseline does not substitute for the registration gate covering 77 tools.

## Serialization measurements

The official MCP client invokes checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [posture-replay-config-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/runtime/test/posture-replay-config-cases.mjs); no analyzer generates them. Full response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 13,728 |
| Summary MCP response | 6,928 |
| Identical scored structured content | 6,546 |
| Identical unscored structured content in both modes | 2,437 |

The actual official-client receipts report findings parity true and two text modes for every tool.

The maximum-cardinality fixture uses 12 selected devices, 16 posture observations, 12 fleet observations, 6 integrations and 48-character aliases. The sparse focal-match fixture measured **5,348 input bytes** and **13,123 bytes for the complete scored envelope**; a dense-join variant measured **12,851 scored bytes**. The wholly unresolved focal variant retained known unrelated results and all contextual evidence in a **9,030-byte complete unscored outer record**. No observations or reverse witnesses were trimmed.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The original handler filters to reported failures, collapses different missing-integration states and derives root-cause guidance from configuration presence or an 80-percent connection pattern. This qualified contract preserves all selected outcomes and their contextual witnesses. It establishes no actual device compliance, authentication outcome, integration failure, incident cause or remediation decision. The original collector and its operational claims remain preserved and unqualified.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or dependency and performs no provider request, credential lookup, file read, discovery, persistence or mutation. MIT, free, standalone and self-hosted operation is preserved. There are no dedicated fields for device/user/account IDs, names, addresses, rule contents, integration configuration values or credentials. Alias syntax and declared completeness cannot establish anonymization, authorization, provenance or account-wide coverage. Timestamps do not establish freshness or contemporaneity. Live paging, denied access, retries, rate limits, transport timeouts and provider cancellation remain outside this qualification.

Consult [PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
