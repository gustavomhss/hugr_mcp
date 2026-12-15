# Semantic review and two fresh lifecycles

Both implementations got every visible report and full decision right. **JavaScript finished both cycles. HuGR finished one.** A single wrong choice about how to handle a failed condition survived all five appeals stages. New hidden data exposed it every time.

[Frozen protocol and cases](https://github.com/gustavomhss/hugr_mcp/commit/22c892a811914e1a754a3aefcb1c6d2bc3949049) · [Protocol](PROTOCOL.md) · [Raw oracle](oracle.mjs) · [Controls](controls.mjs) · [Model records](sessions/) · [Scores](scores.json)

| Meta Muse Ember 1.1 free | Exact stages | Hidden passes | Verified swaps | Complete cycles |
| --- | ---: | ---: | ---: | ---: |
| Smart Queries | 10/10 | 45/50 | 2/2 | 1/2 |
| JavaScript | 10/10 | 50/50 | 2/2 | 2/2 |

## What the model got right

Each author matched queue totals to configuration changes, artifacts and late acknowledgements under two global conditions. Both preserved six artifacts across four queues and counted each queue's delay once. The decision totals were 532, 608, 704, 704 and 532 seconds. The first refresh landed exactly at the 608-second review threshold. Both saved programs switched from Vercel to GitHub without editing and passed all 25 hidden backlog checks.

For appeals, both matched the ordered transaction and dispute identifiers across three sources, including reversed nominations and misleading single-key matches. Both switched from Stripe to Mercado Pago for a global payment failure rate. All visible totals matched, including 4,887 seconds in the final stage, one second below the review threshold.

## What failed

[HuGR creation](sessions/hugr-appeals-create.json) needed a correction for missing join keys. The accepted declaration placed the numeric retry and failure-rate filters inside `require`. Hidden input `gate` has exactly two delayed retries. The requested threshold is strictly greater than two. This should produce a valid empty report. HuGR withheld the report instead. The [script](sessions/js-appeals-create.json) returned the correct empty array. Each of the five failed hidden checks comes from the same behavior. All other hidden inputs passed.

Only one structural repair was used. No new scored submission triggered a semantic correction. There was one sample per condition with local synthetic reads and shared adapters. The host knew which artifact to reuse. This experiment does not estimate live reliability or the causal value of a warning.

| Path | Creation | Policy and output edits | Answers | Total tokens | Summed model seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| HuGR | 13,747 | 16,051 | 7,022 | 36,820 | 99.7 |
| JS | 8,724 | 17,936 | 7,015 | 33,675 | 83.6 |

The complete matched backlog cycle used 17,071 tokens for HuGR and 16,695 for JS. The appeals cycle used 19,749 and 16,980. Counts include input and output on failed attempts. The higher setup cost outweighed the cheaper edits.

## Separate recovery experiment and follow-up

After the initial new creations we [specified a separate comparison](https://github.com/gustavomhss/hugr_mcp/commit/68beefb0a964969ee8c6713573462b4d20b46095) on the archived failed pipeline creation. Both sessions received the same initial question and bad query, one edit and one decision. Neither recovered the expected six rows and 201 seconds.

- [Empty report notice](repair/empty.json), 5,449 tokens. The model corrected the row keys but retained the per-job identity condition. No queue passed.
- [Empty report and semantic advice](repair/advice.json), 4,708 tokens. The model removed that condition and five queues qualified. It added row IDs to the original global metadata keys. Scope, project, report and example still had to match, so the join remained empty.

Both answered monitor by coincidence. Neither recovery contributes to the lifecycle score. Independent checks reproduce the previous three identity warnings and the four global join warnings. A separate single-filter control shows four otherwise matching input rows, corresponding to six joined rows. The known empty controls remained empty without suspect filter warnings.

**After scoring**, the default host review gained two additional warnings for inconsistent global fields in composite keys and numeric guards where the user specified empty-result semantics for context filters. [Offline regressions](recovery.test.mjs) detect all five appeals cases and the remaining composite mismatch without modifying the records. No model rerun is claimed for these final changes. The trial pins version 1 of the advice for identical prompt replay. The normal CLI and MCP host use version 2. See the [operator guide](../../../../docs/investigation-pilot/compose.md#check-user-intent).

## Reproduction

With a development install and Node 22, start from the repository root. Offline checks require no secrets.

```sh
cd packages/runtime
base=../../benchmarks/investigation-pilot/lifecycle
node --import tsx --test "$base/third/"*.test.mjs
node "$base/metrics.mjs" --third
```

For a fresh sample of the frozen protocol, set OPENROUTER_API_KEY outside the repository and use a new output directory. Model results can differ.

```sh
out=$(mktemp -d)
node --import tsx "$base/run.mjs" "$out/sessions" --third
node --import tsx "$base/evaluate.mjs" "$out/sessions" --third > "$out/scores.json"
node --import tsx "$base/third/recovery.mjs" "$out/repair"
```
