# Sending the calculated answer once

In the [last 29 pilots](completion/README.md) the concise response sent the same answer in text and again inside structured data. This follow-up keeps the exact answer in one plain text block and places the complete normalized evidence directly in `structuredContent`. It removes the repeated answer, JSON text wrapper and evidence pointer. It requires a host that retains both fields and understands the new shape. A consumer looking for `structuredContent.answer` would break. This is a test-only comparison. No public mode, tool, output schema or default changed.

We measured the two cohorts with existing, comparable direct SDK controls. The [earlier eight](acquisition-eight.md) and the last 29 each kept their original sessions, scripts and exact answers. Each path matched all 222 answers and all normalized evidence. The number of internal reads stayed at 260 per path. The direct and concise request, result and discovery byte counts matched the previous recordings case by case.

| Sample | Cases | Direct calls | Split calls | Direct bytes | Concise bytes | Split bytes | Split vs direct |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier eight, including discovery | 48 | 62 | 48 | 59,565 | 61,231 | 52,998 | −11.02% |
| Last 29, including discovery | 174 | 198 | 174 | 191,659 | 210,295 | 182,219 | −4.93% |
| Both, including discovery | 222 | 260 | 222 | 251,224 | 271,526 | 235,217 | −6.37% |
| One read, calls only | 190 | 190 | 190 | 115,514 | 142,405 | 111,789 | −3.22% |
| Multiple reads, calls only | 32 | 70 | 32 | 35,078 | 32,167 | 26,474 | −24.53% |

The last two rows partition the same cases. They exclude shared discovery, which cost 100,632 bytes for direct reads and 96,954 bytes for either composite across 60 sessions per path. We count UTF-8 JSON for the logical SDK requests and results including errors. The concise and split paths use identical descriptors and requests, with one client call per case. Direct reads return one text copy per source. These totals exclude transport framing, host setup, model messages and source preparation.

All 32 multi-read cases used fewer call bytes than direct reads. Only 58 of 190 single-read cases did. A few large observations outweigh many small regressions. We recommend testing joins first and keeping ordinary reads available. No live services or models participated. The server and client share review code. The frozen literal answers check correctness within these scripts, with no independent replication of their interpretation. These results do not establish token, time or whole-task savings.

The [Sentry model follow-up](sentry-model.md) measures complete model turns for one of these 37 pilots, including a separate normalized batch control.

## Reproduce

```sh
pnpm --filter @hugr/mcp-runtime exec vitest run --maxWorkers=2 test/utility/acquisition/ test/utility/completion/
pnpm --filter @hugr/mcp-runtime run demo:split
```

The [demo](../../packages/runtime/test/utility/acquisition/split-demo.ts) emits one JSON record per round. For each path, sum `requestBytes` and `resultBytes` for every entry in `cases[].calls[path]` and once per listing in `discovery[path]`. Arguments are already inside the request. For per-case comparisons, omit discovery and partition on `reads`. The [tests](../../packages/runtime/test/utility/acquisition/split.test.ts) pin the cohort totals and check invalid requests independently of expected answers.
