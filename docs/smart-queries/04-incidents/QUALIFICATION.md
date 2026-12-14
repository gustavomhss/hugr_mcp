# OPS product integration — qualification receipt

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
