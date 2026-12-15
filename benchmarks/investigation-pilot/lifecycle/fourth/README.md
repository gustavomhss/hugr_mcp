# Three authoring interfaces on one data plane

Frozen before inference. One run of meta/muse-ember-1.1:free per arm and story.
Each request starts a new conversation. All arms see the same selected source
contracts and natural-language rules. Only format instructions and the previous
artifact differ. Order rotates by story and stage. No reference reaches a prompt.
The model writes TypeScript builder expressions, block YAML (the standard parser
also accepts JSON), or synchronous JavaScript in QuickJS. All use HuGR adapters
on synthetic inputs. Scripts receive normalized data, portable binding and paging.
This measures composition after discovery, without a provider integration task.

Create, reuse with new data, change policy, change provider, then extend the
output and halve page size. Reuse and substitution forbid edits. The other
stages allow one retry after rejection or advisory review. Empty reports
receive review in every arm. The two planner arms also receive the built-in
semantic and zero-match diagnostics. Never show a solution or score.

A complete story requires all five exact reports and answers, unchanged digest
and equivalent rows across the provider change, and 25 exact hidden report
checks. Compare typed multisets including duplicates. Distinguish withheld and
empty. Hidden variants exercise boundaries, no matches, missing coverage,
excess fan-out, and a global prerequisite. Count all reported prompt and
completion tokens including corrections. Separate setup, maintenance, answers
and the sum on jointly exact visible stages. No inference on hidden fixtures.

## Observations

[Protocol frozen at 6079ce4](https://github.com/gustavomhss/hugr_mcp/tree/6079ce4432c630582d6e2cc3c073849c490dccf7/benchmarks/investigation-pilot/lifecycle/fourth).
56 real calls across [30 stage records](sessions) with [offline scores](scores.json).

| Format | Complete | Exact stages | Hidden reports | Swaps | Create tokens | Edit tokens | Answer tokens | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TypeScript SDK | 1/2 | 8/10 | 40/50 | 2/2 | 17,263 | 21,846 | 7,071 | 46,180 |
| YAML | 1/2 | 5/10 | 42/50 | 1/2 | 16,905 | 24,202 | 6,810 | 47,917 |
| JavaScript | 1/2 | 5/10 | 40/50 | 1/2 | 15,011 | 30,037 | 6,249 | 51,297 |

- Rollback. JavaScript completed the entire story. The SDK received an array
  instead of an output map twice, blocking creation and reuse. It recovered at
  the policy edit. YAML requested success/failure where the rehearsal returns
  pass/fail and reported an empty result through every stage.
- Reconciliation. Both planner arms finished. The script divided an existing
  fraction by its sample count and returned false zeros. A valid empty or
  withheld result on an alternative fixture can still score on hidden data.
- No stage was exact across all three formats. On the five matching SDK/YAML
  stages, tokens were 23,108 vs 19,846. On the three matching SDK/script
  stages they were 13,345 vs 11,067. These small conditional subsets do not
  establish a cost advantage. Ten SDK checks lacked an executable artifact.
  The other 40 were exact. Both other arms executed 50 hidden checks each.
- Post-trial fixes preserve nullable enum domains in generated types, CLI
  catalog and predicate checks. The CLI also explains list-shaped projections.
  These changes have offline coverage only. No model answer was replaced.

From packages/runtime, reproduce the scores without network access.

```sh
base=../../benchmarks/investigation-pilot/lifecycle
node --import tsx --test "$base/fourth/"*.test.mjs
node "$base/metrics.mjs" --fourth
```

For new inference use a fresh directory and an authorized OpenRouter key in
the environment. The runner sends simulated tasks, public contracts and
prior model-authored artifacts to the configured model.

```sh
node --import tsx "$base/run.mjs" /absolute/new-directory --fourth
node --import tsx "$base/evaluate.mjs" /absolute/new-directory --fourth
```
