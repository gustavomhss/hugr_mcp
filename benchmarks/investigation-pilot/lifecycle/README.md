# Can a model maintain a query as reliably as its own JavaScript?

Meta Muse Ember 1.1 wrote **both** implementations from scratch. Each had to survive new data, a business rule change, a provider substitution without rewriting, and a breaking change to the output. The host reused source across independent requests. No example solution or expected answer appeared in a prompt.

- **Release review** joins build hashes, configuration changes, rehearsal regressions, artifact sizes and late acknowledgements under a route p95 condition. A changed rehearsal parameter disqualifies a regression. The new rule requires a shrinkage greater than 65 bytes and an acknowledgement over 135 seconds late. The decision flips at 977 seconds. Sentry yields to CloudWatch for latency.
- **Billing review** joins price migration, verified disputes, confirmed replay errors and late transfers with a paid order measurement. Keep every dispute × error pair, withhold above eight, count each purchase once for the final total. A rule change reverses the discrepancy sign. The decision flips at 211 centavos. Only the paid order measurement moves from Stripe to AbacatePay. Other Stripe diagnostics stay bound.

[Protocol](PROTOCOL.md) · [Input generator](world.mjs) · [Independent oracle](oracle.mjs) · [Operator controls](control.mjs) · [Grading](evaluate.mjs)

## Two rounds, reported separately

The [initial study](https://github.com/gustavomhss/hugr_mcp/commit/d069dec1a0ace6ffea8472971de8254f6374315d) used a compact schema and embedded the MCP guide in the file prompt. The guide showed a wrapper while the file reader required the compose operation at the root. All 12 HuGR attempts failed at that boundary. The JS release script required optional configuration evidence and produced empty reports. The billing script excluded synthetic data. Three action matches and 25 hidden passes illustrate why counting actions, empty reports or withheld results alone can be misleading.

The [follow-up](https://github.com/gustavomhss/hugr_mcp/commit/662bd121768d852765a43075c371da9885a45a92) started from scratch on the **same cases** after the initial creation failures. Both arms received richer public contracts including availability, optional fields, values and data modes. The HuGR prompt supplied the file grammar and clarified path scope. This diagnostic changes two factors together. It cannot isolate their effects or serve as a fresh blind sample.

| Run | Complete cycles | Executed | Exact rows | Action alone | Exact end to end | Hidden passes | Provider swaps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial HuGR | 0/2 | 0/10 | 0/10 | 0/10 | 0/10 | 0/50 | 0/2 |
| Initial JS | 0/2 | 10/10 | 0/10 | 3/10 | 0/10 | 25/50 | 0/2 |
| Detailed HuGR | 1/2 | 8/10 | 8/10 | 8/10 | 8/10 | 40/50 | 2/2 |
| Detailed JS | 2/2 | 10/10 | 10/10 | 10/10 | 10/10 | 50/50 | 2/2 |

Hidden scores count five planned inputs per stage, including blocked ones. In the detailed run, every executable artifact passed all five. The ten missing HuGR passes came from one failed creation and the resulting blocked reuse. A completed lifecycle requires all five visible stages, both locked replays, the verified swap and all 25 hidden checks.

**JS won on completion.** In [billing creation](full/hugr-credit-create.json) HuGR reported an invalid metric first. Repair exposed the missing join key on the first source. One correction was allowed. The JS program [created the report](full/js-credit-create.json) and [reused it](full/js-credit-reuse.json) at exactly 211 centavos over three purchases and seven pairs. HuGR recovered with a [fresh declaration](full/hugr-credit-policy.json) when the rule changed. A useful next test would surface all independent authoring errors together, including required join keys, before spending a repair.

**Both handled the release lifecycle.** In the detailed round, each returned the same totals of 1,774, 1,780, 976, 976 and 970 seconds. The new rule came within one second of triggering review. The two provider substitutions preserved the artifact digests and projected values apart from provider identity in both arms. The script received the same portable measurements, so provider portability here is shared infrastructure.

| Run | Calls | Rejected attempts | Creation tokens | Rule and output edits | Final answers | Total tokens | Summed request seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial HuGR | 12 | 12 | 19,682 | 40,983 | 0 | 60,665 | 229.3 |
| Initial JS | 16 | 0 | 13,058 | 20,437 | 4,496 | 37,991 | 123.3 |
| Detailed HuGR | 15 | 2 | 10,870 | 14,055 | 8,076 | 33,001 | 121.7 |
| Detailed JS | 16 | 0 | 9,631 | 16,235 | 10,243 | 36,109 | 117.9 |

Comparing total spend alone rewards missing work. On the only complete matched lifecycle, release, HuGR used **14,871** tokens and JS **17,372**. The locked data refresh used 830 tokens for each and the unchanged provider switch 771 each, entirely in the final answer. The difference came from writing and editing. Across the eight jointly correct stages, HuGR used 26,080 tokens and JS 29,593. That subset excludes the failed billing creation and its consequences. One sample per condition cannot establish a general advantage.

[Initial scores](initial.json) · [Initial responses](sessions/) · [Detailed scores](documented.json) · [Detailed responses](full/)

## Scope and reproduction

The host knows which artifact to reuse. It also supplies normalized reads, paginates script output and presents every page to the model. The comparison isolates composition and maintenance over shared adapters. It excludes search, live credentials, production transport, script integration work and the cost of building those adapters. The model gets a single repair for structural failures. No feedback about the scored rows or decisions is supplied. The JS programs are untrusted data executed only in a fresh, bounded QuickJS WASM guest. QuickJS is a development dependency.

The second round stalled during the billing rule change, after ten complete stage records. Node reported an unsettled top-level await. The driver resumed from the first missing response, verifying previous prompts and results without asking for replacements. The interruption has no recorded completion. Counts and timings cover returned calls only.

From a development checkout with a frozen pnpm install and Node 22, run the following commands. The tests require no credentials. They check the 60 controls, replay accepted and rejected attempts, verify the locked artifacts, regrade each hidden input and compare with the saved scores. A passing replay means the observations reproduce, including the failures.

```sh
cd packages/runtime
base=../../benchmarks/investigation-pilot/lifecycle
node --import tsx --test "$base/replay.test.mjs"
node "$base/metrics.mjs"
```

For a new sample, configure OPENROUTER_API_KEY outside the repository. Use a new directory for each run. Append `--resume` only to continue an interrupted run with identical settings. Model responses may vary.

```sh
out=$(mktemp -d)
node --import tsx "$base/run.mjs" "$out/initial"
node --import tsx "$base/evaluate.mjs" "$out/initial" > "$out/initial.json"
node --import tsx "$base/run.mjs" "$out/full" --full
node --import tsx "$base/evaluate.mjs" "$out/full" --full > "$out/documented.json"
```

[Second paired trial with new pipeline and settlement problems](second/README.md)

[Third paired trial with aggregate queues, composite appeals and semantic review](third/README.md)
