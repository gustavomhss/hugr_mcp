# IPv4 address membership — offline qualification

- Catalog ID: `supabase/network_threat_view`.
- MCP name: `supabase_network_address_membership_snapshot`.
- Scope: `offline_snapshot`; the preserved live handler remains unqualified.
- Analyzer and strict schemas: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/supabase/src/tools/tl_network_threat_view/snapshot.ts).
- Operator specification: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/supabase/src/tools/tl_network_threat_view/MIGRATION.md).
- Local provider commit: `fca2185cd07e7322e275b8ed3937ecbdd42e406d`.
- Reviewed source blob: `4bc1c540e167db8d9f1e3edc7face3143141bc1e`; test blob: `57372b783931b494f475b5878e079fb6c4f5e9da`.

## Operator question and input limits

Which supplied IPv4 addresses belong to the supplied CIDR ranges, which are confirmed outside a complete known range set, and which remain unresolved? Findings retain every address/range pair and the original CIDR alongside normalized boundaries. Reported network configuration remains independent context.

The strict required input is scope alias, capture epoch, basis `supplied_ipv4_network_membership`, family `ipv4`, and three source objects. Configuration has a source state and reported status (`applied`, `not_applied`, `pending`, `other`, `unknown`). Addresses contain up to **12** unique aliases with nullable address values. Ranges contain up to **8** unique aliases with nullable CIDRs. All source states are complete, partial or unavailable; unavailable collections must be empty and unavailable configuration must have unknown status.

All fields are required and extra fields are rejected. Aliases are 1–48 ASCII letters/digits/underscores/hyphens. Known capture epochs are integer seconds from 1 through 4,102,444,800. Duplicate values with distinct aliases remain distinct rows. Aliases across the two families do not create joins. Completeness describes the operator's supplied selection; clipped intended selections must remain partial. No project discovery or pagination verification occurs.

IPv4 accepts exactly four dotted-decimal octets from 0 through 255, without signs, leading zeros, whitespace, suffixes, abbreviated or hexadecimal forms. CIDRs require an explicit decimal prefix 0 through 32. IPv6, mapped IPv6 and hostnames are rejected. Host bits are accepted but retained explicitly: `192.0.2.17/24` keeps that original text while its normalized inclusive range is `192.0.2.0` through `192.0.2.255`. `/0`, `/31` and `/32` use mathematical membership, without service-specific usability assumptions.

## Complete pair evidence and decision

Both collections sort independently by alias. Every supplied address/range pair belongs to exactly one of matching, nonmatching or unknown, with indexes retained in both directions. A null address or CIDR makes that pair unknown. Known pairs use exact unsigned 32-bit arithmetic and inclusive normalized network bounds. Every range retains normalized CIDR, first/last address, prefix length and whether host bits were present; unknown CIDRs retain null derived fields.

A positive pair establishes membership in the supplied set even when more ranges are unknown or omitted. Overall nonmembership requires a known address, a complete range source, no unknown CIDR and no matching pair. Negative pair witnesses stay visible under partial/unavailable sources without creating a negative aggregate conclusion. A known address is a nonmember of a complete empty mathematical set; that does not establish allow/deny behavior. Unknown addresses remain unresolved even against an empty set.

Score is **member addresses / comparable addresses × 100**, rounded to two decimals. Comparable means member plus nonmember, with each address counted once regardless of multiple matching witnesses. Confidence is the exact **comparable / supplied address rows** fraction. Configuration status never enters either denominator. Neither metric represents reachability, effective access, threat, compromise or project-wide coverage.

`dataQuality` is complete only when all sources are complete and all address, CIDR and configuration-status observations are known. It is unavailable only when all three sources are unavailable; other combinations are partial. Known status `other` remains descriptive metadata. A partial context can coexist with full mathematical comparison coverage.

No comparable address yields complete typed unscored findings. Empty addresses have null coverage; a nonempty unresolved selection has zero coverage. All known nonmatching pairs, normalized bounds, unknowns and source states remain. The findings schema reconstructs input and recomputes classifications, pair symmetry, indexes, counts, normalized bounds and ratios; no row or witness is trimmed.

The preserved legacy handler's missing-fields-as-empty fallback, permissive numeric parsing, overlap-as-misconfiguration hints and empty-range-as-allow-all conclusion remain unqualified. Its six original source/test files are unchanged.

## Independent MCP cases and local review

The scored literal case has six addresses and four CIDRs. Addresses at both `/24` endpoints and the upper `/25` endpoint are members; two known addresses are outside the complete range selection and one address is unknown. It retains **3 matched, 17 nonmatching and 4 unknown pairs**, yielding **score 60 and coverage 5/6**. Original host-bit CIDRs, normalized bounds and reverse witnesses remain available. Reported configuration `not_applied` does not change the mathematical result.

The unscored variant retains all six addresses and four known ranges, with a partial range source. Two known addresses retain eight nonmatching pair witnesses, and four unknown addresses retain sixteen unknown pairs. All six aggregate comparisons remain unresolved, with coverage zero and null share. Known negative pairs do not imply nonmembership in an incomplete set.

The root authored this literal expectation before reading the analyzer; original SHA-256 `52e8aa7b703ad69929defbac19fe2ef3d2f86bcc5beb653dad3f6fb47bba594d`. The [combined MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/fcdedbaf8b40263ad3a20b026a7f57aef86deb80/packages/runtime/test/alert-access-network-cases.mjs) have SHA-256 `0bb9f47be79d1fabbac94b38943f9b5c7deda9219f97c3096c3e5b84e63869af`; static composition review confirmed unchanged literal data, not expectations generated from analyzers.

Independent provider code-agent review passed at the local commit above, binding all four changed files to digest `cb699c928db4d734291c8fa339ac6499b8c308e29115762b48a627389ae945a3` and comparing the six legacy files byte for byte. Root also reviewed the source after freezing its oracle. These are code-agent reviews, not human GitHub approvals.

Local runtime commit `e05e20a7e3927ce031b86922de0dd3b8dfaa5677` passed typecheck and four isolated official-client tests. Independent runtime review confirmed digest `9eb2b4bbd6329b74a168b29917076b0c8c284cfc8f45ff16cc8516deab6251c3`, full findings and pair witnesses, strict errors, two-mode parity and production quarantine.

## Candidate identity and validation

The published batch41 candidate is [`fcdedbaf8b40263ad3a20b026a7f57aef86deb80`](https://github.com/gustavomhss/hugr_mcp/commit/fcdedbaf8b40263ad3a20b026a7f57aef86deb80), based on `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, with tree `c653ab7e2fb82998c6fea43c3067c9eb3c32d5c4`. Actual CI checkout merge `3518781252587d13d4a23f6339b65cf7e72da0b0` has the base and published candidate as ordered parents and the same tree. All seventeen checkout records identify that merge.

[Candidate Foundation CI 48920268030](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030), run number 234, attempt 1: **PASS, 18/18 jobs**. The root verified the completed run and critical receipts. An independent code reviewer also read all eighteen job logs and conclusions, seventeen checkout records and the merge Git object, finding no divergence. The [aggregate gate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150458358014) reports PLAN, CORE, WORKSPACE and STANDALONE successful. This is a candidate receipt for the existing 87-tool registry plus isolated new snapshots.

The already merged IAM baseline is main `e4393f02058e9a2d2699aabf52132c4006d0dfd3`, tree `01c22aad076596f85ef48f023eb9edc618d223e5`, with 87 registered offline tools. Its separate [PR #33 final Foundation run 48919607257](https://github.com/gustavomhss/hugr_mcp/actions/runs/48919607257) passed 18/18 jobs and the 87 scored + 87 unscored + 3 distinction installation cases. That is historical IAM baseline evidence. It is separate from the batch41 candidate receipt and the final 90-tool gate.

| Gate | Recorded candidate result | Evidence boundary |
| --- | --- | --- |
| Local provider typecheck | PASS | Corepack pnpm 10.32.1; dependencies and lockfile unchanged |
| Complete local Supabase suite | **179 tests / 22 files PASS** | 28 new cases; first full run passed with original regressions preserved |
| [Provider CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492699) | **179 tests / 22 files PASS**, typecheck PASS | Actual candidate checkout and specified provider byte receipts |
| Local official-client candidate | **4/4 PASS**, runtime typecheck PASS | Complete literal findings, both text modes, unscored evidence, strict errors and production quarantine |
| [Runtime CI](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457492682) | **170 tests / 41 files PASS**, typecheck PASS | Includes all four batch cases through the official client and subprocess transport |
| [Candidate production-only installation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444207) | **87 scored + 87 unscored + 3 distinction cases PASS** | Two text modes, full evidence parity, unrelated CWD, production dependencies only and 11 excluded live SDK clients |
| [Candidate inventory](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030/job/150457444461) | **87 qualified / 108 imported IDs**, 13 tests PASS | The three new names remain isolated candidates in this receipt |
| Independent provider and runtime code-agent reviews | PASS | Exact local commits, source blobs, fixture hash and runtime digest recorded above |
| Independent candidate CI code-agent review | PASS | Eighteen logs/conclusions, seventeen checkouts, ordered parents, tree and all nine measurement markers verified |
| Final registration, installation and merge receipt | [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41) | Separate exact-content gate for 90 tools: 90 scored + 90 unscored + 3 distinction cases, both text modes, registry parity, 11 excluded live SDK checks and all required Foundation jobs |
| Live provider collection/authorization testing | N/A | Caller-supplied offline observations; no live integration is qualified |
| Comparable live, token, latency or model-utility benchmark | NOT_RUN | Serialization measurements establish none of these comparisons |

The bounds case was subsequently run alone with a verbose reporter to expose its measurement marker after the full-suite reporter suppressed console output. That receipt extraction did not replace the successful complete provider suite.

The candidate installation proves the existing **87-tool** registry and isolated candidate compatibility. Promotion to **90 qualified / 108 imported IDs**, leaving **18 unqualified**, has a separate final registration, installation and merge receipt in [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41). The candidate run above does not claim the result of that later 90-tool gate. Code-agent reviews are not human GitHub approvals.

## Serialization measurements and limitations

The candidate provider and runtime CI receipts match the local measurements below. The root and independent CI reviewer confirmed literal equality of all nine batch measurement markers.

| Local official-client object | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 14,166 |
| Summary MCP response | 7,172 |
| Identical scored structured content | 6,771 |
| Complete unscored structured object, identical in both modes | 2,800 |

| Specified provider fixture | UTF-8 bytes |
| --- | ---: |
| Maximum-cardinality mixed input | 1,996 |
| Dense canonical scored envelope | 10,097 |
| Sparse canonical scored envelope | 10,319 |
| Mixed canonical scored envelope | 10,128 |
| Complete unscored outer object | 6,068 |

`HUGR_NETWORK_ADDRESS_MEMBERSHIP_BOUND` exercises all 12 addresses, 8 CIDRs and 96 pairs in both directions with 48-character aliases. All 20 observations survive. Runtime markers are `HUGR_ALERT_ACCESS_NETWORK_STDIO` and `HUGR_ALERT_ACCESS_NETWORK_UNSCORED`. The unchanged **20,000-byte cap applies to the canonical envelope or complete unscored outer object**, not duplicated full MCP transport. These are specified-fixture measurements, not exhaustive maxima, token savings or latency results.

`hugr/unscored/1` preserves the error flag and first `insufficient_evidence` text block, plus complete structured findings and matching second JSON in both modes. Invalid input gains no synthetic evidence. Runtime admission, timeout and cooperative cancellation behavior remains unchanged.

No ban, threat, compromise, configuration conflict, reachability, effective access or rule-change eligibility is established. No provider call, endpoint probe, credential lookup, file access, persistence, configuration change or remediation occurs. Provider-call absence is **source-review-only**, not network tracing. Live permissions, pagination, retries, rate limits, network timeouts and upstream cancellation remain outside scope. MIT, free and standalone operation is preserved; this record does not claim a public runtime release.
