# supabase_migration_sequence_evidence_snapshot — offline-only qualification record

- Catalog ID: `supabase/schema_deploy_gate`; MCP name: `supabase_migration_sequence_evidence_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `fcb8d9fdff4c8b4a114d2023b670d0ffdf250d02`.

## Scope and semantics

Supplied ordered anonymous migration observations; preserves plan order, known applied prefix, confirmed gaps and unknowns. Score counts confirmed not applied among known selected entries. Unknown stops the known prefix without establishing a gap. No execution-order inference, dependency validity, schema introspection, SQL or deployment approval. The operator attests selection completeness and comparability. Only normalized supplied observations; no provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the existing wire limitation is tracked in #16.

## Observed candidate evidence

[Foundation CI 48663967709](https://github.com/gustavomhss/hugr_mcp/actions/runs/48663967709): 18/18 jobs passed. Provider job 149572089407 passed 116 tests including eight new analytical tests. Runtime job 149572089227 passed 84 tests, including three new real-stdio tests. Standalone job 149572019277 invoked the previous 34 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic analysis, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 5890 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 37 qualified tools |

Synthetic fixture full JSON: 6714 bytes; Summary: 3587 bytes; structured content: 3182 bytes. Identical structured evidence across text modes; zero provider calls. Byte counts only, not tokens or live performance.

## Disposition

Accept only the bounded offline scope subject to complete registration CI. The legacy live handler and existing regression tests remain unchanged. No distribution release or live integration is certified.
