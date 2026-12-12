# Foundation gates after imported-ID qualification

This is the current acceptance map for the **offline stdio product**. The canonical lifecycle remains [catalog/inventory.json](../catalog/inventory.json); historical batch receipts describe the state at their own commits.

## Accepted offline baseline

The completed batch46 baseline is main commit [`52972f09695f29b118cac45e72d4e06284139d38`](https://github.com/gustavomhss/hugr_mcp/commit/52972f09695f29b118cac45e72d4e06284139d38), tree `dc00b14246dec4931dbe9f505e0fba1e49b0504b`, merged through [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). [Final Foundation run 49007131355](https://github.com/gustavomhss/hugr_mcp/actions/runs/49007131355), attempt 1, passed **18 jobs and 190 steps**, without failed or skipped steps. The tested tree is the merged tree.

That final gate covered 108 scored and 108 unscored installation cases plus three distinction cases, in JSON and Summary modes, from an unrelated working directory with production dependencies only. Provider and runtime suites included Cloudflare **668 tests / 36 files**, runtime **190 / 46**, Vercel **607 / 37** and Sentry **969 / 26**. These are reusable baseline receipts, not results of the distribution work below.

The catalog contains **108 qualified offline implementations**, **128 unimplemented designs**, **one implemented-but-unqualified design** and **23 unresolved historical REFACTOR names**. There are **zero remaining imported candidates** in this offline qualification campaign. The CLI's `importedCandidates` field counts imported IDs still awaiting qualification; zero does not mean an empty inventory.

## Current gate decisions

| Gate | State | Evidence and remaining scope |
| --- | --- | --- |
| F1: independent build, dependency recovery and canonical contracts | **CLOSED for the offline route** | The [provenance record](provenance.md), [protocol migration contract](protocol-migration.md), per-tool migrations and the final baseline above cover the shipped offline adapters. Preserved legacy live handlers are outside this qualification. |
| F2: stdio lifecycle, explicit registry, validated invocation and checkout installation | **CLOSED for the offline route** | [Runtime documentation](../packages/runtime/README.md), official-client compatibility tests and the final clean-install matrix above. Credentials, persistence and network transport are not required by this route. |
| F3: individual qualification of the 108 imported IDs | **CLOSED for offline snapshots** | [Canonical inventory](../catalog/inventory.json), individual `evidence/` records, PR #55 and its final Foundation run. No imported ID remains to promote. |
| F3-P1: standalone distribution artifact | **IMPLEMENTED; artifact acceptance required** | The [distribution contract](distribution.md) defines the archive build and isolated Linux acceptance gate. Accept each artifact only with a matching checker receipt and successful required distribution job. Existing checkout-install evidence does not certify the archive. |
| F3-U1: operational utility against conventional MCP use | **OPEN** | Comparable operator-task evidence is still required. Serialization measurements, contract tests and JSON/Summary parity do not close this gate. |
| Public publication | **NOT PUBLISHED; outside F3-P1** | This block does not publish npm packages, create a public release or promise a native executable. An accepted local archive and a public publication are separate outcomes. |
| Live collection and network transport | **OUTSIDE THE CURRENT QUALIFICATION** | Original handlers and the staged RDS collector remain unqualified and unregistered. Network self-hosting requires its own authentication/isolation review if selected. |
| E1+: new designs | **BLOCKED** | [AGENTS.md](../AGENTS.md) and the [roadmap](roadmap.md) require the applicable F1–F3 gates to close before expansion. Completing packaging alone does not satisfy F3-U1. |

## F3-P1 scope and acceptance

The implementation and its acceptance rules are checked in. Observed local results, the required CI job result and the tested/merged identities belong in the implementation PR receipt. This document does not declare an unobserved build or run successful, and its status does not substitute for those receipts.

The bounded deliverable is a versioned `.tgz` containing the existing offline runtime, explicit registry, canonical catalog and license notices. It must run outside the checkout with Node.js 22.12+ and no runtime package installation or provider credentials. No qualified adapter, legacy handler, findings contract or 20,000-byte canonical-object limit is changed by packaging.

| Acceptance item | Acceptance condition | Required evidence |
| --- | --- | --- |
| Build inputs and archive contents | REQUIRED | Reviewed build script, explicit package contents, bundled dependency/license coverage and a build receipt. |
| Reproducibility and integrity | REQUIRED | Two builds from the same source/dependency inputs produce the same archive hash; archive/receipt checksums are verified. |
| Independent consumption | REQUIRED | Extracted artifact runs in an isolated directory with no checkout or development dependencies available; any additional documented install route is tested separately. |
| Full registered-tool behavior | REQUIRED | Existing 108 scored + 108 unscored + three distinction cases pass in both text modes through the packaged stdio entrypoint, with complete findings and registry parity. |
| Exclusions and failure behavior | REQUIRED | Unqualified names and invalid input stay rejected; no provider credential loading, live SDK dependency, install script or implicit network startup is introduced. |
| Linux CI and integration | REQUIRED | Required distribution job and all existing Foundation lanes pass for the reviewed candidate; the merged tree equals the tested tree. The expected workflow has 19 jobs after adding the distribution lane. |

The acceptance checker must fail on a missing artifact or mismatched receipt. A byte-identical rebuild is evidence of reproducibility for the specified inputs; it does not authenticate an unsigned publisher. Public publication is not a prerequisite for testing this archive.

## F3-U1 evidence boundary

The [qualification workflow](qualification-workflow.md) requires comparable cases and unfavorable results to be recorded. The [evidence template](qualification-record-template.md) separates serialized bytes, logical API calls, evidence outcomes, token counts, end-to-end latency and agent decision accuracy.

Existing offline transport measurements compare JSON and Summary while preserving the same structured evidence. They are useful compatibility and size evidence. The [staged RDS benchmark](../packages/aws-rds/src/tools/tl_db_cost_optimizer/BENCHMARK.md) concerns a different, unregistered collection/report path; it does not qualify the published offline snapshot route or establish general operational utility.

A future utility block must freeze the operator task, equivalent observations, conventional baseline, independent expected outcome and measured dimensions before execution. Input collection/normalization effort and raw-evidence access belong in that comparison. No token or latency claim may be derived from bytes, and no serialization result by itself supports a superiority claim.

## How to use historical records

The batch41–46 sections in the roadmap, README, architecture and evidence records are provenance. References to 90, 93, 96, 99 or 102 registered tools, or to six remaining Cloudflare IDs, describe earlier checkpoints. Use this gate map and the current catalog for present status. Reuse valid prior evidence; reopen a closed gate only for a specific change or demonstrated coverage gap.
