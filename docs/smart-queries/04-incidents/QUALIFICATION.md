# OPS product integration — qualification receipt

**Current lifecycle:** merged into `main` on 2026-12-14 through [PR #106](https://github.com/gustavomhss/hugr_mcp/pull/106). All five questions are opt-in source/archive candidates; production-account acceptance and publication remain separate gates. The first receipt below is historical; the final integration receipt follows.

**Candidate archive, not a published release.** Exact tested head [5dcd2e0715db2360e6cacb1e10e6bcb88901e21f](https://github.com/gustavomhss/hugr_mcp/commit/5dcd2e0715db2360e6cacb1e10e6bcb88901e21f), reconciled against main `1d6919157db06d4520f133e909004bcbfdc17e9a`. [PR #106](https://github.com/gustavomhss/hugr_mcp/pull/106). No merge, release or production acceptance is implied by this receipt.

The five isolated implementation receipts, frozen 94 cases and 394 minimum assertions remain valid for their respective tested commits. This receipt records the distinct integrated product gate.

## Integrated Linux qualification

[Run 49323528868](https://github.com/gustavomhss/hugr_mcp/actions/runs/49323528868), job 151773030044, exact tested head above. Status completed, conclusion success; logs inspected, no failures, cancellations or skips in the counted suites.

| Gate | Observed result |
|---|---:|
| Five candidate suites, including integrated registry/plan/envelope checks | 224/224 |
| Existing provider and investigation regressions | 146/146 |
| Archive provenance tests | 9/9 |
| Total counted test cases | 379/379 |
| Frozen package build and dependency install | PASS |
| Source and packaged CLI parity, schema parity, five synthetic MCP demos and both result modes | PASS |
| Rejection of extra MCP arguments, private-plan preview without credentials, missing-credential abstention | PASS |

The build emitted a seven-file experimental candidate archive (not uploaded to a release), SHA-256 `88ad4149344eac13422f3b4d8a16df26bd4a9fa901fe38b6ec812b8ae4e4555e`. Existing 108 diagnostic identities and 38 analyzer receipt count are unchanged; five OPS questions have separate opt-in discovery. The build log's 108 count is not the count of OPS questions.

## Gate boundaries

- Main integration and package smoke: PASS for the tested head, not a claim of independent review or live data availability.
- Full Foundation PR gate: consult the latest checks on [PR #106](https://github.com/gustavomhss/hugr_mcp/pull/106). Its outcome had not been established when this receipt was authored.
- External independent reviewer: NOT_RUN.
- Real-account acceptance: NOT_RUN. Existing collectors were exercised against simulated provider responses; independent histories, sender policy revisions, crosswalks, alert reviews and host scope attestations are still required.
- Blinded comparative utility benchmark: NOT_RUN.
- Release/publication: NOT_RUN.

The experiment READMEs describe original isolation assumptions for provenance and the new opt-in lifecycle separately. The old per-candidate workflow receipts remain immutable; the current consolidated product gate replaces those redundant branch workflows. See [integration guide](INTEGRATION.md) and [catalog](../../../catalog/ops-intelligence.json).

## Merge and final qualification

- Merged PR [#106](https://github.com/gustavomhss/hugr_mcp/pull/106), UTC 2026-12-14 18:00, merge commit [4c7fb905](https://github.com/gustavomhss/hugr_mcp/commit/4c7fb9056d5c7929f9712e5e994e2ee6626530ea).
- Final reconciled PR head [42adaae2](https://github.com/gustavomhss/hugr_mcp/commit/42adaae26976276ded80f458a72e0fe551be0139), base `bf3374ef220d43b4c695077d6c5c02a4ff908188`. Exact-head [Foundation 49353619431](https://github.com/gustavomhss/hugr_mcp/actions/runs/49353619431): completed, success, all 21 jobs passed.
- Prior product-specific [run 49351621688](https://github.com/gustavomhss/hugr_mcp/actions/runs/49351621688), head `96a5568b729cbe4e2999639d32e836810cf5b685`: 379/379 tests (224 own, 146 selected regressions, 9 provenance tests). The final Foundation independently ran the 224 OPS tests and package acceptance on the final head. Counts are not added across repeated runs.
- Final-head experimental acceptance job [151881327774](https://github.com/gustavomhss/hugr_mcp/actions/runs/49353619431/job/151881327774): operationalDistribution PASS, eight-file candidate archive `hugr-mcp-1.3.0.tgz`, SHA-256 `8a228c90c4fa12d6c4bae3008964aa91973393deee603501af801a82706f8f11` (620803 bytes). Reproducible archive and build receipt, licenses, source/package parity, schema parity, five synthetic OPS demos, both text modes, rejection of extra arguments and missing-credential abstention verified. This CI artifact is not a published release.
- Final-head runtime job [151881477866](https://github.com/gustavomhss/hugr_mcp/actions/runs/49353619431/job/151881477866): 224/224 OPS tests, zero failures/cancellations/skips, and 90 Vitest test files passed.
- Post-merge check: [Foundation 49354672193](https://github.com/gustavomhss/hugr_mcp/actions/runs/49354672193) on the exact merge commit. Completed, success, all 21 jobs passed. The post-merge runtime job 151885294928 repeated all 224 OPS tests with zero failures, cancellations or skips. Package acceptance job 151885148243 reproduced the same eight-file candidate archive (620803 bytes, SHA-256 `8a228c90c4fa12d6c4bae3008964aa91973393deee603501af801a82706f8f11`), confirmed all five OPS MCP demos, source/package parity and the 24 existing agent templates. This is a CI acceptance artifact, not a published OPS release.

**Delivery boundary:** implementation, synthetic/offline qualification, integration into the existing opt-in launcher and merge are complete. Neither independent external review, live-account acceptance, nor comparative blinded utility was performed. Catalog lifecycle remains `opt_in_candidate` and `published: false`. Do not infer global recovery, delivery, causality or notification compliance from missing evidence; see the five original implementation receipts and [integration guide](INTEGRATION.md).

The original implementation branch had zero unmerged commits at the closure audit. No source or package is changed by this documentation receipt.
