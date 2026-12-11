# stripe_capability_requirement_transition_snapshot — offline qualification record

## Identity and scope

- Catalog ID: `stripe/account_capability_inspector`; MCP name: `stripe_capability_requirement_transition_snapshot`.
- Qualification scope: **offline_snapshot**. The original live handler and its legacy name remain unqualified.
- Exact reviewed candidate: [`1c0f61a4c9a4b4b8604baabbbc13fb103b8a52b2`](https://github.com/gustavomhss/hugr_mcp/commit/1c0f61a4c9a4b4b8604baabbbc13fb103b8a52b2).
- Tested merge reference: `9800ca98e9ab30d049691ce641f9d8d3f4785ef3`, with parents `a5d226634aa30fa9933afb37af4d010fbe6f4fd1` and the reviewed candidate. Its tree `2eb5447dfa18f8a19b12c315870c07c60d2b7e62` equals the candidate tree exactly.
- Operator question: Across two supplied observations of one account, which selected capability statuses and requested flags changed, what requirement memberships changed where comparison is complete, and where do deadlines fall relative to each capture?
- Source: [snapshot.ts](../../packages/stripe/src/tools/tl_account_capability_inspector/snapshot.ts); fixtures: [snapshot.test.ts](../../packages/stripe/src/tools/tl_account_capability_inspector/snapshot.test.ts); complete contract and primary references: [MIGRATION.md](../../packages/stripe/src/tools/tl_account_capability_inspector/MIGRATION.md).

No live Stripe access, readiness or availability assurance, charge-failure causation, requirement ownership, financial impact, future-requirement processing or remediation.

The caller supplies bounded normalized observations and owns the original permissions, alias mapping, provenance and completeness declarations. The implementation loads no credentials, invokes no provider client, reads no files, persists no history and performs no mutation. Its synchronous bounded calculation uses the existing runtime admission, output-size and cooperative cancellation behavior; this record adds no independent cancellation guarantee.

## Analytical and transport semantics

Status, requested state, requirement observations and deadlines are independent. Set additions/removals require two complete lists; otherwise they remain null while observed intersections and supplied aliases are retained. Overlapping categories and capability links are preserved. Deadline arithmetic uses each capture separately and compares only known timestamp pairs. Score is changed divided by comparable known status pairs. Confidence and statusPairCoverageFraction are comparable divided by selected capabilities. Any partial selection, unknown field or noncomplete list degrades the report without changing that status denominator. When no status pair is comparable, full unscored findings still retain independently known request changes, list comparisons and deadline results.

Every supplied analytical observation is retained with deterministic ordering. The migration contract records the exact grammar, limits, arithmetic, missing/empty/partial states and excluded legacy claims. Findings are schema-validated; independent literal fixtures verify their calculations and all decision fields.

Valid observations without a defensible score retain full typed findings through `hugr/unscored/1`: `isError: true`, the original `insufficient_evidence` first text block, complete structured content and an identical second JSON block. JSON and Summary preserve the same entire unscored response. No successful decision is fabricated. Invalid inputs produce sanitized `invalid_arguments`, without echoing supplied details or attaching an analytical payload.

## Candidate validation

[Foundation CI 48830875626](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626) passed **18/18 jobs**. The [provider job 150144764645](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626/job/150144764645) passed **453 tests**, including **32 new analytical cases**. The [runtime job 150144764678](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626/job/150144764678) passed **130 tests**, including four new real-stdio scenarios for this batch.

The [candidate standalone job 150144651083](https://github.com/gustavomhss/hugr_mcp/actions/runs/48830875626/job/150144651083) passed with the preceding **61 scored fixtures, 61 unscored fixtures and three distinction cases**, in both text modes after a production-only frozen install and from an unrelated working directory. All **11** live SDK exclusion checks for the IAM, AWS Security and AWS Security Ext owner packages remained successful.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, relevant typechecks and original regressions | PASS | Complete Foundation run and provider/runtime jobs above |
| Deterministic analysis, boundaries, malformed and missing evidence | PASS | 32 new analytical cases, hand-calculated fixtures and source review |
| Canonical findings and unchanged 20,000-byte payload limit | PASS | Maximum-selection measurements below and publication assertions |
| Official SDK discovery/invocation and scored JSON/Summary parity | PASS | Fixed-clock isolated subprocess fixture with complete expected decisions/findings |
| Complete unscored evidence and identical text/structured fallback | PASS | Full literal records, both text blocks and whole-response equality asserted |
| Sanitized invalid input and candidate/legacy production quarantine | PASS | Four batch stdio scenarios at the candidate head |
| Production-only dependency isolation | PASS | Frozen clean install; 11 owner-relative SDK exclusion checks retained |
| Independent source and integration review | PASS | Reviewers and scope below; no local project execution |
| Live provider permissions, collection or authorized account testing | N/A | No live provider path is invoked or qualified |

Analytical review was performed by `vulnerability_qualification`; adapter, manifest, fixture and stdio review by `ec2_ingress_qualification`; the root independently reviewed all implementations and handoffs. These are agent source reviews, not human GitHub approvals. The scored harness checks all supplied expected fields with `toMatchObject`; exact literal decision/findings assertions also run in the analytical suite. Original imported bodies and tests remain unchanged. Dependency maps, SDK versions and the lockfile are unchanged.

## Serialization measurements

Both large fixtures use six capabilities, 48 memberships in four 12-item lists forming two complete disjoint pairs, all 48 aliases repeated in set deltas, maximum-length aliases and signed timestamp extremes. Other lists are explicitly unavailable and empty. The scored fixture changes all six pairs and retains their six affected aliases.

The scored canonical envelope measured **17,459 bytes**. The separate complete unscored record measured **14,444 bytes**. Both fit the unchanged **20,000-byte** bound without truncation.

| Small synthetic stdio fixture | Serialized UTF-8 bytes |
| --- | ---: |
| Scored response with full JSON text policy | 12558 |
| Scored response with Summary text policy | 6291 |
| Identical scored structured content in either policy | 5926 |
| Unscored structured content, identical in either policy | 2189 |

These are exercised fixture measurements, not exhaustive mathematical maximum proofs, token counts, latency, live-provider performance or decision-quality measurements. Summary compacts duplicate scored text while preserving complete structured evidence. Unscored responses are not compacted. The payload bound applies to the canonical envelope or unscored record, not the entire MCP response containing text and structured copies. `providerCalls: 0` is supported by offline import/source inspection, not instrumented network tracing. No superiority claim follows from byte size.

## Decision and production registration

Accept the bounded offline implementation on the candidate CI and source-review evidence above. Register only the new snapshot name and keep rejecting the original live name. Catalog, explicit registry, production invocation and scored/unscored installation matrices must agree on **64 qualified tools out of 108 IDs**, spanning all 13 provider workspaces; **44 IDs** remain unqualified.

The separate promotion commit and final Linux CI are recorded in [PR #31](https://github.com/gustavomhss/hugr_mcp/pull/31) before merge. That registration gate must pass every Foundation lane and invoke all 64 scored plus 64 unscored fixtures and the three retained distinction cases in both text modes from an unrelated working directory after a production-only frozen install. All 11 SDK exclusion checks remain required. No live provider integration or public distribution release is certified by this record.
