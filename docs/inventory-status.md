# Inventory and integrated development

The [canonical inventory](../catalog/inventory.json) describes lifecycle and registration. This view also records development consolidated in [PR #52](https://github.com/gustavomhss/hugr_mcp/pull/52), without treating experimental code as qualified tools. The initial reconciliation on **2026-12-12** started from main [`42ec60ed8811295cdb1f6b020f2159ffeb237fc2`](https://github.com/gustavomhss/hugr_mcp/commit/42ec60ed8811295cdb1f6b020f2159ffeb237fc2); [PR #59](https://github.com/gustavomhss/hugr_mcp/pull/59) resolved the historical webhook rename. The earlier branch and CI observations below are preserved as provenance.

## What is integrated

| Dimension | Count | Meaning |
| --- | ---: | --- |
| Imported tool IDs and directories | 108 | The actual `packages/*/src/tools/tl_*` directories match the catalog exactly; no extra or missing directory was found. |
| Qualified offline registrations | 108 | Forty explicitly imported factories contain 108 unique registered IDs, matching those directories and their evidence files. |
| Imported IDs awaiting offline qualification | 0 | The imported-ID campaign is complete. This does not qualify original live handlers. |
| Unimplemented historical design ideas | 128 | Names and provider mixes retained from triage. These are not 128 complete implementation specifications. |
| Historical design with an existing implementation | 1 | `webhook_delivery_lag_vs_edge`; its broader behavior remains unqualified. This overlaps an imported ID, rather than adding a 109th shipped tool. |
| Unresolved historical REFACTOR names | 22 | This reconciliation resolves one proven rename from the 23 recorded at the base commit; see the [rename evidence](../evidence/inventory/webhook-health-rename.md). |

These dimensions must not be summed into a tool total. In particular, `stripe/webhook_delivery_lag_vs_edge` is already one of the 108 imported IDs. Its qualified implementation is the narrower `stripe_delivery_duration_distribution_snapshot`. That offline duration-band contract does not qualify the historical endpoint/backlog/edge-attribution design. See its [migration boundary](../packages/stripe/src/tools/tl_webhook_delivery_lag_vs_edge/MIGRATION.md).

The [unbuilt-design record](../designs/UNBUILT.md) explicitly preserves names and provider mixes, not full protocol specifications. `designed` records that historical triage state. Any implementation decision still needs source, scope and contract reconstruction under the [tool standard](tool-standard.md).

## Historical-design expansion (staged, not qualified)

See the [expansion candidate register](expansion-candidates.md) for the two isolated implementations within the historical ideas. The canonical inventory and its 128 design-only entries remain unchanged; the table above describes canonical lifecycle rather than a count of every staged source module.

## Development consolidated in PR #52

Nine draft PRs were open at the initial inspection. PR #52 consolidates their related work, including the main changes through PR #59. The eight component PRs can be closed as incorporated after the combined integration passes review and merges; this is not a claim that each component PR was merged separately. The [integration PR](https://github.com/gustavomhss/hugr_mcp/pull/52) records its current acceptance and merge state.

| Workstream | PRs | Observed scope |
| --- | --- | --- |
| Operator questions, source reads and utility pilots | [#43](https://github.com/gustavomhss/hugr_mcp/pull/43), [#45](https://github.com/gustavomhss/hugr_mcp/pull/45) | Legacy characterization, partial read variants and synthetic comparisons for existing imported IDs. |
| Connected lifecycle and scoped discovery | [#44](https://github.com/gustavomhss/hugr_mcp/pull/44) | Separate connected-variant metadata, optional provider/name selection and catalog previews. |
| Additional isolated composites | [#46](https://github.com/gustavomhss/hugr_mcp/pull/46), [#48](https://github.com/gustavomhss/hugr_mcp/pull/48) | RDS unscored evidence and incident-window comparison. Neither is a production registration. |
| Result and discovery presentation | [#49](https://github.com/gustavomhss/hugr_mcp/pull/49), [#51](https://github.com/gustavomhss/hugr_mcp/pull/51) | Selected summary observations, output-schema factoring and repeated-discovery validator reuse. |
| Optional compiled checkout startup | [#53](https://github.com/gustavomhss/hugr_mcp/pull/53) | A locally generated, freshness-checked compiled launcher with external runtime dependencies. |
| Combined integration | [#52](https://github.com/gustavomhss/hugr_mcp/pull/52) | Integrates the pilot campaign and the related lifecycle, discovery, presentation and startup changes. |

At the inspected head, the [completion record](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/evidence/agent-utility/completion/README.md) accounts for **47 earlier partial pilots, 29 additional local synthetic pilots and 32 documentary scope reviews** across the same 108 imported IDs. Thus the campaign reports **76 partial pilots and 32 scope reviews**, not 76 additional shipped tools or completed pending designs. Its [coverage check](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/packages/runtime/test/utility/completion/runner.test.ts) reconciles seven earlier individual IDs, forty earlier grouped targets and the final 61 assignments. The [final test-only target list](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/packages/runtime/test/utility/completion/targets.ts) contains 29 distinct executable targets; the 32 documentary reviews are not exposed there.

The production `qualified.ts` file is byte-identical in the inspected main, #45 and #52, with Git blob `3023c52a5e2730daa7d8099f1e46c13fe6366606`. The integration retains 108 qualified offline IDs, the same 128 design ideas and the same broader webhook design. Its additional `connected` field marks the RDS reader as a **candidate**, not a qualified registration. The integration also retains PR #59's correction to 22 unresolved historical names and one resolved rename. No pilot, incident-window composite or connected collector is added to the production registry or standalone archive.

Component heads #43, #45, #46 and #53 are ancestors of the combined integration. The feature parents of #44, #48, #49 and #51 are also ancestors; their divergent tips only merge an earlier main and reconcile the Sentry deploy-report test. That reconciliation is present in the combined revision, including the complete row assertions in both input orders. The components therefore contain no identified implementation left outside #52.

## Experimental operational decisions

[PR #65](https://github.com/gustavomhss/hugr_mcp/pull/65) adds a separate checkout launcher for **38 IDs already in the 108-entry catalog**. Its [decision examples](../evidence/operational-decisions/README.md) and [provider guides](../packages/runtime/providers/README.md) describe the implemented questions and collection limits. The candidate map remains outside `qualified.ts`, the default CLI and the qualified offline archive; catalog lifecycle entries are unchanged.

The later [experimental CI archive](experimental-distribution.md) packages the same launcher, including the 38 original analyses and the 70 fixed questions from [PR #67](https://github.com/gustavomhss/hugr_mcp/pull/67), for execution without the checkout or its dependencies. It has a separate package name and extracted-artifact gate. It does not add tools, implement historical designs, change qualification metadata or update the public offline release.

The host can bind local records, collect scoped provider observations, or query a saved encrypted batch offline. All 38 support optional batch replay; 21 support independent evidence imports, and 13 of those support comparison checkpoints. These capabilities overlap and must not be added to one another or to the qualified-tool count. Synthetic official-client and provider checks do not establish live compatibility, independent accuracy or comparative operator effort.

The [fixed questions](../packages/runtime/providers/README.md#fixed-questions) cover the other 70 inventory IDs in this checkout. The first 38 examples and the additional 70 are disjoint. The operator runner compares their union with the canonical inventory and exercises retrieval through the official client. The 70 include 10 direct, 30 hybrid and 30 local examples. This is a description of synthetic test inputs, with no additional registrations or live qualification.

PR #60 separately retains and replays two historical model studies. Its 48-trial and 18-trial receipts are evidence for their frozen tasks, not additional tools or qualification of PR #65's current provider path. The [foundation gate map](foundation-gates.md) keeps these experimental integrations separate from the accepted offline product.

## Historical inspection and CI observations

| PR | Inspected head | Observed current-head Foundation run |
| --- | --- | --- |
| #45 | `085ca467aa6489d01587d0320a7c79ee6f572eb5` | [49039732743](https://github.com/gustavomhss/hugr_mcp/actions/runs/49039732743), run 317: success, 20/20 jobs. |
| #52 | `898fd2533b8e4019dd8cdc8414e1b5c48278ae70` | [49039859694](https://github.com/gustavomhss/hugr_mcp/actions/runs/49039859694), run 318: success, 20/20 jobs. |

Both were draft and unmerged at inspection, based on main `42ec60e`. The #52 head has parents `050a8f2a43976671fd26f0aa6eb684623f6e837b` and the inspected #45 head, establishing that #52 already integrates that current pilot work. Its history and files also contain the earlier component work. Adding the PRs' counts together would double-count it.

These are observations for the pinned heads, not results for later revisions or individual qualification. The subsequent integration incorporates main `358a86e` and preserves both historical rename checks and connected-variant validation. Its initial Foundation run [49043247441](https://github.com/gustavomhss/hugr_mcp/actions/runs/49043247441) failed one legacy Sentry test because an incident ID matched a substring in the report's duration. Commit [`88a0e42`](https://github.com/gustavomhss/hugr_mcp/commit/88a0e42ed90760ad86c6a44406780094962972ec) fixes the test by retaining that exact clock collision and asserting complete incident rows and both sort keys. Product code is unchanged. Final acceptance belongs to the reviewed revision and successful CI recorded in [PR #52](https://github.com/gustavomhss/hugr_mcp/pull/52), not this earlier failed run.

## Reconciled overlap

- **#44 and merged #58:** both address scoped discovery. #44 supplies `--provider`, a comma-separated `--tools` selection and catalog previews; #58 supplies repeatable exact `--tool` startup selection with an unchanged global `--catalog`. The combined CLI validates the complete registry before selecting. Each form uses the same selected set for discovery and invocation, and mixed forms are rejected. Source, compiled and archived launchers exercise these paths through the official client.
- **#53 and merged #56:** #53 builds an optional compiled route within a trusted checkout, checks freshness and retains external SDK/Zod dependencies. #56 provides an extractable bundled archive requiring Node only. Their installation boundaries remain distinct. The integration verifies source/compiled parity, refuses stale builds and independently checks the packaged route.

## Why the integrated count stayed at 108

| Merged PR | Change to the integrated product | Effect on tool/design counts |
| --- | --- | --- |
| [#55](https://github.com/gustavomhss/hugr_mcp/pull/55) | Qualified the final six imported Cloudflare IDs. | Qualified offline count rose from 102 to 108; total imported IDs remained 108. Design entries were unchanged. |
| [#56](https://github.com/gustavomhss/hugr_mcp/pull/56) | Built and accepted the standalone archive. | Catalog and qualified registry unchanged. |
| [#57](https://github.com/gustavomhss/hugr_mcp/pull/57) | Retained the representative utility comparison, including its negative results. | Catalog and qualified registry unchanged. |
| [#58](https://github.com/gustavomhss/hugr_mcp/pull/58) | Added explicit tool selection at startup. | Catalog and qualified registry unchanged. |
| [#59](https://github.com/gustavomhss/hugr_mcp/pull/59) | Resolved one documented historical rename. | Unresolved names fell from 23 to 22; qualified tools and design entries were unchanged. |

The 108 integrated registrations were therefore current. A project-status summary limited to those registrations omitted substantial development, and the historical unresolved-name list contained a provable stale entry. PR #52 incorporates the existing development without promoting its pilots or changing these qualification counts. Keep qualification, experimental implementation, historical ideas and resolved historical names separate when selecting further work.
