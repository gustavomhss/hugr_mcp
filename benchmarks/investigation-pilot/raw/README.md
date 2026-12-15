# Raw vendor scripts and full HuGR

One blind implementation per combination of GPT-6 Luna / GPT-6.3 Astra and raw / HuGR, medium effort, fresh agent context per combination. Same common question, plus the corresponding interface sheet. Isolated author directories, no tests, other submissions, repository reads, sample outputs, network or results made available to authors. The only follow-up is a frozen output contract change. Preserve first submissions. Count failures and do not repair after scoring. Report prompt and source token estimates separately. No model billing, total reasoning, or inference latency inference from file size.

The same simulated GET service serves all arms. Raw code handles all vendor reads, cursor logic, validation, projection, math, joins and decisions. It receives private selection fields via synthetic configs and a synchronous GET capability. HuGR authors both the saved query and the decision reducer. The product runs its real API adapters with injected local fetch, resolves portable capabilities, joins four observations for each separately scoped store and returns a verified row or null through its MCP handlers. The harness opens the session per authorized merchant and handles page retrieval. No model receives prepared answers or an operator-written formula implementation. Transport, credentials, host configuration and selection costs are outside the comparison. Scope is the selected checkout measurement family. No assertions about live provider compatibility.

Phases are initial authoring, reuse with fresh data, policy parameter change on the same raw events, simultaneous swaps GitHub/Vercel and Stripe/Mercado Pago, then an evidence contract edit on new data. Each phase has six independent runs (ordinary, boundaries, valid empty, partial, conflicting, scale). An exact run requires every merchant classification, total, action, ordering and any requested evidence. One complete cycle requires all five exact stages in the same variant. These are related observations from one scenario, not independent model samples. Both implementations execute in isolated QuickJS contexts for each run. No score or data is passed back between runs.

## Additional blind review

The original HuGR brief omitted the 24-column projection limit. The initial
Astra projection contained 26 columns. Luna submitted incomplete initial files.
Preserve every submission and the original scoring. Before running the scorer,
freeze one separate review for all four participants. Reuse the same contexts
and give them review.md and, on the HuGR side, limits.md. No answers, test
feedback, tool output or hidden fixture data. Each submits one final program.
Require the full audited output on every fixture, a single unchanged artifact
and one pinned plan across all 30 executions. Score separately. This measures
reuse after review conditional on those original authoring attempts.

## Results

[Original protocol](https://github.com/gustavomhss/hugr_mcp/tree/8326a4c555b21f1e019eff31cc2b292e0b0a12e0/benchmarks/investigation-pilot/raw) · [Initial records](initial.json) · [Review records](review.json) · [Source sizes](size.json) · [All submissions](submissions)

Each of the 30 reports covers a fleet. Together they include 200 merchant evaluations per arm, 135 with sufficient evidence and 65 inconclusive. Each phase includes a different combination of boundaries and failure modes. The six APIs are GitHub, Vercel, Sentry, Stripe, Mercado Pago and AbacatePay. The public endpoint interface uses the same simulated boundaries as this repository's checkout readers. It abstracts away host selection, HTTP authorization, live networking and JSON transport in both arms. HuGR handles credential binding internally with synthetic placeholders.

| Submission | Original exact | Reviewed exact | Reviewed decisions | Reviewed full cycles | GETs on review | Reviewed source tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Luna 6 + HuGR | 0/30 | 0/30 | 16/30 | 0/6 | 2,806 | 927 |
| Astra 6.3 + HuGR | 0/30 | 30/30 | 30/30 | 6/6 | 2,806 | 1,326 |
| Luna 6 raw | 0/30 | 0/30 | 16/30 | 0/6 | 1,131 | 2,473 |
| Astra 6.3 raw | 30/30 | 30/30 | 30/30 | 6/6 | 2,541 | 2,706 |

In the initial trial, both Astra HuGR files exceeded the original undocumented projection cap. Luna's initial HuGR submission was a stub. Its audit query also exceeded the cap. The first Luna raw program stopped after deployment checks. Its audit file failed to parse. Keep those failures in the denominator. The initial Astra raw program and its audit update passed all 30 reports with independent collection.

After review, the two Astra reports agreed on every field, including evidence. Both made 2,030 requests across the 135 merchants with enough data. All 265 extra HuGR reads were on inconclusive merchants (776 vs 511). The adapters may start several reads concurrently. The raw program stops on the first failed prerequisite. No wall-clock comparison follows from these counts.

Both reviewed Luna programs classified every merchant as unknown. In the HuGR reducer the string provider alias dp was tested as a number and subsequently referenced as dprovider. Raw compared numeric GitHub IDs directly to configured strings and followed Sentry cursors even when results was false. A fallback to investigate happened to match 16 fleet decisions. Neither implementation reported a single exact fleet.

The requested IDs were unavailable in the local Codex CLI. The four participants used the agent executor with explicit gpt-6-luna and gpt-6.3-astra selections. Author prompts were formed from common.md and the respective interface file, then audit.md, then review.md with limits.md for HuGR. No scoring code is model-authored. Model-level total tokens, reasoning usage, cost and execution latency are unavailable. The optional size.py counts file contents with tiktoken o200k_base, including both the query and reducer for HuGR. The raw interface brief is 1,229 tokens and the HuGR brief 630. Final code size is a maintenance signal only. The HuGR pilot provides adapter, planner and hosting code outside that size.

### Offline replay

From packages/runtime after a workspace install, run the following commands. The model submissions include intentionally retained invalid or incomplete code. Only the guest runner should load them.

```sh
base=../../benchmarks/investigation-pilot/raw
node --import tsx --test "$base/replay.test.mjs"
node --import tsx "$base/score.mjs"
node --import tsx "$base/score.mjs" --review
```

Real customer authorization, evolving vendor contracts, retries, rate limits, deployment, retention, support costs and discovery burden remain unmeasured. The study establishes that at least one raw model-authored program can solve this task on the given interfaces. It cannot establish general model rankings or savings in inference cost.

[Six months of synthetic maintenance and cross-author adapter reuse](maintenance/README.md) follow the reviewed submissions.
