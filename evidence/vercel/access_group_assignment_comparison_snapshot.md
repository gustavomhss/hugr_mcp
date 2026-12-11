# Access-group assignment comparison — offline qualification

- Catalog ID: `vercel/access_group_restructure_audit`.
- Explicit MCP name: `vercel_access_group_assignment_comparison_snapshot`.
- Scope: `offline_snapshot`; the original live implementation remains unqualified.
- Strict input/findings and analyzer: [snapshot.ts](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/vercel/src/tools/tl_access_group_restructure_audit/snapshot.ts).
- Complete operator contract and migration boundary: [MIGRATION.md](https://github.com/gustavomhss/hugr_mcp/blob/ae6ff680e2784f3943b2546e9abe62f5ed962012/packages/vercel/src/tools/tl_access_group_restructure_audit/MIGRATION.md).

## Operator question and bounds

Which supplied member and project assignments differ between two access groups in one team, and which comparisons remain inconclusive because the counterpart collection or role label is unknown?

The strict input accepts one scope alias and capture time, distinct source/target group aliases, the fixed same-team basis and four separately declared complete/partial/unavailable collections: source members, source projects, target members and target projects. Each collection accepts at most eight unique aliases with nullable role labels, producing at most 32 union comparisons across the two assignment kinds. Aliases use at most 48 ASCII characters. An unavailable collection cannot carry rows. If a group has more than eight assignments of one kind, a truncated selection must be marked partial.

## Evidence and decision semantics

A missing alias is absent only from a declared complete counterpart collection. Known pairs remain comparable in partial collections. Paired null role labels remain inconclusive; known absence can establish a set difference even when the present row has an unknown role. Role labels are compared for exact equality without hierarchy. Members and projects have separate namespaces. The score is different-role, source-only and target-only rows divided by comparable union rows. Confidence is comparable rows divided by the observed union, not a coverage estimate of unseen assignments. Full source/target observations, ordered comparison witnesses, counts and ratios are revalidated together.

When the observed union has no comparable rows, all source and target collections and inconclusive witnesses remain in the unscored findings. A wholly empty union has null coverage; a nonempty all-inconclusive union has zero coverage. Incomplete or unavailable lists never become evidence of absence.

The runtime adapter opts in to `hugr/unscored/1`. Unscorable valid observations retain `isError: true`, the exact first text block `{"error":"insufficient_evidence"}` and the full typed findings in structured content and a second JSON text block. JSON and Summary preserve this evidence identically. Malformed input remains `invalid_arguments` and is not echoed or converted to unscored evidence.

The unchanged canonical 20,000-byte publication boundary fails explicitly instead of deleting rows or witnesses. These are bounded synchronous analyses using the existing runtime admission, timeout and cooperative-cancellation behavior; this batch introduces no new cancellation guarantee.

## Candidate validation and independent review

The exact candidate is [`ae6ff680e2784f3943b2546e9abe62f5ed962012`](https://github.com/gustavomhss/hugr_mcp/commit/ae6ff680e2784f3943b2546e9abe62f5ed962012), based on `7ec0c547adc272bd3c70373aa20a660765bcf355`. Its published tree `bede5214b56e23aa46d2e0139dbaada270eecc4e` equals the independently reviewed local tree. Linux CI tested merge `5d1f45150c26772dce5cd93483c3220290467f3e`, whose two parents are that base and candidate and whose tree is identical.

[Candidate Foundation CI 48874897560](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560): **PASS, 18/18 jobs, first attempt**. The observed qualification environment is Ubuntu 26.04 and Node 22.23.5. No rerun was required.

- [Provider job 150301066412](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066412): typecheck and **394/394 tests across 30 files PASS**, including **15 new analytical cases**. Original regressions remain intact.
- [Runtime job 150301066301](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150301066301): typecheck and **142/142 tests across 34 files PASS**. Four new official-client tests exercise exact candidate discovery, full expected findings, JSON/Summary parity, full unscored evidence, strict invalid-input rejection and production quarantine. Discovery activates the SDK output-schema validation.
- [Clean production-install job 150300876399](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150300876399): **68 scored + 68 unscored fixtures + 3 distinction cases**, both modes, unrelated cwd, production dependencies only and 11 excluded live SDK clients. This is the previous 68-tool production baseline; it is not evidence of registering the three additions.
- [Aggregate gate 150302534768](https://github.com/gustavomhss/hugr_mcp/actions/runs/48874897560/job/150302534768): all required lanes succeeded.

Separate implementation and review agents cross-reviewed all three provider analyzers and the candidate adapters, literal fixtures and complete source diff. No blocking findings remained. The reviewer of this provider was distinct from its implementer. The independently audited candidate tree changes 17 files only; imported live handlers, schemas, metadata, original tests, dependency versions, lockfile and CI workflow are unchanged.

The final catalog/registry promotion and separate final installation gate are recorded in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35). Candidate success does not substitute for that gate.

## Serialization measurements

The same checked-in synthetic observations are invoked through the official MCP client and actual stdio transport in JSON and Summary modes. Full expected findings are handwritten literals in `packages/runtime/test/finding-automation-access-group-cases.mjs`; no analyzer generates the expected values. Full MCP response size includes text/structured duplication; structured bytes measure one canonical record.

| Measurement | UTF-8 bytes |
| --- | ---: |
| Full JSON MCP response | 11,752 |
| Summary MCP response | 5,983 |
| Identical scored structured content | 5,588 |
| Identical unscored structured content in both modes | 976 |

The fixtures with eight rows per collection, 32 union rows and 48-character aliases measured 18,668 bytes for the complete scored envelope; one-partial-collection and partial scenarios measured 18,560 and 17,052 bytes. The complete unscored outer record measured 13,627 bytes.

These are measurements of specified fixtures, not an exhaustive mathematical maximum for every accepted input. All tested rows and evidence are retained. Source review supports the absence of provider calls; the printed `providerCalls: 0` field is a label, not instrumented network tracing. There is no measured token, latency, model-utility or superiority claim.

## Scope decision and limits

The original live collector fetches source membership/project lists and target group metadata; it does not supply the target lists required by this comparison. Separately supplied target observations are additional offline evidence. No live Vercel collection, effective permission, role hierarchy, inheritance, exposure, migration readiness/completeness or operational outcome is established. Symmetric set differences are not migration or removal instructions.

This is read-only local analysis of caller-supplied observations. It performs no provider request, credential lookup, file read, discovery, persistence or mutation and introduces no dependency. MIT, free, standalone and self-hosted operation is preserved. Aliases and completeness are caller assertions; syntax alone does not verify anonymization, authorization or provenance. Provider paging, permissions, denial, rate limits, retries and network timeouts remain outside this offline qualification.

Final registration is separate from this candidate record. The exact registration head, final run and green-merge result are maintained in [PR #35](https://github.com/gustavomhss/hugr_mcp/pull/35), alongside the recovery chain `recsesh2 / ronauo22 / hugr_mcp2`.
