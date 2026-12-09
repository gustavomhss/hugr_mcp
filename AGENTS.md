# Repository rules

Read README.md, docs/architecture.md, docs/roadmap.md and docs/tool-standard.md before changes.

1. Standalone, MIT, free, self-hosted; no required HuGR account, billing, telemetry or proprietary runtime.
2. Do not implement pending designs until foundation and existing tool requalification gates are satisfied.
3. Preserve imported tool bodies during infrastructure recovery. Never silently resurrect discarded tools.
4. Treat catalog/inventory.json as canonical lifecycle data. Historical ledgers are provenance only.
5. Keep read-only diagnostic tools scoped to authorized accounts; no execution of recommended remediation.
6. Never weaken a test, mask a failure or declare green without evidence. Use isolated branches and Linux CI.
7. Keep architecture simple: shared protocol, one runtime, small provider adapters, explicit qualified registry.
