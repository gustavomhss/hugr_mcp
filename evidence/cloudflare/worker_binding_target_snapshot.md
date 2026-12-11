# Worker binding target evidence — offline qualification

- Catalog ID: `cloudflare/worker_dependency_diagnosis`.
- Explicit MCP name: `cf_worker_binding_target_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/cloudflare/src/tools/tl_worker_dependency_diagnosis/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/cloudflare/src/tools/tl_worker_dependency_diagnosis/MIGRATION.md).

## Operator question and bounds

Which supplied Worker D1/KV binding references have matching target identity observations, which have explicit reference or lookup discrepancies, and which remain inconclusive?

The strict input accepts one scope alias, Worker alias, capture time, fixed observation basis and independent complete/partial/unavailable states for at most 12 bindings and 12 lookups. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Binding references distinguish known, explicitly missing and unknown. Lookups retain requested target kind and alias, reported found/not-found/unavailable outcome and independently nullable returned kind and alias. Unavailable collections must be empty; a non-found lookup cannot carry returned identity. Duplicate typed-target lookup pairs are rejected.

## Evidence and decision semantics

Each supported binding joins only the lookup whose requested kind and target alias both match. Equal aliases across D1 and KV remain different targets. Several bindings may share one lookup; every lookup retains reverse indexes into the sorted binding array, including an empty index list for an unused lookup. Binding and lookup observations, exact reasons and all witnesses remain in canonical alias order.

An explicitly missing reference, a reported not-found target and a known returned-identity mismatch are discrepancies. An exact known identity match is determinate without a discrepancy. A known disagreement remains a mismatch when the other identity field is unknown; incomplete identity without a known disagreement remains inconclusive. Unknown references, unavailable lookups and omitted lookups remain inconclusive. A complete declared lookup selection does not establish that every binding has a lookup or convert an omission into not-found. Known unsupported binding kinds are not applicable; unknown kinds remain inconclusive.

The score is discrepancy bindings divided by determinate bindings, multiplied by 100 and rounded to two decimal places. Confidence is determinate bindings divided by (selected bindings minus known unsupported bindings). Unknown kinds stay in this coverage denominator. Each binding counts once even when it shares a target, and lookup count never expands either denominator. These are observation shares, not failure rates, calibrated probabilities, health or resource-impact measures. Incomplete source selections or inconclusive bindings keep degradation visible even when the determinate fraction is one. The findings schema reconstructs classifications, associations, reverse witnesses, counts, ratios and order from the retained observations.

Without a determinate binding, all observations and unused lookups remain available without a score. An empty eligible denominator has null coverage; a nonempty wholly inconclusive eligible selection has zero coverage. Complete-empty, partial-empty and unavailable-empty retain their distinct source states. The hand-calculated scored transport fixture contains a matched D1 target, a different D1 target reported not found and a KV binding with no lookup: score 50 and confidence 2/3. Its unrelated lookup remains unused. The unscored fixture retains all three bindings and the unused lookup, with zero coverage and no invented absence.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping records or witnesses. Existing runtime admission, timeout and cooperative cancellation apply; no new cancellation guarantee is introduced.

## Candidate validation and independent review

The published candidate is [`1f982a6e889a4642656e7ee6a251fa9fdb928596`](https://github.com/gustavomhss/hugr_mcp/commit/1f982a6e889a4642656e7ee6a251fa9fdb928596), based on `8066d46bc1ec05ebe3bf3b8976ec96d4fb4ba6ae`. Its tree `0ddf4669f86f31072a1e0752d7e28751ddb64837` matches the locally reviewed candidate `3d567f3fcfe6f6c19b6514c25501ddd23a3259c6`. Linux CI tested merge `c04c1861773b6c365022151392889dd979a745c0`, whose parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48879410254](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254): **PASS, 18/18 jobs, attempt 1**, on Linux with Node **v22.23.5**.

- [Cloudflare job 150316762945](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762945): typecheck and **131/131 tests across 22 files PASS**, including 21 new analytical cases. Original regressions remain intact.
- [Runtime job 150316762958](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762958): typecheck and **146/146 tests across 35 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150316683980](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316683980): **71 scored + 71 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 71-tool production baseline; it does not establish registration of the three additions.
- [Aggregate gate 150318203232](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150318203232): all required results succeeded.

Separate implementation and review agents cross-reviewed the provider analyzers, candidate adapters and literal expected findings. This provider's reviewer was distinct from its implementer; no blocking findings remained. The Cloudflare review specifically checked per-kind/per-target joins, unknown versus not-found, unused and reverse witnesses, selection completeness versus lookup coverage and complete evidence bounds. Imported handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate.

[PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 71-tool installation proof does not substitute for the registration gate covering 74 tools.

## Serialization measurements

The official MCP client invokes the checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [worker-jwt-payment-action-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/runtime/test/worker-jwt-payment-action-cases.mjs); no analyzer generates them. Full responses include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 11,280 |
| Summary MCP response | 5,769 |
| Identical scored structured content | 5,382 |
| Identical unscored structured content in both modes | 1,341 |

The fixture with 12 bindings, 12 lookups, 48-character aliases, partial sources and explicit identity mismatches measured **5,564 input bytes** and **12,445 bytes for the complete scored envelope**. Its wholly inconclusive counterpart measured **7,926 bytes for the complete unscored outer record**. All bindings, lookup observations and reverse witnesses are retained under the 20,000-byte canonical cap.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The original live handler queries only the first D1 and first KV target, reuses each result for every binding of its kind and can turn absent results into unreachable labels and heuristic root-cause/rollback guidance. This qualified contract performs exact supplied-reference joins and makes no claim about actual reachability, runtime health, deployment effects, root cause or rollback. The original collector and its operational claims remain unqualified; the snapshot does not repair or execute that collector.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or dependency and performs no provider request, credential lookup, file read, discovery, persistence or mutation. MIT, free, standalone and self-hosted operation is preserved. There are no dedicated fields for raw settings, logs, URLs, resource IDs, secrets or credentials. Alias syntax and declared completeness cannot establish anonymization, authorization, provenance, verified identity or account-wide coverage. Live paging, denied access, retries, rate limits, transport timeouts and freshness remain outside this qualification.

Consult [PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
