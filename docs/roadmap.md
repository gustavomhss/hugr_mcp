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
- The canonical catalog now has 96 qualified offline snapshots out of 108 imported IDs; 12 imported IDs remain unqualified. All 128 unique pending designs remain unimplemented. This does not qualify the preserved legacy live handlers or imply a public runtime release.
- [Batch41 candidate Foundation CI 48920268030](https://github.com/gustavomhss/hugr_mcp/actions/runs/48920268030) passed 18/18 jobs with the existing 87-tool registry and isolated candidate compatibility. The [Cloudflare notification](../evidence/cloudflare/alert_notification_association_snapshot.md), [Vercel SSO-access](../evidence/vercel/sso_access_evidence_snapshot.md) and [Supabase IPv4-membership](../evidence/supabase/network_address_membership_snapshot.md) records bind the contracts, independent reviews and provider/MCP receipts to that candidate.
- Historical batch41 final registration, installation and merge receipt: [PR #41](https://github.com/gustavomhss/hugr_mcp/pull/41). This separate 90-tool gate requires 90 scored + 90 unscored + 3 distinction cases, both text modes, registry parity and all 11 excluded live SDK checks.

## Batch42 — candidate and final registration receipts

- Historical main90 is `ed873a712d1ef67c24fecef8d6b8481aa186f646`, tree `26d54185fb8c01e85d8706d84d2a5ee7b9bdc276`. [PR #41 final Foundation run 48921121161](https://github.com/gustavomhss/hugr_mcp/actions/runs/48921121161) passed 18/18 jobs, including 90 scored + 90 unscored + 3 distinction installation cases, both text modes and all 11 excluded live SDK checks. This is historical baseline evidence.
- The [Stripe warning/dispute](../evidence/stripe/warning_dispute_association_snapshot.md), [Sentry issue-event detail](../evidence/sentry/issue_event_detail_snapshot.md) and [Supabase function-error](../evidence/supabase/function_error_evidence_snapshot.md) records bind the three bounded contracts, preserved legacy files, independent code-agent reviews, exact local provider suites and frozen literal MCP cases.
- Local runtime commit `6e97ee436c14959c1623bb87a5f3f56d1a80f4d7` passed typecheck and 4 isolated official-client tests in 1 file on the first execution. All six scored/unscored findings matched the independently frozen oracles. In that candidate, the three new names and three legacy names stayed excluded from production discovery and invocation; its production registry remained at 90.
- Published candidate head `70c86f26e9df29560ab1424b99121fae564c1e84` has tree `6e8539268fab432fc77ef19ad4749a9697062f73`, identical to the reviewed local runtime tree. [Candidate Foundation CI 48923501797](https://github.com/gustavomhss/hugr_mcp/actions/runs/48923501797), run number 237, attempt 1, passed **18/18 jobs**. Its actual checkout `bf39f0a37f28b866bfe4edce673d931840d2ed44` has main90 and the published candidate as ordered parents, with the same tree. Root and an independent code-agent reviewer verified all 18 logs/conclusions, 17 checkout records and all nine exact measurement markers. Provider suites passed at Sentry 930/25, Stripe 615/31 and Supabase 208/23; runtime passed 174/42. The candidate installation passed 90 scored + 90 unscored + 3 distinction cases, both text modes, full evidence parity and all 11 excluded live SDK checks. The candidate production registry had 90 tools; its isolated fixture registry contained only the 3 new candidates.
- Final registration, installation and merge receipt: [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42). This separate 93-tool gate requires 93 scored + 93 unscored + 3 distinction cases, both text modes, exact registry parity, production dependencies only, unrelated working directory and all 11 excluded live SDK clients. The candidate receipt above does not claim the result of that later gate.

## Batch43 — repository context, identity chronology and route configuration

- Historical main93 is `1f2dcdb1af0cc4e923b89703bb3d5faf5c5d7d24`, tree `59b0097d3103a7ba2a364dbf573a39951b7d248b`. Its 93 qualified offline IDs are the preserved production baseline; [PR #42](https://github.com/gustavomhss/hugr_mcp/pull/42) records that earlier final registration and merge boundary.
- The [Sentry Prevent context](../evidence/sentry/prevent_repository_context_snapshot.md), [Supabase auth chronology](../evidence/supabase/auth_identity_chronology_snapshot.md) and [Vercel route comparison](../evidence/vercel/route_configuration_comparison_snapshot.md) records bind each frozen contract to its four-file source digest, six preserved legacy files, independent literal MCP cases and local provider receipts. All 18 legacy files remain unchanged. The 128 unimplemented unique designs remain outside this batch.
- Local provider typechecks and full suites passed on the first executions: Sentry **969 tests / 26 files**, Supabase **242 / 24**, Vercel **537 / 35**. Verbose reporting captured all three boundary markers in those full runs, without an extraction rerun. Provider-call absence is based on source review, not network tracing.
- The root froze six complete literal scored/unscored expectations before reading implementation. Their combined SHA-256 is `c7e22c2e92b703d51c5e08e288e5cbff1726a07ecaee8a9887be8b3e197ca74b`. Local runtime typecheck and **4 official-client tests / 1 file** passed on the first execution without adjusting those expectations. JSON and Summary retained complete structured parity, unsupported input was rejected without echo, and all three candidate names plus all three legacy names remained outside the 93-tool production CLI. The isolated fixture contained exactly three candidates.
- Published candidate head [`ce50a37012258f825af2c2b54047731b8d8fedd9`](https://github.com/gustavomhss/hugr_mcp/commit/ce50a37012258f825af2c2b54047731b8d8fedd9) and local runtime commit `9de0f18c3c24dae143cd787ecf91bcca9b99ff34` share tree `58dd0da098b60ed10b5d2acdbbc024bec99cb845`. [Candidate Foundation CI 48927331719](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719), run number 244, attempt 1, passed **18/18 jobs**. Actual checkout `7b77f60e798b3b94d7f5b1eaa097d6c17aa49ac4` has ordered parents main93 `1f2dcdb1af0cc4e923b89703bb3d5faf5c5d7d24` and the published candidate, with the same tree. Root checked all eight critical logs; an independent Sentry code-agent reviewer checked all 18 logs/conclusions, all 17 checkout records and all nine complete measurement markers: PASS without divergence. Candidate suites passed Sentry 969/26, Supabase 242/24, Vercel 537/35 and runtime 178/43. Its production-only installation passed **93 scored + 93 unscored + 3 distinction cases**, both text modes, full evidence parity, unrelated working directory and all 11 excluded live SDK clients. Production remained **93**; the isolated fixture contained only **3** candidates.
- Local promotion typecheck and **18 tests / 2 files** passed on the first execution: 4 batch cases plus 14 unscored-evidence cases. All six runtime markers stayed identical; local production invokes the three new names and rejects the three legacy names. Log SHA-256: `d9bc42c3f7ba4096eff18ae5e2c73e2de6f59e2edc1452390b28f9f8b088ab45`. This does not claim the later final CI result.
- Final registration, installation and merge receipt: [the batch PR](https://github.com/gustavomhss/hugr_mcp/pull/47). This separate **96-tool** gate requires 96 scored + 96 unscored + 3 distinction installation cases, both text modes, exact registry parity, production dependencies only, an unrelated working directory and all 11 excluded live SDK clients. The candidate result does not certify the later final gate. Promotion leaves **96 qualified / 108 imported IDs** and **12 unqualified**, with all prior descriptions preserved.
