# SSO access evidence — offline qualification

- Catalog ID: `vercel/sso_lockout_diagnosis`.
- MCP name: `vercel_sso_access_evidence_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/vercel/src/tools/tl_sso_lockout_diagnosis/snapshot.ts).
- Operator specification: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/vercel/src/tools/tl_sso_lockout_diagnosis/MIGRATION.md).
- Local provider commit: `5ed84027a74a5ad4306b7ec0c7c9d908bc5a6e83`.
- Reviewed source blob: `c60584ec498d70c84e55fdede37feac6625ed5f4`; test blob: `83f137351762bf5684a48c2fe25effa307463eae`.

## Operator question and input limits

For selected users, which supplied membership observations explicitly confirm membership, report an unconfirmed membership or confirm its absence? Which independently supplied invitation observations and SAML configuration accompany those facts?

The strict input requires scope alias, capture epoch, basis `supplied_sso_access_evidence`, a source-labeled selection of at most **6 user aliases**, one team lookup, at most **6 membership lookups**, and at most **6 invitation lookups**. All fields are required. Aliases are 1–48 ASCII letters/digits/underscores/hyphens; known timestamps are integer epoch seconds from 1 through 4,102,444,800.

Every lookup carries requested alias, outcome and returned alias. Found requires a returned identity; confirmed-absent and unknown outcomes require null identity and null/unknown metadata. Memberships retain nullable confirmation, role alias and joined time. Invitations retain status, nullable role alias and creation time. Team context retains nullable SAML enforcement and active/inactive/pending/none/other/unknown connection state. Raw emails, SAML documents, issuer URLs, certificates, credentials and arbitrary extra fields are not accepted as dedicated fields.

Selections and both lookup collections have independent complete/partial/unavailable states. Unavailable collections must be empty; complete does not manufacture a lookup that was never supplied. Requested aliases are unique within each source. A caller with ambiguous multiple records must resolve the normalized observation or supply unknown evidence; this contract does not ingest an invitation-event history. Aliases and source labels do not certify consistent scope, authorization, anonymization or provider provenance.

## Identity, independent context and decision

Selections sort by user alias; each lookup collection sorts by requested alias. A selected user joins only to its requested alias, then the returned identity is checked. A returned alias cannot redirect a lookup or fill a missing requested row. Confirmed absence, unknown outcome, identity mismatch, omitted lookup and unavailable source remain distinct.

An identity-matched member with known `confirmed` true/false supplies a determinate confirmation observation. Explicit membership absence is a known not-confirmed observation. All other membership cases remain unknown. Accepted invitations, role labels and active SAML context never substitute for membership confirmation.

Every supplied lookup survives, including unused, mismatched and unknown rows. Selected users retain membership/invitation indexes and resolutions; lookup rows retain reverse selection indexes and signed capture-relative timestamp offsets. Team configuration is interpreted only after identity matches, while all original returned metadata remains visible. Null enforcement never becomes false, and known absent connection remains distinct from unknown connection status.

Score is **not-confirmed or explicitly absent memberships / determinate selected membership observations × 100**, rounded to two decimals. Confidence is the exact **determinate / selected users** fraction. Invitations, SAML context and unused rows do not enter either denominator. Neither metric is authentication success, effective access, a lockout rate or probability.

Quality independently reflects source completeness, unresolved selected-user evidence, unknown/mismatched team data and unknown or future metadata in all membership/invitation rows, including unused ones. Confirmed absence is known evidence; required null placeholders on absent lookups do not independently degrade quality. A partial context can coexist with full confirmation coverage.

Zero determinate confirmations returns complete typed unscored findings: empty selection has null coverage, while a nonempty unresolved selection has zero coverage. The findings schema reconstructs strict input and recomputes ordering, identities, offsets, forward/reverse indexes, confirmation, independent context, counts and ratios.

The preserved handler's failed-invitation-as-empty behavior, absent-SAML-as-false default, first-email-match selection and membership/SAML-derived root-cause labels remain unqualified. Its six original source/test files are unchanged.

## Independent MCP cases and local review

The scored literal case selects six users and retains six membership plus six invitation lookups, including two unused rows in each source. One confirmed member, one unconfirmed member and one confirmed absence give **score 66.67 and coverage 0.5**. A mismatched membership and two omitted requested memberships remain unresolved. An independently mismatched team retains its active/enforced metadata without supplying usable team configuration.

The unscored case retains all those collections and witnesses with six unresolved memberships. Known invitation acceptance, explicit invitation absence, an unknown invitation status, mismatched identities, unused rows and signed timestamps remain. The team is identity-matched with enforced-but-unknown connection status; that observation does not manufacture a confirmation denominator.

The [literal MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/runtime/test/alert-access-network-cases.mjs) have SHA-256 `0bb9f47be79d1fabbac94b38943f9b5c7deda9219f97c3096c3e5b84e63869af`. CF/Vercel expected data were frozen by an independent code agent before reading their analyzers; original SHA-256 `7ade887ce91b32c2f4a417a390037aaab4581309f8d3f22d100cefd8ecd754b6`. Static review confirmed unchanged literal data in the composition; expectations are not generated from analyzer output.

Local runtime commit `e05e20a7e3927ce031b86922de0dd3b8dfaa5677` passed typecheck and four official-client tests. Its independent review confirmed five-file digest `9eb2b4bbd6329b74a168b29917076b0c8c284cfc8f45ff16cc8516deab6251c3`, full findings, both modes, strict errors and production quarantine. Independent provider code-agent review passed at the commit above, including unchanged legacy files. These are code reviews, not human GitHub approvals.

## Candidate identity and validation

The published batch41 candidate is [`fcdedbaf8b40263ad3a20b026a7f57aef86deb80`](https://github.com/gustavomhss/hugr_mcp/commit/fcdedbaf8b40263ad3a20b026a7f57aef86deb80), based on `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, with tree `c653ab7e2fb82998c6fea43c3067c9eb3c32d5c4`. Actual CI checkout merge `3518781252587d13d4a23f6339b65cf7e72da0b0` has the base and published candidate as ordered parents and the same tree. All seventeen checkout records identify that merge.

[Candidate Foundation CI 48920268030](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030), run number 234, attempt 1: **PASS, 18/18 jobs**. The root verified the completed run and critical receipts. An independent code reviewer also read all eighteen job logs and conclusions, seventeen checkout records and the merge Git object, finding no divergence. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150458358014) reports PLAN, CORE, WORKSPACE and STANDALONE successful. This is a candidate receipt for the existing 87-tool registry plus isolated new snapshots.

The already merged IAM baseline is main `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, tree `01c22aad076596f85ef48f023eb9edc618d223e5`, with 87 registered offline tools. Its separate [PR #33 final Foundation run 48919607257](https://github.com/gustavomhss/hugr_mcp/actions/runs/48919607257) passed 18/18 jobs and the 87 scored + 87 unscored + 3 distinction installation cases. That is historical IAM baseline evidence. It is separate from the batch41 candidate receipt and the final 90-tool gate.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Local provider typecheck | PASS | Corepack pnpm 10.32.1; dependencies and lockfile unchanged |
| Complete local Vercel suite | **506 tests / 34 files PASS** | 34 new cases; all original regressions retained |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492653) | **506 tests / 34 files PASS**, typecheck PASS | Actual candidate checkout and specified provider byte receipts |
| Local official-client candidate | **4/4 PASS**, runtime typecheck PASS | Complete literal findings, both text modes, unscored evidence, strict errors and production quarantine |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492682) | **170 tests / 41 files PASS**, typecheck PASS | Includes all four batch cases through the official client and subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444207) | **87 scored + 87 unscored + 3 distinction cases PASS** | Two text modes, full evidence parity, unrelated CWD, production dependencies only and 11 excluded live SDK clients |
| [Candidate inventory](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444461) | **87 qualified / 108 imported IDs**, 13 tests PASS | The three new names remain isolated candidates in this receipt |
| Independent provider and runtime code-agent reviews | PASS | Exact local commits, source blobs, fixture hash and runtime digest recorded above |
| Independent candidate CI code-agent review | PASS | Eighteen logs/conclusions, seventeen checkouts, ordered parents, tree and all nine measurement markers verified |
| Final registration, installation and merge receipt | [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41) | Separate exact-content gate for 90 tools: 90 scored + 90 unscored + 3 distinction cases, both text modes, registry parity, 11 excluded live SDK checks and all required Foundation jobs |
| Live provider collection/authorization testing | N/A | Caller-supplied offline observations; no live integration is qualified |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Serialization measurements establish none of these comparisons |

An initial provider test run found shared expected-count data mutated by a tampering test; the fixture now gives each expectation its own count object. The full suite passed after that test-isolation correction without analyzer or frozen-contract changes. This resolved test defect is not omitted from the local record.

The candidate installation proves the existing **87-tool** registry and isolated candidate compatibility. Promotion to **90 qualified / 108 imported IDs**, leaving **18 unqualified**, has a separate final registration, installation and merge receipt in [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41). The candidate run above does not claim the result of that later 90-tool gate. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limitations

The candidate provider and runtime CI receipts match the local measurements below. The root and independent CI reviewer confirmed literal equality of all nine batch measurement markers.

| Local official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 19,732 |
| Summary MCP response | 9,812 |
| Identical scored structured content | 9,432 |
| Complete unscored structured object, identical in both modes | 4,389 |

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality input | 3,796 |
| Dense canonical scored envelope | 11,357 |
| Sparse canonical envelope with unused lookups | 11,923 |
| Mixed canonical scored envelope | 11,831 |
| Complete unscored object with unknown confirmations | 6,704 |
| Complete unscored object with mismatched identities | 6,740 |

`HUGR_SSO_ACCESS_EVIDENCE_BOUND` uses 6 selections, 6 memberships and 6 invitations with 48-character aliases at a fixed reporting clock. All lookups and selected users remain present. Runtime markers are `HUGR_ALERT_ACCESS_NETWORK_STDIO` and `HUGR_ALERT_ACCESS_NETWORK_UNSCORED`. The unchanged **20,000-byte cap applies to the canonical envelope or complete unscored outer object**, not duplicated full MCP transport. These are specified-fixture measurements, not exhaustive maxima, token savings or latency results.

`hugr/unscored/1` preserves the error flag and first `insufficient_evidence` block, adds full structured findings and matching JSON, and has identical unscored evidence in both text modes. Invalid input gains no findings and is not echoed. Shared runtime admission, timeout and cooperative cancellation behavior remains unchanged.

No sign-in outcome, authorization entitlement, compromise, SAML effectiveness, IdP outage, lockout cause or safe remediation is established. The analyzer performs no provider call, credential loading, file access, persistence, sign-in attempt, invitation send or permission change. Provider-call absence is **source-review-only**, not network tracing. Live scope, permissions, pagination, retries, rate limits and upstream cancellation remain unqualified. MIT, free and standalone operation is preserved; this record is not a public release claim.
