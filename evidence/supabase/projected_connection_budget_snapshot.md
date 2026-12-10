# supabase_projected_connection_budget_snapshot — offline-only qualification record

- Catalog ID: `supabase/replica_scale_readiness`; MCP name: `supabase_projected_connection_budget_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `85a26f95f633f19f5defca384b80a06132538802`.

## Scope and semantics

Supplied matching connection budgets, observed counts and hypothetical additional counts. Score counts rows with a projected sum exceeding the supplied budget; equality is within budget and zero is not unknown. No real capacity, forecast, scale readiness or provisioning decision. Operator attests selection completeness and comparability. Only normalized supplied observations; no actual resource discovery, provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the current wire limitation remains tracked in #16.

## Observed candidate evidence

[Foundation CI 48645089204](https://github.com/gustavomhss/hugr_mcp/actions/runs/48645089204): 18/18 jobs passed. Provider job 149504962288 passed 108 tests including eight new analytical tests. Runtime job 149504962367 passed 78 tests, including the three new cross-provider real-stdio tests. Standalone job 149504865166 invoked the previous 28 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic observations, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6,191 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 31 qualified tools |

Synthetic fixture full JSON: 5,540 bytes; Summary: 2,978 bytes; structured content: 2,621 bytes. Identical structured evidence across text modes; zero provider calls. Byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to the complete registration CI. The existing live handler and regression tests remain unchanged. No distribution release or live integration is certified.
