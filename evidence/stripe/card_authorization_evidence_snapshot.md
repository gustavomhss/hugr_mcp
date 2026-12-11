# Card authorization evidence — offline qualification

- Catalog ID: `stripe/card_cancellation_verifier`.
- Explicit MCP name: `stripe_card_authorization_evidence_snapshot`.
- Scope: `offline_snapshot`; the preserved live implementation remains unqualified.
- Strict schemas and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/stripe/src/tools/tl_card_cancellation_verifier/snapshot.ts).
- Complete operator contract: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/stripe/src/tools/tl_card_cancellation_verifier/MIGRATION.md).
- Local provider candidate (local commit): `d5ac3ba1eec1ef27ea6141e2d23114246fb36d94`.

## Operator question and bounds

What current identity and status evidence was supplied for the designated card, which selected authorization observations explicitly reference that card, which retain known pending or nonpending status, and which relationships remain unresolved?

The strict contract accepts one scope and focal-card alias, capture time, fixed basis `supplied_card_authorization_evidence`, an independent card lookup and up to 16 distinct authorization observations. All fields are required. Aliases use 1–48 ASCII letters, digits, underscores or hyphens; known timestamps use shared integer epoch seconds from 1 through 4,102,444,800. The card and authorization selections independently declare complete, partial or unavailable evidence. These declarations concern supplied observations, not verified account inventory or paging completion.

A found card retains returned alias, normalized status and nullable creation time. Confirmed-absent and unknown lookup results have no found-card metadata; unavailable card evidence requires unknown. Each authorization retains its alias, explicit known/none/unknown card reference, normalized status, nullable creation time and nullable approval flag. An unavailable authorization selection must be empty without erasing independently known card evidence. Duplicate aliases, cross-variant fields, invalid bounds, omitted fields and unsupported properties are rejected.

No dedicated fields accept amounts, currencies, merchant or cardholder information, card numbers, last-four digits, cancellation reasons, raw payloads, URLs or credentials. Alias syntax cannot establish anonymization, authorization or provenance. Current card status and creation time do not provide a cancellation timestamp or a historical behavior guarantee.

## Evidence and decision semantics

The requested focal alias is the only key for authorization membership. A mismatched returned card remains preserved as a mismatched lookup, and its status/time are not attributed to the focal card. Separately supplied authorization references remain independently usable; a current lookup mismatch does not erase or reassign them.

Each authorization keeps separate membership, status and comparison dimensions. Membership is focal, another card, explicit no-card-reference or unknown. Status is pending, known nonpending or unknown. Closed, reversed and other are normalized nonpending labels; neither those labels nor approval observations establish execution, settlement, exposure or financial loss.

The score is **pending focal observations / comparable focal observations × 100**, rounded to two decimals. Comparable means an explicit focal-card reference with known pending or nonpending status. Confidence is **comparable focal observations / selected observations excluding only known other-card and explicit absent references**. Unknown membership remains eligible even when status is known nonpending. Known unrelated rows cannot inflate coverage. No comparable focal status produces a full unscored result; an empty eligible denominator has null coverage, and a nonempty unresolved denominator has zero.

`pendingPresence` is an independent, bounded observation. Any exact focal/pending witness establishes observed presence even under partial selection or alongside unresolved rows. A no-pending result requires a complete supplied selection and no row jointly compatible with focal membership and pending status. One known incompatible dimension excludes a pending candidate: unknown membership with known nonpending status cannot be pending, while another-card membership cannot be focal even if status is unknown. Such exclusions do not establish missing membership. A complete empty selection can have a bounded no-pending finding while still lacking a score denominator.

All observations sort by alias, with complete focal, observed-pending and unresolved witness indexes. Independent creation offsets, true/false/null approvals, excluded rows and returned-card metadata remain intact. Unknown metadata in excluded records also degrades overall quality. Full numeric confidence can coexist with partial quality. The strict findings schema reconstructs every dimension, reason, offset, identity attribution, witness, denominator, count and percentage.

The handwritten scored MCP case contains seven authorization observations. Three explicitly reference the focal card: one pending, one closed and one unknown. One other-card and one explicit no-reference row are excluded from eligibility; two unknown memberships remain eligible, including a known closed observation. One pending among two comparable focal statuses yields **score 50**, with **confidence 2/5**. The current lookup returns a different card labeled canceled, so its label is retained without becoming the focal card's status. Positive and unresolved pending witnesses remain independent.

The handwritten unscored case retains five authorizations, including one focal reference with unknown status, two unknown memberships and two excluded references. All three eligible observations remain non-comparable. The matched card's canceled status and creation offset of −500 seconds remain known; they do not manufacture a score or cancellation-effectiveness conclusion. Both unresolved pending witnesses, known closed status, approvals and source states survive.

The adapter opts into `hugr/unscored/1`: `isError: true`, the exact first text block `{"error":"insufficient_evidence"}`, and full typed findings in structured content and a matching second JSON text block. JSON and Summary preserve identical evidence. Invalid input remains `invalid_arguments` without echoing input or attaching synthetic findings. The unchanged 20,000-byte canonical boundary fails explicitly instead of removing evidence. Existing runtime admission, timeout and cooperative cancellation behavior is unchanged.

## Candidate identity and validation

The published candidate is [`8569135d09e1340f8ed73e2bfd88f3c743ea49b5`](https://github.com/gustavomhss/hugr_mcp/commit/8569135d09e1340f8ed73e2bfd88f3c743ea49b5), based on `f3803b6c70341c8e9d87c77520fabd97218d401a`. Its tree `02c27d56335ff61b87af4076fb3ba87aa70a4126` matches reviewed local candidate `50cac95463fb7927e72ed2f0f3233cf86d61ebcb` (local commit). The observed CI checkout merge is `fd1e793e46cc931b2e6f21eb6f4f4b16d2a85b82`, with the base and published candidate as its ordered parents and the same tree.

[Candidate Foundation CI 48897764019](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019): **PASS, 18/18 jobs, attempt 1**. The root independently verified the completed run, checkout merge, ordered parents, identical tree and actual provider/runtime job receipts. The [aggregate gate 150381908329](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150381908329) reports plan, core, workspace and standalone results all successful.

- Local frozen installation and provider typecheck: **PASS**, using corepack pnpm 10.32.1 without dependency or lockfile changes.
- Local complete Stripe suite: **533/533 tests across 29 files PASS**, including 30 new snapshot cases and all preserved regressions. The full suite ran once after stabilization.
- [Stripe CI job 150380695263](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695263): typecheck and **533/533 tests across 29 files PASS**. The bound marker matches the local input, dense/mixed envelope and full unscored measurements below.
- Local official-client candidate tests: **4/4 PASS**, with runtime typecheck PASS. Discovery, complete literal findings, both text modes, full unscored evidence, invalid-input rejection and production quarantine are exercised.
- [Runtime CI job 150380695173](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173): typecheck and **158/158 tests across 38 files PASS**. Official-client discovery invokes output-schema validation; the four candidate tests retain complete literal findings, both text modes, full unscored evidence, invalid-input rejection and production quarantine.
- [Clean production-install job 150380621877](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621877): **80 scored + 80 unscored fixtures + 3 distinctions PASS**, both text modes, complete evidence parity, unrelated working directory, production dependencies only and 11 excluded live SDK clients. This covers the previous 80-tool production registry.
- [Inventory job 150380621480](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380621480): **80 qualified out of 108 imported IDs**, with **13 tests PASS** in the candidate checkout.

Independent provider review by the Cloudflare implementer and review of the candidate adapter and full literal fixtures passed with no blockers. The shared fixture SHA-256 is `0d4c06c4245957ebe441049a869d3a3477e5f83aec15f8a525bbf3065224a82d`. The candidate changes 19 files across the three provider implementations and five runtime candidate files. Original live bodies, schemas, metadata, types, indexes, regression tests, dependency versions, lockfile, shared protocol, runtime foundation and workflow remain preserved.

The candidate registry and installation receipts cover **80** tools. [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) is the durable record for the separate catalog/registry promotion and final exact-head installation gate covering **83** tools. Candidate proof does not substitute for that later gate, whose receipt is not claimed here.

The final **83-tool** registration and production-install gate remains pending at this candidate receipt; [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) will retain its separate exact-head CI and merge evidence. The candidate's 80-tool installation result is not a substitute for that later gate.

| Gate | Recorded result | Evidence and boundary |
| --- | --- | --- |
| Frozen dependencies and provider typecheck | PASS locally and in candidate CI | Corepack pnpm 10.32.1; unchanged dependency versions and lockfile |
| Preserved regressions and deterministic analysis | PASS locally and in candidate CI | 533 tests across 29 files; 30 new cases; imported live bodies and tests retained |
| Scoped live provider integration | N/A | Caller-supplied offline observations only; no provider or authorized-sandbox calls |
| Strict findings and complete object-size limits | PASS locally and in candidate CI | Reconstructed derived invariants, full evidence retention and measured fixtures below |
| Official SDK discovery and invocation | PASS | Runtime job 150380695173, 158 tests across 38 files, actual stdio and both text modes |
| Independent review of semantics and data handling | PASS | Separate provider reviewer plus candidate adapter and full literal fixture review |
| Comparative baseline, token, latency and model-utility benchmark | NOT_RUN | Serialization measurements establish none of those comparisons |

## Serialization measurements

The official-client fixtures are [card-incident-dns-cases.mjs](https://github.com/gustavomhss/hugr_mcp/blob/8569135d09e1340f8ed73e2bfd88f3c743ea49b5/packages/runtime/test/card-incident-dns-cases.mjs), with full handwritten expected findings. Expected values are not generated by the analyzers. Full MCP response bytes include duplicate text and structured content; structured bytes measure one canonical record.

| Official MCP client measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 16,160 |
| Summary MCP response | 8,120 |
| Identical scored structured content | 7,733 |
| Identical unscored structured content in both modes | 2,532 |

The [verified runtime CI receipts](https://github.com/gustavomhss/hugr_mcp/actions/runs/48897764019/job/150380695173) report `findingsParity: true` and `textModes: 2`. The official client used the checked-in synthetic inputs through actual stdio. These receipts imply no live provider access.

| Local provider fixture measurement | UTF-8 bytes |
| --- | ---: |
| Supplied dense input | 3,717 |
| Complete scored envelope with 16 focal pending witnesses | 12,002 |
| Complete scored envelope with mixed membership and status | 11,756 |
| Full unscored outer record with 16 unresolved focal-status observations | 7,392 |

These fixtures use 16 authorization rows, 48-character aliases, extreme accepted timestamps and fixed reporting time `2026-01-01T00:00:00Z`. Every row and witness is retained. `HUGR_CARD_AUTHORIZATION_EVIDENCE_BOUND` records the measurements and the source-review basis. The complete unscored measurement includes protocol, tool, error and findings.

The measurements are specified adversarial examples, not an exhaustive mathematical maximum, token estimate, latency benchmark or agent-utility comparison. The 20,000-byte canonical cap is unchanged and no evidence is trimmed. Provider-call absence is established by source review; `providerCalls: 0` with `source_review_only` is not instrumented network tracing. A comparable live baseline and token/latency/utility benchmark are **NOT_RUN**.

## Scope decision and limits

The original handler derives clearance from a current canceled card label and an empty pending list, without checking each listed row's card identity/status or pagination completeness. It also combines amount fields without a currency-separated contract and has no cancellation timestamp. These behaviors remain preserved and unqualified. The new analyzer establishes only supplied identity, status and selection evidence; it does not infer cancellation effectiveness, historical blocking, post-cancellation activity, settlement, exposure, fraud, financial loss or compliance clearance.

This is read-only local analysis. No provider request, credential lookup, file read, discovery, persistence, publishing, execution or remediation occurs; no dependency is introduced. MIT, free, standalone and self-hosted operation is preserved. Live permission checks, pagination, retries, rate limits, network timeouts and provider cancellation remain outside this offline qualification.

Consult [PR #39](https://github.com/gustavomhss/hugr_mcp/pull/39) for the separate final registration head, final gate and merge receipt, alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`. This candidate evidence does not claim a public runtime release or qualification of the live handler.
