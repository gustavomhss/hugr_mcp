# PagerDuty provider candidate workspace

The 12 imported diagnostic implementations remain unqualified and are not exposed through MCP discovery or execution. The adapter and formatting support are recovered from the pinned HuGR_Tools source with SaaS tier constants removed. This pilot establishes the package structure for the remaining providers.

`pnpm --filter @hugr/pagerduty typecheck` and `pnpm --filter @hugr/pagerduty test` exercise the existing implementation code and mocked tests. Passing those checks is necessary but not sufficient for qualification. No credentials are required for CI.
