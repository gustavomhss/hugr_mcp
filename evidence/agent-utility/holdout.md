# What carried over to unfamiliar questions?

The [original workflow comparison](workflows.md) showed the largest benefit when a tool could resolve dependent identifiers. This separate run tested twelve new questions, with one attempt per available path. All paths reached the required observations. The model still made two errors with separate calls, including one false absence. No path produced a false approval.

| Domain | Path | Correct | Calls | Model turns | Simulated reads | Input | Output | Total tokens |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| PagerDuty | Separate | 5/6 | 13 | 19 | 13 | 20,459 | 3,464 | 23,923 |
| PagerDuty | Composite | 6/6 | 6 | 12 | 13 | 10,149 | 2,260 | 12,409 |
| Vercel | Separate | 5/6 | 19 | 17 | 19 | 22,030 | 5,607 | 27,637 |
| Vercel | Batch | 6/6 | 6 | 12 | 18 | 12,045 | 3,518 | 15,563 |
| Vercel | Composite | 6/6 | 6 | 12 | 18 | 11,371 | 3,531 | 14,902 |

## Decision

- **PagerDuty.** Prioritize this pilot for an authorized sandbox. It reduced total tokens by 48.1% against separate calls. The five pairs solved on both paths used 19,307 and 10,411 tokens, a 46.1% reduction. The median number of model turns fell from three to two on identical simulated reads.
- **Vercel.** Keep the batch as the main baseline. The composite reduced total tokens by 46.1% against separate calls, or 30.0% across five shared successes (18,138 to 12,689). Against a native batch it saved 4.25% and had the same accuracy, turns and reads. This misses the proposed 20% token target against the strongest alternative. On d36 the composite used 3,579 tokens against the batch's 2,725. The extra cost came from model output, including reasoning. One sample cannot establish why the model spent more.
- **Scope.** Continue showing a verified decision or an explicit reason for uncertainty. The false absence disqualifies the individual-call path as a reliable sole source for this use. The runtime registry stays offline. This experiment supplies no live-service, deployment or release approval.

## Preserved failures

1. **Invoices West.** An empty list without coverage metadata yielded `absent` with separate calls. Both lookups succeeded, but there was no proof of completeness. The composite conveyed `list_incomplete`, which the model reported correctly. Treating the former as a successful answer would mask the critical failure.
2. **d51.** The required check passed and the failed preview check was optional. The alias pointed to another deployment. After three successful separate lookups, a fourth deployment lookup returned `not_found`. The model answered `UNKNOWN/unavailable` instead of `PASS/other`. The comparison includes all 9,499 tokens for this attempt. Batch and composite both succeeded.

## Client behavior

The earlier operator view withheld five of the six PagerDuty explanations. The test client now recognizes typed reasons for ambiguity, incomplete coverage, multiple settings and identity mismatches. It rejects malformed evidence and contradictions, including a claim of absence on an incomplete list. The pilot still returns a null window answer for these states. Only the operator view changed. It never supplies extra text to this experiment.

The [independent client assertions](../../packages/runtime/test/utility/holdout.test.ts) exercise 18 grouped calls through the in-memory MCP SDK using a deliberately incorrect simulated final answer. The display was correct for 13/18 before the change and 18/18 afterward. This check is distinct from testing the model.

## Method and limits

[Commit 7d9c4dd](https://github.com/gustavomhss/hugr_mcp/commit/7d9c4ddaa61fc6f5cd09b5b8fc3a5cd466bc2c62) fixed the [cases, order and answer key](../../packages/runtime/test/utility/holdout.ts) before inference. The same author designed the cases and reviewed the outcomes. This is a held-out regression check with a deterministic key, without blind external review. The earlier five-pass comparison remains separate. This first pass includes service name collisions, a similar-name distractor, missing coverage, multiple settings, mismatched service references, missing and duplicate checks, mandatory and optional failures, a foreign alias and a failed alias lookup.

Real Muse Ember 1.1 inference used the free OpenRouter route pinned to Meta with the same settings as the earlier workflow comparison. All 72 model turns reported zero cost. The [30 saved attempts](models/holdout.jsonl) include every failed answer and model turn, cache usage, route, elapsed time and call outcomes. The input includes tool schemas, and output includes reasoning tokens. Vercel project, branch and check policy were preconfigured for grouped paths. The cost of configuring them was not measured. Reads were synthetic. Timings include request pacing and high local load, so they are unsuitable for a latency claim.

Verify from a frozen development install without a model key.

```sh
cd packages/runtime
pnpm run test:receipts
node --import tsx test/utility/compare-workflows.mjs ../../evidence/agent-utility/models/holdout.jsonl
```

An optional new inference run uses `node --import tsx test/utility/muse-model.mjs OUTPUT_DIR holdout` with a new directory and `OPENROUTER_API_KEY` in the environment. Keep new results separate from this first run.
