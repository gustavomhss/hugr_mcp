# pd_grouping_observation_snapshot — supplemental offline scope

Compare aggregate counts of distinct alerts and nonempty groups, excluding partial observations and distinguishing measured zero. No tuning or causal claim.

The input is a bounded selection of at most 24 anonymous observations, with operator-attested scope, measurement basis and completeness. Explicit unknowns are retained; unsupported fields and duplicates are rejected. Valid wholly unscorable selections return insufficient evidence. No provider calls, actual resource identifiers, credentials, raw logs or mutations. The original live handler and its existing tests remain unchanged and unqualified. This candidate is not registered until exact analytical and production registration CI and a scope-limited review pass.
