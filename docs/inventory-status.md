# Inventory status and work in progress

Reconciled on **2026-12-12**, starting from main [`42ec60ed8811295cdb1f6b020f2159ffeb237fc2`](https://github.com/gustavomhss/hugr_mcp/commit/42ec60ed8811295cdb1f6b020f2159ffeb237fc2). The [canonical inventory](../catalog/inventory.json) describes lifecycle and registration. It is not a complete list of work in open pull requests.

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

## Work omitted by a main-only summary

Nine draft PRs were open when this reconciliation was made. They form a related workstream with a combined integration PR; they are not nine independent sets of new tools.

| Workstream | PRs | Observed scope |
| --- | --- | --- |
| Operator questions, source reads and utility pilots | [#43](https://github.com/gustavomhss/hugr_mcp/pull/43), [#45](https://github.com/gustavomhss/hugr_mcp/pull/45) | Legacy characterization, partial read variants and synthetic comparisons for existing imported IDs. |
| Connected lifecycle and scoped discovery | [#44](https://github.com/gustavomhss/hugr_mcp/pull/44) | Separate connected-variant metadata, optional provider/name selection and catalog previews. |
| Additional isolated composites | [#46](https://github.com/gustavomhss/hugr_mcp/pull/46), [#48](https://github.com/gustavomhss/hugr_mcp/pull/48) | RDS unscored evidence and incident-window comparison. Neither is a production registration. |
| Result and discovery presentation | [#49](https://github.com/gustavomhss/hugr_mcp/pull/49), [#51](https://github.com/gustavomhss/hugr_mcp/pull/51) | Selected summary observations, output-schema factoring and repeated-discovery validator reuse. |
| Optional compiled checkout startup | [#53](https://github.com/gustavomhss/hugr_mcp/pull/53) | A locally generated, freshness-checked compiled launcher with external runtime dependencies. |
| Combined integration | [#52](https://github.com/gustavomhss/hugr_mcp/pull/52) | Integrates the pilot campaign and the related lifecycle, discovery, presentation and startup changes. |

At the inspected head, the [completion record](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/evidence/agent-utility/completion/README.md) accounts for **47 earlier partial pilots, 29 additional local synthetic pilots and 32 documentary scope reviews** across the same 108 imported IDs. Thus the campaign reports **76 partial pilots and 32 scope reviews**, not 76 additional shipped tools or completed pending designs. Its [coverage check](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/packages/runtime/test/utility/completion/runner.test.ts) reconciles seven earlier individual IDs, forty earlier grouped targets and the final 61 assignments. The [final test-only target list](https://github.com/gustavomhss/hugr_mcp/blob/085ca467aa6489d01587d0320a7c79ee6f572eb5/packages/runtime/test/utility/completion/targets.ts) contains 29 distinct executable targets; the 32 documentary reviews are not exposed there.

The production `qualified.ts` file is byte-identical in the inspected main, #45 and #52, with Git blob `3023c52a5e2730daa7d8099f1e46c13fe6366606`. The #52 catalog still records 108 qualified offline IDs, the same 128 design ideas and the same broader webhook design. Its additional `connected` field marks the RDS reader as a **candidate**, not a qualified registration. That branch still had 23 unresolved historical names before the separate rename correction recorded here.

## Pinned integration and CI observations

| PR | Inspected head | Observed current-head Foundation run |
| --- | --- | --- |
| #45 | `085ca467aa6489d01587d0320a7c79ee6f572eb5` | [49039732743](https://github.com/gustavomhss/hugr_mcp/actions/runs/49039732743), run 317: success, 20/20 jobs. |
| #52 | `898fd2533b8e4019dd8cdc8414e1b5c48278ae70` | [49039859694](https://github.com/gustavomhss/hugr_mcp/actions/runs/49039859694), run 318: success, 20/20 jobs. |

Both were draft and unmerged at inspection, based on main `42ec60e`. The #52 head has parents `050a8f2a43976671fd26f0aa6eb684623f6e837b` and the inspected #45 head, establishing that #52 already integrates that current pilot work. Its history and files also contain the earlier component work. Adding the PRs' counts together would double-count it.

These are observations for the pinned heads, not promises about later revisions or individual qualification. The PR links show their live state. This reconciliation neither reruns their checks nor approves or merges their changes.

## Overlap that needs integration review

- **#44 and merged #58:** both address scoped discovery. #44 supplies `--provider`, a comma-separated `--tools` selection and catalog previews; #58 supplies repeatable exact `--tool` startup selection with an unchanged global `--catalog`. The inspected #52 CLI already carries the repeatable `--tool` path alongside the older filters. Their combined validation and semantics must be reconciled; this is not untouched work to implement again.
- **#53 and merged #56:** both address startup/distribution friction. #53 builds an optional compiled route within a trusted checkout, checks freshness and retains external SDK/Zod dependencies. #56 provides an extractable bundled archive requiring Node only. Their installation boundaries and evidence remain distinct, and #52 already contains integration work for both.

## Why the integrated count stayed at 108

| Merged PR | Change to the integrated product | Effect on tool/design counts |
| --- | --- | --- |
| [#55](https://github.com/gustavomhss/hugr_mcp/pull/55) | Qualified the final six imported Cloudflare IDs. | Qualified offline count rose from 102 to 108; total imported IDs remained 108. Design entries were unchanged. |
| [#56](https://github.com/gustavomhss/hugr_mcp/pull/56) | Built and accepted the standalone archive. | Catalog and qualified registry unchanged. |
| [#57](https://github.com/gustavomhss/hugr_mcp/pull/57) | Retained the representative utility comparison, including its negative results. | Catalog and qualified registry unchanged. |
| [#58](https://github.com/gustavomhss/hugr_mcp/pull/58) | Added explicit tool selection at startup. | Catalog and qualified registry unchanged. |

The 108 integrated registrations were therefore current. A project-status summary limited to those registrations omitted substantial active work, and the historical unresolved-name list contained a provable stale entry. Track integrated qualification, open implementation work, historical design ideas and resolved historical names separately before selecting more work.
