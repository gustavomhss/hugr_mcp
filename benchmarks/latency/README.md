# Which route would bring p95 back?

A release engineer sees a slowdown. Which routes warrant a trace review? The candidate computes a scenario for each route with baseline traffic when fixed-mix p95 increases. Restore just that route's earlier distribution and recompute the aggregate quantile. A tie or a failure to recover can be as useful as a single lead.

The [frozen dataset](jobs.json) contains 300 job durations from the 60 most recent successful [Foundation runs](https://github.com/gustavomhss/hugr_mcp/actions/workflows/foundation.yml) ending with [49172031026](https://github.com/gustavomhss/hugr_mcp/actions/runs/49172031026) in the capture. The clock for cohort membership is workflow creation time. Each row stores run ID, attempt, creation time and five job triples in header order. Each triple contains job ID, start and completion. Durations exclude time spent queued before job start. Original timestamps have second resolution. The first 30 workflows are the baseline. Each job type contributes one observation per run and serves as a route in a local export. These are actual GitHub Actions measurements. The local export exercises the Sentry analyzer without contacting Sentry.

| Joint population of five job types | Nearest-rank p95 |
| --- | ---: |
| Earlier 150 jobs | 221 s |
| Later 150 jobs | 225 s |
| Later jobs with original weights | 225 s |
| Restore only mcp-runtime | 221 s |
| Restore any single other job type | 225 s |

**Review mcp-runtime timings first.** A return to baseline in the model is not evidence that code in that module caused the slowdown. Workflow resource allocation, unrelated changes, dependency installation and test counts can change job duration. The cohort excludes unsuccessful workflows. These figures do not measure request latency or customer experience.

## Results on 13 December 2026

Both paths answered all eight questions correctly. On the largest case, the model used 1,561 fewer tokens with HuGR. Across the full set it used 924 more tokens with HuGR, a 3.7% increase. The timings are close in aggregate and include network variability and request pacing. The useful product result is a reproducible per-route calculation with a verifiable decision. This trial provides no general speed, accuracy or cost advantage.

| Paired measure | Raw MCP | HuGR MCP |
| --- | ---: | ---: |
| Model decisions | 8/8 | 8/8 |
| Input + output tokens | 17,925 + 7,302 | 19,647 + 6,504 |
| Total tokens | 25,227 | 26,151 |
| Tool calls / invalid calls | 8 / 0 | 8 / 0 |
| Model requests / human interventions | 16 / 0 | 16 / 0 |
| Model cost reported by OpenRouter | USD 0 | USD 0 |
| Total elapsed / deliberate pacing | 64.380 s / 12.334 s | 63.048 s / 13.886 s |
| Median model task time | 7.272 s | 7.291 s |
| Linux case tokens / elapsed | 5,046 / 12.441 s | 3,485 / 6.640 s |
| Median deterministic client time | 229.5 ms | 292.5 ms |

The client was macOS with Node.js 22.17.1. Linux refers to the original job data. The tested candidate archive SHA-256 was `4f628a1cb03ffc165ed87089ea8da58e9d1adb8165a3d0a45458018bdb75cf49`. The pilot has no live Sentry acceptance result.

## Task design

Both arms run local MCP servers, discover one tool and use the same host-supplied export. [Raw](raw.mjs) returns all authorized samples in one request. HuGR runs the bundled `sentry_latency_mix`. The question asks for baseline, recent and reweighted p95, plus every individually restored p95 if a regression remains. Seven [synthetic controls](cases.mjs) cover mix shift, an aggregate shift with unchanged per-route p95, new traffic, ties, joint degradation, missing pairs and partial evidence. The last two require abstention.

The deterministic [client](compare.mjs) independently materializes a weighted population for the raw arm. It reads the equivalent decision directly from HuGR. Both must match the literal key. This gives the raw consumer custom analysis code whose development cost is excluded. Reported packet bytes include the full tool descriptor, task, call, structured result and answer once. They differ from model token counts.

The optional [model comparison](model.mjs) uses a fresh Muse Ember 1.1 session per arm and case. It receives the same instructions, scope and task with only the advertised function name, description and input schema differing. Native tool requests are checked against the supplied query. The actual SDK result goes back once as structured JSON per valid call. No answer key, custom solver or results from earlier trials go to the model. The budget is three turns, two calls and 2,048 output tokens per generation. Temperature is zero with seed 42 and low reasoning effort. Requests select Meta on OpenRouter with zero prompt and completion price ceilings. The harness spaces requests and permits two retries on HTTP 429 only.

[Final submissions](model.jsonl) retain answers, stop reasons, token usage, cost, tool attempts and timing. The order alternates by case. A pass requires a valid tool call and an exact JSON decision including all routes or the required abstention. Times include cold launch, discovery, calls and generation through the submitted answer. They exclude file preparation, historical acquisition, cleanup and grading. Rate pacing is included and recorded separately. Each session runs unattended. This experiment does not measure the time to configure a real account, discover tools in a large catalog or resolve a real incident. One model trial per condition cannot establish general superiority.

## Replay

From a source checkout with the frozen dependencies installed, build the candidate. Use a fresh output directory. The published 1.0.1 lacks these scenarios.

```sh
pnpm build:experimental
node benchmarks/latency/score.mjs
node benchmarks/latency/compare.mjs "$PWD/dist/experimental/package/bin/hugr-mcp.mjs"
```

The [original automated run](clients.json) records both arm outputs and packet hashes. Set `TIMING_PACKETS` to an existing private directory to inspect the generated packets. CI regrades the model submissions and executes the paired client offline. It makes no model requests. To verify the 60 pinned attempts and their job timestamps against GitHub, run `python3 benchmarks/latency/capture.py` with authenticated gh access. That optional check requires 120 API reads.

To conduct a **new** model comparison, use an authorized `OPENROUTER_API_KEY` and write to a fresh file outside the checkout. Only the fixed public and synthetic cases are used.

```sh
cd packages/runtime
node --import tsx ../../benchmarks/latency/compare.mjs "$PWD/../../dist/experimental/package/bin/hugr-mcp.mjs" --model
```

## Private Sentry pilot

The [pilot](pilot.mjs) is separate from the paired experiment. Prepare one mode-0600 JSON file with only `region`, `organization`, `projectId` as a string, `environment`, `start` and `end`. Use an authorized Sentry test project, region `global`, `us` or `de`, and a closed interval of 2–3,600 Unix seconds. Supply read-only `SENTRY_AUTH_TOKEN` in the environment. Run from the repository root.

```sh
cd packages/runtime
node --import tsx ../../benchmarks/latency/pilot.mjs --live /absolute/private/scope.json
```

The pilot reads HTTP transaction spans for two adjacent windows using the [existing collector](../../packages/runtime/providers/sentry.md). It emits only aggregate counts, request count, status and elapsed time. Keep even aggregate volumes private unless sharing is approved. A comparison requires paired traffic. Failures, empty samples and incomplete comparisons exit nonzero. A successful receipt covers one selected export and does not certify an entire account or other providers. CI exercises this path with simulated responses only.
