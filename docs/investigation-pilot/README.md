# HuGR · Can an agent answer a new operational question?

[Run a YAML query locally](yaml.md) · [Integrated work, reproducible checks and remaining gaps](integration.md)

Design and implementation pilot on [v1.4.0](https://github.com/gustavomhss/hugr_mcp/tree/1581cbdaecd023aed29d5ce0cbd1580a2b6c3aa1). #120 stays paused. This is a separate candidate. No release, publication, default exposure, hosted model or telemetry. The private source launcher uses yaml 2.9.0 from the existing lockfile. Keep the six public investigations and all saved plans working.

**Target user journey.** A person asks in their own words. The agent discovers a small set of capabilities supported by the authorized host. It describes a measurement with a few typed references. HuGR validates identity, units, population, coverage, time, budget and applicability before I/O, then runs a read-only plan locally. The first reply names a decision, impact, counterevidence, uncertainty and source references. Open the underlying rows only when needed. A short direct diagnostic can win. Never require an operator to pre-join data or write a query language.

## Ownership and handoff

| Branch off codex/investigations-pilot | Work | Allowed changes |
| --- | --- | --- |
| [codex/investigations-catalog](catalog.md) | Find a small set of compatible measurements | packages/runtime/providers/pilot/catalog/ |
| [codex/investigations-planner](planner.md) | Compile a proposed intent, explain missing requirements | packages/runtime/providers/pilot/planner/ |
| [codex/investigations-evidence](evidence.md) | Link observations and compute impact | packages/runtime/providers/pilot/evidence/ |
| [codex/investigations-evaluation](evaluation.md) | Independent challenges, baselines and scorecard | benchmarks/investigation-pilot/ |

Read [the interface](contract.md) and [six decisions](decisions.md) and [output requirements](outputs.md). Read AGENTS.md, README.md, docs/architecture.md, docs/roadmap.md, docs/tool-standard.md and docs/investigations.md. Inspect relevant sources at this base. Plans are pinned to individual branches. Keep every file including tests and a short HANDOFF.md under your allowed path. No edits to common files, other branches, registry, site, CI, billing, inventory, release or default provider configuration. No other agents. No account access or remote data, use synthetic provider fixtures. Read-only diagnostic logic. Do not resurrect dropped tools.

**Deliver working code in your branch and a draft PR to codex/investigations-pilot.** If GitHub writes are unavailable, provide the actual files as a downloadable archive or unified patch with exact paths in the chat. Include affected files, runnable commands, results actually observed, examples, incomplete parts, integration risks. No merge. Node 22.12+, ESM, node:test. Use the existing environment and documented runtime. No fabricated CI or benchmark results. Do not block on another lane. Exercise the contract against small local examples in your tests and leave cross-lane execution to the integrator.

## Orchestration

- [x] Pin base, split paths, define interfaces, decisions and counterexamples.
- [x] Deliver four independent candidates. Collect draft PRs or artifacts, inspect scope and run tests.
- [x] Codex integrates catalog → planner → evidence in the existing runtime with explicit opt-in, preserving current receipts, read ceilings, schemas and caller/host separation. Exercise first-use and saved reuse separately. Reuse existing provider adapters and domain reviews. No implicit reads. A source that only provides aggregates cannot answer an identity join.
- [ ] Run the independent evaluation from a clean consumer with Linux CI. Compare against the 1.4 investigations, individual tools and raw data with Python/SQL under equal budgets, aligned with [the separate evaluation protocol](https://github.com/gustavomhss/hugr_mcp/pull/121). Keep final held-out cases separate from development and do not expose answers to model prompts.
- [ ] Decide which capabilities deserve promotion. Site, README and Studio should lead with verified operational decisions. Keep templates as examples and direct diagnostics accessible. If only fixed investigations win, retain them as the lead experience. Report inconclusive results.

No claim of effortless composition or token savings until measured. Record cold discovery cost, first correct answer and repeat use separately. A wrong join, fabricated attribution, silent incompleteness or scope escape blocks promotion.
