# pd_grouping_observation_snapshot — offline-only qualification record

- Catalog ID: `pagerduty/alert_grouping_diagnosis`; MCP name: `pd_grouping_observation_snapshot`.
- Scope: **offline_snapshot** only; original live handler and legacy name remain unqualified and unregistered.
- Exact reviewed analytical and isolated stdio head: `85a26f95f633f19f5defca384b80a06132538802`.

## Scope and semantics

Supplied distinct alert counts and nonempty group counts, in disjoint cohorts and one observation window. Score weights observed coalesced members by distinct alerts; complete empty cohorts remain distinct from unavailable or partial ones. No alert storm cause, strategy evaluation, actual grouping efficacy or recommendation. Operator attests selection completeness and comparability. Only normalized supplied observations; no actual resource discovery, provider access, credentials, raw identifiers, logs or mutation. Wholly unscorable evidence fails explicitly; the current wire limitation remains tracked in #16.

## Observed candidate evidence

[Foundation CI 48645089204](https://github.com/gustavomhss/hugr_mcp/actions/runs/48645089204): 18/18 jobs passed. Provider job 149504962442 passed 118 tests including eight new analytical tests. Runtime job 149504962367 passed 78 tests, including the three new cross-provider real-stdio tests. Standalone job 149504865166 invoked the previous 28 registered tools.

| Gate | Result | Evidence |
| --- | --- | --- |
| Frozen install, typechecks and existing regressions | PASS | Exact candidate CI |
| Deterministic observations, validation and missing evidence | PASS | Eight analytical tests |
| Tested 24-row envelope | PASS | 6,233 serialized bytes in recorded fixture |
| Official SDK real stdio discovery and invocation | PASS | Both text policies, isolated fixture |
| Direct provider integration | N/A | Offline scope only |
| Production registration and standalone installation | Proposed | Exact final head must invoke all 31 qualified tools |

Synthetic fixture full JSON: 5,468 bytes; Summary: 2,933 bytes; structured content: 2,585 bytes. Identical structured evidence across text modes; zero provider calls. Byte counts only, not token savings or live performance.

## Disposition

Accept only the bounded offline scope subject to the complete registration CI. The existing live handler and regression tests remain unchanged. No distribution release or live integration is certified.
