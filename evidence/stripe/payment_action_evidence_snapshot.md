# Payment action evidence — offline qualification

- Catalog ID: `stripe/payment_3ds_diagnosis`.
- Explicit MCP name: `stripe_payment_action_evidence_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/stripe/src/tools/tl_payment_3ds_diagnosis/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/stripe/src/tools/tl_payment_3ds_diagnosis/MIGRATION.md).

## Operator question and bounds

Among supplied intent observations labeled `requires_action`, which primary action fields are observed present or absent, which cannot be compared, and what separate return-URL and card-capability observations remain available?

The strict input accepts one scope alias, capture time, complete/partial/unavailable selection state, fixed observation basis and at most 16 unique rows. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens. Each row supplies status `requires_action`, known `other` or `unknown`; an explicit action shape; and an independent payment-method shape. Unavailable selections must be empty.

Redirect observations contain only redirect-URL and return-URL presence states. SDK observations contain only payload presence. Other, none and unknown action kinds are distinct. Card observations carry a required true/false/null capability flag; non-card, no-method and unknown-method states remain distinct. Strict nested unions reject cross-variant or unsupported fields. There are no dedicated fields for URLs, SDK payloads, raw intent/customer/payment-method data, card numbers, client secrets or credentials. Alias syntax cannot verify anonymization, and callers must remove sensitive or identifying material before invocation.

## Evidence and decision semantics

Known other statuses are not applicable. Unknown status leaves eligibility unresolved even when another field is known. For `requires_action`, the supplied redirect-URL or SDK-payload presence determines primary action evidence; an explicitly absent next action is an absence observation. Unknown or unmodeled action kinds remain unknown. Every row retains its original shape, field observations, classification and exact reason in canonical alias order.

The score is absent primary action observations divided by (present plus absent primary action observations), multiplied by 100 and rounded to two decimal places. Only comparable supplied `requires_action` rows enter this denominator. Confidence is comparable rows divided by (selected rows minus known other-status rows). Unknown status stays in the coverage denominator; unrelated known statuses cannot inflate action coverage. These are descriptive field-presence shares, not authentication-failure rates, payment outcomes, fraud, calibrated probabilities or integration-correctness measures.

Return-URL presence and card capability remain independent of both primary-action classification and score. Absent return-URL evidence does not establish a required field or an invalid redirect. False capability remains a known observation and does not establish authentication or payment failure. Unknown metadata still degrades the report even when primary-action coverage is one. No redirect or SDK execution guidance is emitted. The findings schema reconstructs all classifications, reasons, counts, canonical ordering, coverage and percentages from the retained source observations.

Without a comparable primary-action observation, full typed findings remain available without a score. An empty eligible denominator, including a selection containing only known other statuses, has null coverage; a nonempty wholly unknown eligible selection has zero coverage. Complete-empty, partial-empty and unavailable-empty selections retain their distinct states. The hand-calculated scored transport fixture has one present redirect observation, one absent SDK observation and one unknown action observation: score 50 and confidence 2/3. Its unscored fixture preserves unknown redirect-URL presence alongside a present return URL and known false card capability, with zero coverage and no invented score.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping rows or nested observations. Existing runtime admission, timeout and cooperative cancellation apply; no new cancellation guarantee is introduced.

## Candidate validation and independent review

The published candidate is [`1f982a6e889a4642656e7ee6a251fa9fdb928596`](https://github.com/gustavomhss/hugr_mcp/commit/1f982a6e889a4642656e7ee6a251fa9fdb928596), based on `8066d46bc1ec05ebe3bf3b8976ec96d4fb4ba6ae`. Its tree `0ddf4669f86f31072a1e0752d7e28751ddb64837` matches the locally reviewed candidate `3d567f3fcfe6f6c19b6514c25501ddd23a3259c6`. Linux CI tested merge `c04c1861773b6c365022151392889dd979a745c0`, whose parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48879410254](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254): **PASS, 18/18 jobs, attempt 1**, on Linux with Node **v22.23.5**.

- [Stripe job 150316762969](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762969): typecheck and **474/474 tests across 27 files PASS**, including 21 new analytical cases. Cases cover missing versus unknown material, unknown eligibility, denominator exclusions, independent metadata, strict nested fields, fabricated output, deterministic ordering and complete evidence bounds. Original regressions remain intact.
- [Runtime job 150316762958](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762958): typecheck and **146/146 tests across 35 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150316683980](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316683980): **71 scored + 71 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 71-tool production baseline; it does not establish registration of the three additions.
- [Aggregate gate 150318203232](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150318203232): all required results succeeded.

Separate implementation and review agents cross-reviewed the provider analyzers, candidate adapters and literal expected findings. This provider's reviewer was distinct from its implementer; no blocking findings remained. Imported handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate. No live Stripe collector or customer-cohort inference was added.

[PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 71-tool installation proof does not substitute for the registration gate covering 74 tools.

## Serialization measurements

The official MCP client invokes the checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [worker-jwt-payment-action-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/runtime/test/worker-jwt-payment-action-cases.mjs); no analyzer generates them. Full responses include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 10,428 |
| Summary MCP response | 5,390 |
| Identical scored structured content | 4,994 |
| Identical unscored structured content in both modes | 960 |

The fixture with 16 rows, 48-character aliases, the largest modeled action shape and the maximum accepted capture epoch measured **3,852 input bytes** and **9,033 bytes for the complete scored envelope**. Its unscored counterpart measured **5,412 bytes for the complete unscored outer record**. All rows and independent nested observations remain under the 20,000-byte canonical cap.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The legacy handler fetches one focal intent, an optional limited customer-associated list and the focal payment method. That list lacks the per-intent action and method details required by these normalized rows, so additional rows must be separately supplied. The snapshot does not establish a shared customer, reconstruct a cohort, authenticate a card, prove action execution or infer payment success, customer fraud or risk. Original live collection and execution guidance remain preserved and unqualified.

The existing payment-attempt-outcome snapshot uses aggregate succeeded/failed/pending/unknown counts. This tool answers a separate field-presence question and accepts no payment outcome or financial amount. Supplied action presence establishes no validity, authenticity, provider-requiredness or safe handling of an underlying action object.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or dependency and performs no provider request, credential lookup, file read, discovery, persistence or mutation. MIT, free, standalone and self-hosted operation is preserved. Declared completeness refers only to the supplied selection; syntax cannot establish anonymization, authorization, provenance or complete customer/account coverage. Live permissions, paging, denied access, retries, rate limits and network timeouts remain outside this qualification.

Consult [PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
