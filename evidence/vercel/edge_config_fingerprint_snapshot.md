# Edge Config fingerprints — offline qualification

- Catalog ID: `vercel/edge_config_investigation`.
- Explicit MCP name: `vercel_edge_config_fingerprint_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/vercel/src/tools/tl_edge_config_investigation/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/vercel/src/tools/tl_edge_config_investigation/MIGRATION.md).

## Operator question and bounds

Which explicitly selected Edge Config metadata observations have the same or different supplied digest label as a designated reference, which independent item-count and update-time differences accompany them, and where is the comparison incomplete?

The strict input accepts a scope alias, comparison alias, capture time, fixed observation basis, complete/partial/unavailable selection state, one reference and at most 16 comparison observations. Each observation has a distinct alias, independent source state, nullable digest alias, nullable item count and nullable update timestamp. All aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Counts range from zero through 1,000,000,000 as a local contract bound; timestamps use the shared integer epoch range. No provider maximum is asserted.

The reference alias cannot appear among comparison observations. An unavailable selection must be empty, while the reference remains independently retained. An unavailable reference or row requires all metadata fields to be null. Partial sources can still contain known observations. Complete declarations refer only to the supplied set and metadata, not verified provider coverage or provenance.

## Evidence and decision semantics

The caller designates the reference and an explicitly comparable set under one comparison alias, using consistent digest-label meanings. The analyzer does not discover a cohort, infer project consumers or create associations from counts or timestamps. Exact known digest aliases compare as same or different; either unknown digest produces an unknown comparison with a precise reason. Repeated digest labels remain separate selected observations, and the reference never counts as an extra pair.

The score is differing known digest pairs divided by comparable known digest pairs, multiplied by 100 and rounded to two decimal places. Confidence is comparable digest pairs divided by selected non-reference observations. Counts and timestamp evidence never enter either denominator. These describe supplied label differences, not content correctness, propagation failure, freshness, project impact, risk or calibrated certainty.

Independent item-count deltas are observation minus reference count. Update offsets are observation update time minus reference update time. Every known update time also retains its signed offset from capture, including the reference. Positive capture offsets preserve reported timestamps after capture without a freshness or validity verdict. Missing count/time evidence does not erase a known digest comparison, and an unknown reference digest does not erase known arithmetic. Equal counts or timestamps cannot substitute for a digest, and matching supplied labels do not establish cryptographic or byte identity.

Every original observation remains in canonical alias order with its comparison, reason and independently nullable deltas. Metadata unknowns and incomplete source states keep overall coverage partial even when digest coverage is one; the confidence penalty is zero for that independent distinction. Known future timestamps are preserved arithmetic rather than an automatic degradation or freshness threshold. Findings validation reconstructs all source-state consistency, classifications, reasons, signed offsets, counts, coverage and ordering.

A known zero item count is distinct from null and does not prove a configuration is absent. This contract has no configuration-existence assertion. Omitted records, unavailable requests and missing digest material cannot establish absence or a zero count. Without a known digest pair, all typed findings remain available without a score. Empty comparison selections have null coverage; nonempty wholly unknown digest comparisons have zero coverage. Complete-empty, partial-empty and unavailable selections retain their distinct states and their independent reference.

The handwritten scored fixture contains one matching, one differing and one unknown digest comparison: score 50 and confidence 2/3. It retains count deltas +2/null/−10, update offsets null/−100/+200 and a positive capture offset of +100. Making the reference digest unknown yields unscored evidence with both known count differences, both update offsets and all original observations preserved.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly instead of dropping rows or metadata. Existing runtime admission, timeout and cooperative cancellation apply without a new guarantee.

## Candidate validation and independent review

The published candidate is [`1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19`](https://github.com/gustavomhss/hugr_mcp/commit/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19), based on `bd41d1b8129a4380936926de7bd9c21246de5b3d`. Its tree `9b8c5eb9e48ad8640d59c189604339d1bfb80ea7` matches the locally reviewed candidate `b65105fb4962b34e8b9ebf02bb67111bf099b8da`.

Linux CI tested merge `058904c8dfb708fbb71633eea1330bb2975bdd83`, whose ordered parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48886856090](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090): **PASS, 18/18 jobs, attempt 1**, on Ubuntu **26.04** with Node **22.23.5**.

- [Vercel job 150342969531](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969531): typecheck and **415/415 tests across 31 files PASS**. Original regressions remain intact.
- [Runtime job 150342969467](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342969467): typecheck and **150/150 tests across 36 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates SDK output-schema validation.
- [Clean production-install job 150342830138](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830138): **74 scored + 74 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 74-tool production baseline; it does not establish registration of the three additions.
- [Inventory job 150342830544](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150342830544): the candidate catalog remained at **74 qualified out of 108 imported IDs**.
- [Aggregate gate 150344489320](https://github.com/gustavomhss/hugr_mcp/actions/runs/48886856090/job/150344489320): all required plan, core, workspace and standalone results succeeded.

Local provider typecheck passed, and the full Vercel suite passed 415 tests across 31 files, including 21 new analytical cases. Independent agents cross-reviewed the provider analyzers, root adapters and complete literal fixtures. This provider's reviewer was distinct from its implementer; no blocking findings remained. Imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

[PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 74-tool production baseline does not substitute for the registration gate covering 77 tools.

## Serialization measurements

The official MCP client invokes checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [posture-replay-config-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1dc078aa56b420d74c8a4eec4bda5d4f0e6e6f19/packages/runtime/test/posture-replay-config-cases.mjs); no analyzer generates them. Full response bytes include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 11,766 |
| Summary MCP response | 6,059 |
| Identical scored structured content | 5,663 |
| Identical unscored structured content in both modes | 1,431 |

The actual official-client receipts report findings parity true and two text modes for every tool.

The fixture with one reference, 16 observations, 48-character aliases, extreme accepted numeric values and partial source declarations measured **3,207 input bytes** and **10,670 bytes for the complete scored envelope**. Replacing only the reference digest with unknown produced a **6,292-byte complete unscored outer record**. All selected observations, reference metadata and independent signed differences remain under the 20,000-byte canonical cap.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The original handler retrieves one configuration, reports a single digest in propagation mode, derives a rollback verdict from a one-hour update-age threshold and lists team projects as candidates rather than verified consumers. The offline comparison requires additional independently supplied observations. It does not reproduce those operational inferences, fetch tokens, infer connections to projects or repair the original collector. Original live collection and guidance remain preserved and unqualified.

This differs from existing release-flag and environment-presence snapshots: it compares opaque metadata fingerprints against an explicit reference and preserves signed count/time differences, without accepting flag values or configuration contents. This is read-only local analysis of caller-supplied normalized evidence, with no SDK, new dependency, provider request, credential lookup, file read, discovery, persistence, token rotation, rollback, deployment or mutation. MIT, free, standalone and self-hosted operation is preserved.

There are no dedicated fields for actual config/team/project IDs, URLs, raw digest material, configuration items, tokens or secrets. Alias syntax cannot establish anonymization, authorization, stable meanings, comparability or provenance. Live paging, denied access, retries, rate limits, network timeouts and provider cancellation remain outside this qualification.

Consult [PR #37](https://github.com/gustavomhss/hugr_mcp/pull/37) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
