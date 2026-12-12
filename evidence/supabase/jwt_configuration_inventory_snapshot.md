# JWT configuration inventory — offline qualification

- Catalog ID: `supabase/jwt_rotation_scope`.
- Explicit MCP name: `supabase_jwt_configuration_inventory_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/supabase/src/tools/tl_jwt_rotation_scope/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/supabase/src/tools/tl_jwt_rotation_scope/MIGRATION.md).

## Operator question and bounds

Which supplied functions explicitly report JWT verification enabled, and what separate PostgREST configuration-presence and secret-name classification observations remain available for review?

The strict input accepts one scope alias, capture time and fixed observation basis. Three independent source families each retain complete/partial/unavailable state: PostgREST presence flags, at most 24 function verification flags and at most 24 secret-name classifications under an explicit caller-owned rule alias. Booleans distinguish true, false and null unknown. The signing-key reference distinguishes present, absent and unknown. Aliases contain 1–48 ASCII letters, digits, underscores or hyphens; each collection has its own unique-alias namespace.

Unavailable function or secret collections must be empty. Unavailable PostgREST configuration must carry null legacy-secret configuration and unknown signing-key-reference presence. PostgREST flags are independent: both may be reported present or absent without implying an exclusive signing mode. The strict schema rejects unsupported properties, omitted flags, raw names, secret values, suffixes, JWTs, signing material and credentials as dedicated fields. Alias syntax cannot verify anonymization, so callers remain responsible for supplying normalized non-sensitive aliases.

## Evidence and decision semantics

The score is functions reporting `verifyJwt: true` divided by functions with known true/false flags, multiplied by 100 and rounded to two decimal places. Confidence is known function flags divided by supplied functions. Secret-name classifications and PostgREST observations never enter either denominator, and equal aliases across families do not create a join or dependency edge. Function and secret records sort independently by alias. All original observations, source states, the name-rule alias, separate counts and unknowns remain in the findings.

An enabled flag describes supplied configuration only. It does not establish a consumed signing key, token acceptance, authentication success or rotation impact. A disabled flag does not establish that a function is unauthenticated, unaffected by rotation or safe to change. A matching name rule does not prove key use, and a nonmatch does not exclude it. The analyzer accepts the caller's normalized classification; it does not inspect or match secret names locally.

Overall coverage is partial when any source is incomplete or any configuration/classification field is unknown. Function coverage may still be one when PostgREST or secret evidence is incomplete; degradation remains explicit without altering the function-only denominator. The findings schema reconstructs exact sorted records, source-state consistency, counts, coverage and share. These metrics are descriptive configuration shares, not calibrated certainty, project completeness, safety or rotation readiness.

With no known function flag, complete typed findings remain available without a score. Known PostgREST flags and secret classifications cannot supply the missing function denominator. Complete-empty, partial-empty and unavailable function sources retain their states and null function coverage; a nonempty all-unknown function selection has zero coverage. A known set of false flags can produce a scored zero. The unscored transport fixture retains a known absent legacy-secret flag, a present signing-key reference and matching, nonmatching and unknown secret classifications alongside an unknown function flag.

The adapter opts in to `hugr/unscored/1`: `isError: true`, the exact compatible first text block `{"error":"insufficient_evidence"}` and complete typed findings in structured content plus a matching second JSON text block. JSON and Summary preserve identical unscored evidence. Invalid input remains `invalid_arguments` and is neither echoed nor converted into evidence. The unchanged 20,000-byte canonical boundary fails explicitly rather than dropping rows. Existing runtime admission, timeout and cooperative cancellation apply; no new cancellation guarantee is introduced.

## Candidate validation and independent review

The published candidate is [`1f982a6e889a4642656e7ee6a251fa9fdb928596`](https://github.com/gustavomhss/hugr_mcp/commit/1f982a6e889a4642656e7ee6a251fa9fdb928596), based on `8066d46bc1ec05ebe3bf3b8976ec96d4fb4ba6ae`. Its tree `0ddf4669f86f31072a1e0752d7e28751ddb64837` matches the locally reviewed candidate `3d567f3fcfe6f6c19b6514c25501ddd23a3259c6`. Linux CI tested merge `c04c1861773b6c365022151392889dd979a745c0`, whose parents are that base and published candidate and whose tree is identical.

[Candidate Foundation CI 48879410254](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254): **PASS, 18/18 jobs, attempt 1**, on Linux with Node **v22.23.5**.

- [Supabase job 150316762872](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762872): typecheck and **151/151 tests across 21 files PASS**. Analytical cases cover independent evidence families, known false versus unknown, source states, function-only denominators, secret-material rejection, fabricated output, ordering and complete evidence bounds. Original regressions remain intact.
- [Runtime job 150316762958](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316762958): typecheck and **146/146 tests across 35 files PASS**. Four new official-client tests cover candidate discovery, complete handwritten expected findings, JSON/Summary parity, unscored retention, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150316683980](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150316683980): **71 scored + 71 unscored fixtures + 3 distinctions**, both text modes, production dependencies only, unrelated working directory and 11 excluded live SDK clients. This is the previous 71-tool production baseline; it does not establish registration of the three additions.
- [Aggregate gate 150318203232](https://github.com/gustavomhss/hugr_mcp/actions/runs/48879410254/job/150318203232): all required results succeeded.

Separate implementation and review agents cross-reviewed the provider analyzers, candidate adapters and literal expected findings. This provider's reviewer was distinct from its implementer; no blocking findings remained. Imported handlers, schemas, metadata, original tests, dependency versions, lockfile and workflow remain unchanged by the candidate. The qualified analyzer accepts presence/classification evidence only; it does not reuse the legacy secret-masking helper or qualify that helper's behavior.

[PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) is the durable record for final catalog/registry promotion and the separate final production installation gate. The candidate's 71-tool installation proof does not substitute for the registration gate covering 74 tools.

## Serialization measurements

The official MCP client invokes the checked-in synthetic observations through actual stdio in both text modes. Full expected findings are handwritten literals in [worker-jwt-payment-action-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/1f982a6e889a4642656e7ee6a251fa9fdb928596/packages/runtime/test/worker-jwt-payment-action-cases.mjs); no analyzer generates them. Full responses include text/structured duplication, while structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 10,652 |
| Summary MCP response | 5,521 |
| Identical scored structured content | 5,125 |
| Identical unscored structured content in both modes | 959 |

The fixture with 24 function observations, 24 secret classifications, 48-character aliases, unknown PostgREST flags and partial sources measured **4,296 input bytes** and **8,934 bytes for the complete scored envelope**. Replacing every function flag with unknown measured **4,785 bytes for the complete unscored outer record**. All 48 records and independent configuration observations remain under the 20,000-byte canonical cap.

These are measurements of specified fixtures, not an exhaustive maximum-size proof, token count, latency measurement or model-utility comparison. Source review establishes the absence of provider calls; the printed zero-provider-call label is not instrumented network tracing. No superiority claim follows from response bytes.

## Scope decision and limits

The legacy handler selects functions with `verify_jwt` exactly true and secrets by a name substring, then infers rotation blast radius and operational actions. Those observations do not establish signing-key dependencies or authentication behavior. This qualification retains the three evidence families independently and makes no rotation-impact, redeployment, reload, token-validity or safety recommendation. The original handler and its live collection remain preserved and unqualified.

This is read-only local analysis of caller-supplied normalized evidence. It introduces no SDK or dependency and performs no provider request, credential lookup, file read, discovery, persistence, rotation, revocation, redeployment or configuration mutation. MIT, free, standalone and self-hosted operation is preserved. Declared completeness refers only to the caller's selected collection and cannot verify project-wide inventory or pagination. Alias syntax cannot establish anonymization, authorization or provenance. Live permissions, denied access, rate limits, retries and network timeouts remain outside this qualification.

Consult [PR #36](https://github.com/gustavomhss/hugr_mcp/pull/36) for the exact final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate record does not claim that its own CI validated the later registration head or a public runtime release.
