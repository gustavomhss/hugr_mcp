# Local integration of the four candidates

Based on v1.4.0. The code is isolated in [providers/pilot](../../packages/runtime/providers/pilot) and [benchmarks/investigation-pilot](../../benchmarks/investigation-pilot). The [opt-in source launcher](yaml.md) uses the existing locked version of yaml as a direct private runtime dependency. The published CLI, default registry and provider permissions stay unchanged. #120 remains paused.

| Lane | Integrated work |
| --- | --- |
| [Catalog](../../packages/runtime/providers/pilot/catalog/HANDOFF.md) · #124 | PT/EN search over 13 curated measurements backed by real diagnostic schemas |
| [Planner](../../packages/runtime/providers/pilot/planner/HANDOFF.md) · #123 | Typed checks, capability pinning, host revalidation and projection validation |
| [Evidence](../../packages/runtime/providers/pilot/evidence/HANDOFF.md) · #125, #126 | Order outcomes, matched revision comparisons and snapshot-bound pages |
| [Independent evaluation](../../benchmarks/investigation-pilot/HANDOFF.md) · #127 | Raw Python/SQLite reference and separate expectations for 14 synthetic cases |

For agent-assisted use, [install the authoring or execution skill](yaml.md#agent-skills).

## Reproduce from the repository root

Use the frozen pnpm install, Node 22.12+ and Python 3 with SQLite. No credentials are needed.

```sh
pnpm install --frozen-lockfile
(cd packages/runtime && node --import tsx --test providers/pilot/*/*.test.mjs)
node --test benchmarks/investigation-pilot/*.test.mjs
```

For the full scale probe, run the following command. The integrated suite above fails on a mismatch. The probe itself prints diagnostic results for review.

```sh
node benchmarks/investigation-pilot/evaluation.mjs probe packages/runtime/providers/pilot/evidence/index.mjs
```

## What was exercised

- [Host binding](../../packages/runtime/providers/pilot/host/index.mjs) selects current catalog definitions privately. Reuse a saved intent without reranking. Bind a new host when authorization or data changes. Capture and verify all scope and account mappings before providing normalized evidence. The host owns those inputs.
- [Saved composition](../../packages/runtime/providers/pilot/host/mcp.test.mjs) uses two simulated Stripe responses and local Cloudflare monitoring records. The existing MCP client discovers one fixed tool and invokes it twice. Independent checks do not establish a shared population or explain a failure.
- [Linked report](../../packages/runtime/providers/pilot/host/host.test.mjs) takes separate orders, attempts and served-request records. The projection and cursor stay bound to that report. The optional stdio host serves a typed summary and projected pages from the same local snapshot. A source that supplies only aggregates cannot establish missing order links.
- [Declarative correlation](correlation.md) matches bounded sequences by order, verifies outcomes at cutoff and groups distinct orders by route or revision. The same collector supports both examples.
- [Portable measurements](portable.md) resolve seven reviewed capabilities within the private selection. A saved checkout query runs against 16 combinations of synthetic provider evidence. Many-to-many joins require explicit keys and an expansion ceiling.
- [Catalog composition](compose.md) accepts 2–38 aliases from the registered diagnostic contracts with guarded filtering, explicit keys, projected pages and source receipts. The catalog suite exercises each registered diagnostic using synthetic inputs.
- [Application sequences](applications.md) combine any three or all four of Vercel, Sentry, PagerDuty and Stripe. Each report keeps one trace per application and checks revision identity across deployment and request steps.
- [Revision sequences](revisions.md) select one project and commit across deployment and request events. Tests cover identical commits across projects, mismatched revisions within a project, coverage and paginated provider responses.
- [Service sequences](services.md) join explicit production project and service mappings. Tests exercise the same matcher, stdio projection, coverage gates and shared read allowance with simulated Vercel and PagerDuty responses.
- [API checkout](checkout-api.md) uses Stripe PaymentIntent events and Sentry structured logs. Simulated paginated reads exercise the existing transports, MCP client, coverage, order matching, cancellation, limits and snapshot reuse. The host must already have a shared key and authorize the data.
- [Independent checks](../../benchmarks/investigation-pilot/integrated.test.mjs) exercise six checkout cases, six additional counterexamples and 10,000 orders with 1,500 exact exceptions over 15 pages. They check actual action codes, status, metrics, gaps, traceable references and order identities. Manual assessment of explanation quality remains separate.

## Limits

The launcher parses and executes the example YAML and JSON declarations with matching host selections. Parallel collection is opt-in through this launcher. Stripe and Sentry concurrency tests use simulated responses. Datadog is outside the v1.4 diagnostic registry. Deployment regression and payment failure support checkout sequences. Deployment and incident questions support service sequences. The fixed exposure comparison remains specific to deployment regression. Full blast radius analysis and additional event history bindings are pending.

This pilot does not establish performance on real accounts, cost or token savings, large-scale streaming, a model comparison, or field equivalence across providers. Reading new data requires a fresh authorized selection. No release has been published.

## Authoring a new query

The [rollout authoring benchmark](../../benchmarks/investigation-pilot/AUTHORING.md) separates field discovery, declaration authoring and decision correctness from replay of one saved query. The model sees a synthetic question, syntax and a list of diagnostic IDs. The adapter runs the submitted declaration through an in-memory MCP client at two thresholds. Offline controls test six evidence variants including partial coverage and legitimate zero interruption time. CI never requires a model account.
