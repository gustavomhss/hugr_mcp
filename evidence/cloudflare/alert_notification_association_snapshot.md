# Alert notification association — offline qualification

- Catalog ID: `cloudflare/sre_alert_investigation`.
- MCP name: `cf_alert_notification_association_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/cloudflare/src/tools/tl_sre_alert_investigation/snapshot.ts); strict contract: [snapshot.schemas.ts](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/cloudflare/src/tools/tl_sre_alert_investigation/snapshot.schemas.ts).
- Operator specification: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/cloudflare/src/tools/tl_sre_alert_investigation/MIGRATION.md).
- Local provider commit: `439cabf0be65d6f64568d62a629b246745fdb9ea`.
- Reviewed source blob: `4519e629af67a087bc33fd9d00204eec3aee6360`; schema blob: `19ccfa436d49bd8a82f3fb835c2fe2212fc6db77`; test blob: `56b0511022f0b3c71001d2de8a0ed81d4a1246af`.

## Operator question and input limits

Which supplied notification rows explicitly reference one selected policy within an inclusive time window, which are known nonmatches, and which remain unresolved? A separate policy lookup and Logpush observations remain contextual evidence.

The strict input requires `scopeAlias`, `capturedAt`, basis `supplied_alert_notification_associations`, `policyAlias`, an inclusive `{startAt, endAt}` window, and policy, notification and Logpush sources. The policy observation is found with returned alias and nullable enabled/type metadata, confirmed absent, or unknown. Each of at most **12 notifications** requires its alias, explicit policy reference (`known` with alias, `none`, or `unknown`), nullable alert-type alias and nullable sent epoch. Each of at most **6 Logpush jobs** requires alias, nullable enabled/error-presence flags and nullable completion epoch.

All fields are required, objects are strict, aliases use 1–48 ASCII letters/digits/underscores/hyphens, and known epochs are integer seconds from 1 through 4,102,444,800. Aliases are unique within each row source. Source states are complete, partial or unavailable; unavailable collections must be empty, and an unavailable policy lookup must remain unknown. Completeness is a caller assertion about the supplied selection, not verified paging, provenance or account-wide history. Raw payloads, destinations, email addresses and credentials have no dedicated accepted fields; alias syntax does not itself certify anonymization.

## Association, retained evidence and score

Notification association is the three-valued conjunction of an explicit exact focal-policy reference and a known timestamp inside both inclusive endpoints. A known other-policy reference or explicit no-reference observation resolves a nonmatch regardless of time. Otherwise a known outside-window time resolves a nonmatch even with an unknown reference. Only focal reference plus known in-window time yields a match; compatible missing components stay unknown.

Equal alert types never manufacture policy membership. A type comparison requires an identity-matched policy lookup and two known type aliases; a differing type does not invalidate an explicit reference. A mismatched returned policy retains its raw metadata without attributing enabled/type fields to the selected policy. Notification references remain usable independently of policy lookup absence, mismatch or enabled state.

Rows sort by alias and retain every input field. Findings include independent membership/time/type classifications, explicit association reasons, signed capture-relative timestamp offsets, exact-reference indexes, positive and unresolved presence witnesses, and all Logpush rows and counts. Known future timestamps remain signed observations, without a freshness or health inference. Logpush does not alter the primary comparison.

Score is **matches / determinate notification associations × 100**, rounded to two decimals. Determinate includes known nonmatches from other/no references or outside-window times. Confidence is the exact **determinate / all supplied notifications** fraction. These are association share and row coverage, not delivery success, firing frequency, risk or service health.

Any positive witness establishes `observed_match` within the supplied evidence. Without one, `no_match_in_supplied_selection` requires a complete notification selection and no unresolved candidate; otherwise presence is unknown. A partial source may have score zero and full row determinacy while aggregate presence remains unknown. A complete empty selection can have bounded no-match presence while remaining unscored.

Quality is partial for any incomplete source, unknown/mismatched policy identity, or unknown applicable metadata in any retained notification, policy or Logpush observation, including excluded rows. Confirmed policy absence is known evidence; its necessarily null derived attribution fields do not create a defect. Known future values alone do not degrade this contract's quality.

No determinate rows returns complete typed unscored findings. Empty notifications have null coverage; nonempty wholly unresolved notifications have coverage zero. The findings validator reconstructs the strict input and recomputes every derived field, index and ordering.

The preserved legacy history model has no explicit policy reference. Its equal-alert-type grouping, wall-clock lower-bound counts, unavailable-as-empty fallbacks and silence/escalation/health prose remain outside this qualification. The six original source/test files are unchanged.

## Independent MCP cases and local review

The scored literal case retains ten notifications and four Logpush rows: two matches, five nonmatches and three unresolved rows yield **score 28.57 and coverage 0.7**. Exact-reference indexes are [0, 1, 5, 8], positive indexes [0, 1], and unresolved indexes [5, 6, 7]. Known outside-window times, no reference, independent types, null fields and signed offsets all survive.

The unscored case retains ten unresolved notifications and the same four Logpush rows. A mismatched policy lookup preserves its raw disabled/error-type metadata while attributed policy fields remain null. All ten unresolved witnesses and four exact-reference witnesses remain available with coverage zero and null share.

The [literal MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/runtime/test/alert-access-network-cases.mjs) have SHA-256 `0bb9f47be79d1fabbac94b38943f9b5c7deda9219f97c3096c3e5b84e63869af`. CF/Vercel expected data were frozen by an independent code agent before reading their analyzers; the original data hash is `7ade887ce91b32c2f4a417a390037aaab4581309f8d3f22d100cefd8ecd754b6`. The combined fixture preserves the original literal data without calculating expectations from analyzers.

Local runtime commit `e05e20a7e3927ce031b86922de0dd3b8dfaa5677` passed typecheck and four isolated official-client tests. Independent review confirmed its five-file digest `9eb2b4bbd6329b74a168b29917076b0c8c284cfc8f45ff16cc8516deab6251c3`, exact findings, both text modes, strict invalid-input rejection and quarantine of all three candidate and three legacy names. The Cloudflare source received independent code-agent review PASS at the provider commit above. These are code reviews, not human GitHub approvals.

## Candidate identity and validation

The published batch41 candidate is [`fcdedbaf8b40263ad3a20b026a7f57aef86deb80`](https://github.com/gustavomhss/hugr_mcp/commit/fcdedbaf8b40263ad3a20b026a7f57aef86deb80), based on `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, with tree `c653ab7e2fb82998c6fea43c3067c9eb3c32d5c4`. Actual CI checkout merge `3518781252587d13d4a23f6339b65cf7e72da0b0` has the base and published candidate as ordered parents and the same tree. All seventeen checkout records identify that merge.

[Candidate Foundation CI 48920268030](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030), run number 234, attempt 1: **PASS, 18/18 jobs**. The root verified the completed run and critical receipts. An independent code reviewer also read all eighteen job logs and conclusions, seventeen checkout records and the merge Git object, finding no divergence. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150458358014) reports PLAN, CORE, WORKSPACE and STANDALONE successful. This is a candidate receipt for the existing 87-tool registry plus isolated new snapshots.

The already merged IAM baseline is main `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, tree `01c22aad076596f85ef48f023eb9edc618d223e5`, with 87 registered offline tools. Its separate [PR #33 final Foundation run 48919607257](https://github.com/gustavomhss/hugr_mcp/actions/runs/48919607257) passed 18/18 jobs and the 87 scored + 87 unscored + 3 distinction installation cases. That is historical IAM baseline evidence. It is separate from the batch41 candidate receipt and the final 90-tool gate.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Local provider typecheck | PASS | Corepack pnpm 10.32.1; dependencies and lockfile unchanged |
| Complete local Cloudflare suite | **261 tests / 26 files PASS** | 43 new cases; all 218 existing tests retained; focused new suite 43/43 PASS |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492685) | **261 tests / 26 files PASS**, typecheck PASS | Actual candidate checkout and specified provider byte receipts |
| Local official-client candidate | **4/4 PASS**, runtime typecheck PASS | Complete literal findings, both text modes, unscored evidence, strict errors and production quarantine |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492682) | **170 tests / 41 files PASS**, typecheck PASS | Includes all four batch cases through the official client and subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444207) | **87 scored + 87 unscored + 3 distinction cases PASS** | Two text modes, full evidence parity, unrelated CWD, production dependencies only and 11 excluded live SDK clients |
| [Candidate inventory](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444461) | **87 qualified / 108 imported IDs**, 13 tests PASS | The three new names remain isolated candidates in this receipt |
| Independent provider and runtime code-agent reviews | PASS | Exact local commits, source blobs, fixture hash and runtime digest recorded above |
| Independent candidate CI code-agent review | PASS | Eighteen logs/conclusions, seventeen checkouts, ordered parents, tree and all nine measurement markers verified |
| Final registration, installation and merge receipt | [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41) | Separate exact-content gate for 90 tools: 90 scored + 90 unscored + 3 distinction cases, both text modes, registry parity, 11 excluded live SDK checks and all required Foundation jobs |
| Live provider collection/authorization testing | N/A | Caller-supplied offline observations; no live integration is qualified |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Serialization measurements establish none of these comparisons |

The candidate installation proves the existing **87-tool** registry and isolated candidate compatibility. Promotion to **90 qualified / 108 imported IDs**, leaving **18 unqualified**, has a separate final registration, installation and merge receipt in [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41). The candidate run above does not claim the result of that later 90-tool gate. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limitations

The candidate provider and runtime CI receipts match the local measurements below. The root and independent CI reviewer confirmed literal equality of all nine batch measurement markers.

| Local official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 18,458 |
| Summary MCP response | 9,215 |
| Identical scored structured content | 8,791 |
| Complete unscored structured object, identical in both modes | 4,089 |

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality input | 4,172 |
| Wide canonical scored envelope | 12,102 |
| Dense canonical scored envelope | 11,950 |
| Mixed canonical scored envelope | 11,833 |
| Complete unscored outer object | 7,058 |

`HUGR_ALERT_NOTIFICATION_ASSOCIATION_BOUND` uses all 12 notifications and 6 Logpush rows, 48-character aliases and extreme accepted timestamps at a fixed reporting clock. `HUGR_ALERT_ACCESS_NETWORK_STDIO` and `HUGR_ALERT_ACCESS_NETWORK_UNSCORED` report the isolated client measurements. These are specified-fixture measurements, not exhaustive mathematical maxima or token/latency comparisons.

The unchanged **20,000-byte limit applies to the canonical envelope or complete unscored outer object**, not to duplicated text-plus-structured MCP transport. No evidence is trimmed. `hugr/unscored/1` retains `isError: true`, the unchanged first error block, full structured findings and a matching second JSON block in both modes.

No notification-delivery outcome, suppression, outage, recovery, flapping, Logpush health, escalation need or cause is established. No provider call, credential loading, file read, persistence, notification send, policy edit or remediation occurs; absence of provider calls is **source-review-only**, not network tracing. Live permissions, pagination, retries, rate limits, network timeouts and upstream cancellation remain outside scope. MIT, free and standalone operation is preserved; this record does not claim a public runtime release.
