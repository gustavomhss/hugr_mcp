# supabase_storage_volume_reconciliation_snapshot — offline-only qualification record

- Catalog ID: `supabase/storage_compliance_snapshot`; MCP name: `supabase_storage_volume_reconciliation_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `307b12caa0214128d424337f483f4c20a2ef02e8`.

## Scope and semantics

Supplied disjoint comparable aggregate object-count and logical-byte inventory pairs. Count-only, byte-only and joint discrepancies remain distinct, with shortfall and excess preserved separately. Only complete pairs are comparable. No object-level integrity, compliance, loss, physical storage, billing, actual resource identities or permissions inference. The operator attests comparable observations, counting basis and selection completeness. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48680149855](https://github.com/gustavomhss/hugr_mcp/actions/runs/48680149855): 18/18 jobs passed. Provider job 149628620662 passed 124 tests including eight new analytical tests. Runtime job 149628620391 passed 93 tests, including three new real-stdio tests. Standalone job 149628544356 invoked the previous 43 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 9866 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 46 qualified tools |

Synthetic fixture full JSON: 7724 bytes; Summary: 4048 bytes; structured content: 3655 bytes. Identical structured evidence across text modes; zero provider calls. Serialized byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
