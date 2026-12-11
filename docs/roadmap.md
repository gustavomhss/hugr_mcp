# Roadmap — foundation before expansion

## F0 — inventory and product contract (green baseline)
- Preserve all 108 imported tool bodies and original triage records.
- Establish a canonical, deduplicated inventory and automated structural checks.
- Adopt MIT from the source toolkit. Freeze the standalone, no-entitlement product boundary.
- Make the existing shared protocol independently typecheckable with a pinned dependency lock.

## F1 — independent build and dependency recovery (provider baseline green; contract migration ongoing)
- Recover the dependency closure from the pinned upstream revision; do not copy excluded tools.
- Extract only neutral kernel/adapter/protocol functionality; eliminate required hosted HuGR authentication/entitlements.
- Create installable provider workspace packages and full typecheck/test commands.
- Reconcile old incident and hugr/1 formats through explicit migration contracts.
- All imported candidates must remain preserved, and broken imports/test fixtures must be fixed or documented as unresolved. No fake adapters, skipped failing gates or dummy success.

## F2 — standalone MCP runtime (transport foundation verified; provider integration staged)
- Implement standard stdio lifecycle, discovery, validated invocation, bounded provider calls and error handling.
- Expose only explicitly qualified tools; credentials remain user-supplied and locally scoped.
- Add conformance/smoke tests using the official MCP client and mock providers, reproducible local installation, and an offline catalog.
- Optional network self-hosting requires separate authentication/isolation tests; no public binding by default.

## F3 — requalification
- Requalify all 108 imported implementations, one at a time or in isolated provider batches.
- Record evidence; benchmark real operational value against conventional MCP use.
- Establish release, documentation, packaging and Linux CI gates. No claims of SOTA until measured.

## E1+ — expansion
- Expand only after F1–F3 gates are green.
- Reconstruct specifications for the 128 unique pending designs; prioritize usefulness, supported sources and dependency reuse.
- Keep the 23 unresolved historical REFACTOR names separate pending review. They are not automatic implementation commitments.
- Each new tool must pass the same qualification standard before registry exposure. No raw endpoint inflation.

## Baseline evidence

- All 13 provider workspaces passed frozen installation, typecheck and existing regression suites at commit `a45f284e3565bf682af900692bf7cb503897a7af`: [Linux CI run 48236860908](https://github.com/gustavomhss/hugr_mcp/actions/runs/48236860908), 1,713 tests passed. This does not qualify any tool for production.
- [Protocol migration and publication boundary](protocol-migration.md) is the next acceptance layer. Existing handlers are not automatically converted.

- The canonical contract baseline at `100e6a34a19a249dd5360a48ad8fa7426a9b2baf` passed [Linux CI run 48237844464](https://github.com/gustavomhss/hugr_mcp/actions/runs/48237844464), 1,728 tests passed. Tool-level migrations remain open.

- Runtime and staged RDS collection/report baseline: [Linux CI run 48240356373](https://github.com/gustavomhss/hugr_mcp/actions/runs/48240356373), 1,776 tests passed. Local provider wiring, benchmark and individual review remain separate gates.
- [Qualification workflow](qualification-workflow.md) defines the per-tool acceptance record and batch method.
- The canonical catalog now has 68 qualified offline snapshots out of 108 imported IDs; 40 imported IDs remain unqualified. This does not qualify the preserved legacy live handlers or imply a public runtime release.
