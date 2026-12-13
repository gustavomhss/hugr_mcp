# Foundation gates after imported-ID qualification

This is the current acceptance map for the **offline stdio product**. The canonical lifecycle remains [catalog/inventory.json](../catalog/inventory.json); historical batch receipts describe the state at their own commits.

## Accepted offline baseline

The completed batch46 baseline is main commit [`52972f09695f29b118cac45e72d4e06284139d38`](https://github.com/gustavomhss/hugr_mcp/commit/52972f09695f29b118cac45e72d4e06284139d38), tree `dc00b14246dec4931dbe9f505e0fba1e49b0504b`, merged through [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55). [Final Foundation run 49007131355](https://github.com/gustavomhss/hugr_mcp/actions/runs/49007131355), attempt 1, passed **18 jobs and 190 steps**, without failed or skipped steps. The tested tree is the merged tree.

That final gate covered 108 scored and 108 unscored installation cases plus three distinction cases, in JSON and Summary modes, from an unrelated working directory with production dependencies only. Provider and runtime suites included Cloudflare **668 tests / 36 files**, runtime **190 / 46**, Vercel **607 / 37** and Sentry **969 / 26**. These are reusable baseline receipts, not results of the distribution work below.

The current catalog contains **108 qualified offline implementations**, **128 historical design ideas without an identified implementation on main**, **one broader implemented-but-unqualified design linked to an existing imported ID**, **22 unresolved historical REFACTOR names** and **one resolved rename**. The broader design is not an extra tool. There are **zero remaining imported candidates** in this offline qualification campaign. The CLI's `importedCandidates` field counts imported IDs still awaiting qualification; zero does not mean an empty inventory. The [project inventory reconciliation](inventory-status.md) separately tracks the development consolidated in PR #52; its 76 partial pilots and 32 documentary reviews cover the same imported IDs without changing their production qualification.

## Current gate decisions

| Gate | State | Evidence and remaining scope |
| --- | --- | --- |
| F1: independent build, dependency recovery and canonical contracts | **CLOSED for the offline route** | The [provenance record](provenance.md), [protocol migration contract](protocol-migration.md), per-tool migrations and the final baseline above cover the shipped offline adapters. Preserved legacy live handlers are outside this qualification. |
| F2: stdio lifecycle, explicit registry, validated invocation and checkout installation | **CLOSED for the offline route** | [Runtime documentation](../packages/runtime/README.md), official-client compatibility tests and the final clean-install matrix above. Credentials, persistence and network transport are not required by this route. |
| F3: individual qualification of the 108 imported IDs | **CLOSED for offline snapshots** | [Canonical inventory](../catalog/inventory.json), individual `evidence/` records, PR #55 and its final Foundation run. No imported ID remains to promote. |
| F3-P1: standalone distribution artifact | **CLOSED for the accepted archive** | [PR #56](https://github.com/gustavomhss/hugr_mcp/pull/56) and [Foundation 49019979152](https://github.com/gustavomhss/hugr_mcp/actions/runs/49019979152) accepted the archive described below. Future artifacts still require a matching checker receipt and successful required distribution job under the [distribution contract](distribution.md). |
| F3-U1: operational utility against conventional MCP use | **CLOSED for representative measurement; no general superiority claim** | [Utility48 results](../benchmarks/utility48/RESULTS.md) and [independent review](../benchmarks/utility48/results/REVIEW.md) retain seven paired tasks with acquisition and preparation included. Both arms answered all seven correctly; HuGR had higher recorded costs. This measures three snapshots and a control, not utility of every registered tool. |
| Public publication | **v0.1.0 OFFLINE PREVIEW; separate from F3-P1** | The [GitHub release](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0) provides the accepted archive, checksums and receipts. The [publication contract](publication.md) binds its source commit, green main Foundation run and exact assets. This release does not publish npm packages, qualify live collection or supply a native executable. |
| Experimental decision distribution | **SEPARATE CI ARTIFACT; no promotion** | The [experimental archive contract](experimental-distribution.md) packages the existing launcher for 108 questions without consumer checkout dependencies: 38 original analyses and 70 fixed questions. Its required Linux lane checks the extracted artifact against retained cases and simulated collection/replay. Accept only a matching archive/receipt from a green reviewed run; this does not update the offline release or qualify live providers. |
| Live collection and network transport | **OUTSIDE THE CURRENT QUALIFICATION** | Original handlers and the staged RDS collector remain unqualified and unregistered. Network self-hosting requires its own authentication/isolation review if selected. |
| E1+: new designs | **ELIGIBLE FOR SEPARATE SELECTION** | The offline foundation prerequisites have evidence. No new design is selected by this block. Each design still requires its own useful operator question, source/preparation accounting and individual qualification under the [tool standard](tool-standard.md). The negative representative utility result is not blanket operational approval of the 108 tools. |

## Runtime and pilot integration in PR #52

[PR #52](https://github.com/gustavomhss/hugr_mcp/pull/52) consolidates the work from component PRs #43, #44, #45, #46, #48, #49, #51 and #53 with the existing main. It records the final reviewed revision, required Linux CI and merge outcome. The component PRs are provenance for this combined delivery, not additional tool sets.

- The production runtime retains 108 offline registrations. Provider/name-list previews, repeatable exact-name selection, conservative output-schema factoring and optional compiled checkout startup share that registry. Full findings and the canonical 20,000-byte limit remain intact.
- Read pilots, the RDS evidence candidate, the incident-window candidate and delivery experiments remain outside the production registry and standalone archive. The RDS `connected` lifecycle is explicitly `candidate` and independent of its qualified offline snapshot.
- Synthetic delivery comparisons preserve both favorable and unfavorable results. They do not replace the historical Utility48 study or establish live-provider behavior, model token savings or operational superiority.

Closing this integration does not select a new historical design or publish a public release. Any promotion of a collection path still needs its own operator question, source configuration, evidence, utility assessment and qualification decision.

## PagerDuty connected observation candidate

The [PagerDuty grouping session](pagerduty-grouping-session.md) binds one authorized service and retains the accepted projections of bounded HTTP reads. Its additive [successful observation contract](observation-result.md) provides an unscored report through an isolated candidate map using the existing runtime. The [candidate evidence](../evidence/pagerduty/service_grouping_observation.md) covers strict source/answer validation, independent literal expectations, the official MCP client and a production-dependency installation gate.

The full canonical report is either published within 20,000 UTF-8 bytes or rejected with `payload_too_large`; evidence is never trimmed to fit. The original session retains its six-MiB result bound. JSON and Summary modes retain the same complete findings. The 108 production descriptors, catalog lifecycle, CLI and public archive remain unchanged. This is a candidate under an existing imported ID, not tool 109 or a new historical design.

Authorized account validation, utility measurement for the selected REST/host contract and production adoption remain open. Catalog `connected` metadata still accepts only `hugr/1`, so adopting the observation version requires an explicit reviewed change. Neither the isolated installation gate nor the offline foundation receipt certifies that future promotion.

The [local capture command](pagerduty-live-capture.md) prepares one authorized execution and records the actual MCP result without making acceptance or utility claims. Its host/runner and installation are tested with synthetic sources; no authorized account was available for this delivery, so live acceptance is `NOT_RUN`. The [utility applicability review](../evidence/agent-utility/pagerduty-current-contract-review.md) explains why older model gains cannot be transferred to the current host-bound REST contract. No new model campaign or catalog-promotion block is selected by that preparation.

## Operational decision candidates in PR #65

[PR #65](https://github.com/gustavomhss/hugr_mcp/pull/65) integrates an experimental checkout launcher for 38 existing imported IDs. Its [local examples](../evidence/operational-decisions/README.md) and [provider guide](../packages/runtime/providers/README.md) define the operator questions, scoped inputs and remaining independent records. The explicit production registry, canonical catalog, legacy handlers and public archive retain their accepted offline boundary.

- A host can bind local exports, collect a bounded provider selection at startup, collect once, or replay a retained encrypted batch. Fixed query arguments can be supplied by the host and are then omitted from the client input schema and rejected in client calls.
- The [additional 70 questions](../packages/runtime/providers/README.md#fixed-questions), integrated in [PR #67](https://github.com/gustavomhss/hugr_mcp/pull/67), use the same optional launcher and encrypted replay. They are included in the separate experimental archive and remain outside the qualified registry, offline release and live acceptance gates.
- All 38 decisions from PR #65 support optional retained-batch replay. Within that set, 21 support independent evidence imports and 13 support comparison checkpoints. These overlapping capabilities do not add tool IDs. The [history contract](../packages/runtime/providers/history.md) defines scope, private storage, atomic replacement, age limits and the absence of current provider-authorization checks during offline replay.
- The Linux installation gate exercises the actual isolated launcher, production dependencies, synthetic provider responses, local examples, imports and histories. Fixtures and expected results come from the implementation authors. The PR binds the exact reviewed revision and successful integration receipt; historical checks do not certify a later revision.
- Live account compatibility, independently measured operator effort and production qualification remain open. The retained model comparisons in PR #60 concern different frozen inputs and do not qualify this collection path. No pending historical design or new model campaign is selected by this integration.

## F3-P1 scope and acceptance

The [experimental archive](experimental-distribution.md) is a later, separate installation path for the 38 original analyses and 70 fixed questions above. Its portable launcher shares their execution module; its own build and acceptance receipts are uploaded under `hugr-mcp-experimental-<commit>`. The build does not broaden F3-P1's qualified-source allowlist or register experimental names in the offline product. The original source launcher remains supported. No new historical design or model measurement is selected by this packaging block.

The accepted implementation merged as main commit `613e82816b7db87e6eec9dc2fb06b137d07539e0`, tree `c048dc6efcfd942c71e1a7156289e869e6f87075`, through [PR #56](https://github.com/gustavomhss/hugr_mcp/pull/56). [Foundation 49019979152](https://github.com/gustavomhss/hugr_mcp/actions/runs/49019979152), attempt 1, passed **19 jobs and 202 steps**, without failed or skipped steps, on that same tree. Its isolated archive matrix passed 108 scored and 108 unscored cases plus three distinction cases in both text modes. The accepted `hugr-mcp-0.1.0.tgz` is 387,197 bytes with SHA-256 `78bb0e558550a700f9304001f1461d43c42ee16829c9a9cb3e40c40faa00b744`; Linux Node 22/npm 10 and local Node 24/npm 11 produced the same archive hash. The [CI artifact](https://github.com/gustavomhss/hugr_mcp/actions/runs/49019979152/artifacts/16636715433) includes its build and acceptance receipts. This is artifact acceptance, not public publication or live-provider qualification.

The bounded deliverable is a versioned `.tgz` containing the existing offline runtime, explicit registry, canonical catalog and license notices. It must run outside the checkout with Node.js 22.12+ and no runtime package installation or provider credentials. No qualified adapter, legacy handler, findings contract or 20,000-byte canonical-object limit is changed by packaging.

| Acceptance item | Acceptance condition | Required evidence |
| --- | --- | --- |
| Build inputs and archive contents | REQUIRED | Reviewed build script, explicit package contents, bundled dependency/license coverage and a build receipt. |
| Reproducibility and integrity | REQUIRED | Two builds from the same source/dependency inputs produce the same archive hash; archive/receipt checksums are verified. |
| Independent consumption | REQUIRED | Extracted artifact runs in an isolated directory with no checkout or development dependencies available; any additional documented install route is tested separately. |
| Full registered-tool behavior | REQUIRED | Existing 108 scored + 108 unscored + three distinction cases pass in both text modes through the packaged stdio entrypoint, with complete findings and registry parity. |
| Exclusions and failure behavior | REQUIRED | Unqualified names and invalid input stay rejected; no provider credential loading, live SDK dependency, install script or implicit network startup is introduced. |
| Linux CI and integration | REQUIRED | Required distribution job and all other Foundation lanes pass for the reviewed candidate; the merged tree equals the tested tree. The aggregate also requires the separate historical utility replay lane. |

The acceptance checker must fail on a missing artifact or mismatched receipt. A byte-identical rebuild is evidence of reproducibility for the specified inputs; it does not authenticate an unsigned publisher. Public publication is not a prerequisite for testing this archive.

## F3-U1 evidence boundary

The [qualification workflow](qualification-workflow.md) requires comparable cases and unfavorable results to be recorded. The [evidence template](qualification-record-template.md) separates serialized bytes, logical API calls, evidence outcomes, token counts, end-to-end latency and agent decision accuracy.

Existing offline transport measurements compare JSON and Summary while preserving the same structured evidence. They are useful compatibility and size evidence. The [staged RDS benchmark](../packages/aws-rds/src/tools/tl_db_cost_optimizer/BENCHMARK.md) concerns a different, unregistered collection/report path; it does not qualify the published offline snapshot route or establish general operational utility.

Utility48 froze the operator tasks, equivalent observations, conventional baseline, independent expected outcomes, consumer instructions and measured dimensions before fourteen fresh consumer sessions. Its 22 frozen study inputs and exact measured product are bound by [the manifest](../benchmarks/utility48/freeze.json). Both arms used the same sources and optional calculation facility; the HuGR arm had to prepare its own snapshot arguments. All fourteen answers matched the frozen rubrics. Four consumers invoked snapshots and three HuGR consumers answered directly from sources. No consumer invoked the unscored product route in this sample; prior contract evidence for that route remains separate.

The seven fresh-session comparisons had equal correctness and higher HuGR costs in the observed dimensions. The four executed-snapshot cases also had higher recorded analytical JSON volume after excluding discovery. Tokens, model cost and end-to-end latency were not measured. This valid negative result closes the bounded measurement requirement without establishing a universal benefit or changing individual qualification states. The small synthetic sample, already aggregated payment sources, one observation per arm and instruction-based context isolation limit its generalization.

The required Linux utility lane verifies retained evidence and replays the exact historical package kept as a [benchmark fixture](../benchmarks/utility48/product/README.md). It does not demand that future product archives retain this study's hash or pretend that historical utility measurements certify a changed runtime. The current product's distribution and contract gates remain required separately. The implementation PR binds the observed CI outcome to the reviewed and merged trees.

## How to use historical records

The batch41–46 sections in the roadmap, README, architecture and evidence records are provenance. References to 90, 93, 96, 99 or 102 registered tools, or to six remaining Cloudflare IDs, describe earlier checkpoints. Use this gate map and the current catalog for present status. Reuse valid prior evidence; reopen a closed gate only for a specific change or demonstrated coverage gap.
