# Six months of checkout maintenance

Synthetic timeline, starting at the four unchanged reviewed programs from
27dab3d. Keep both the unmaintained counterfactual and cumulative changes.
Each author keeps their original model and context. No test suite, fixtures
or other authors' answers are available to them. All changes are supplied
through written bulletins, with no holdout feedback. Luna's two programs
failed before any change, so both get one initial debugging pass with the
previous failure symptom. Preserve the starting failures and report the
cost of this pass separately. Astra starts unchanged.

One submission per planned maintenance window. M1 adds fields and changes
provider bindings. M2 rolls out different timestamp units, pagination, and
retry policy. M3 applies incidents without another edit. M4 changes business
and audit rules. M5 changes three more provider response contracts. M6 mixes
versions and outages with no edit. Keep old clients working and retest pristine
month-zero traffic with final code. Count exact reports, actions, wrong clears,
unknown sets, transport calls, extra attempts and edited file sizes. Show
new contract failures separately from the older broken Luna baseline.
A single wrong merchant, field, action or ordering fails the fleet.

Both sides may maintain a reusable response adapter, executing inside an
isolated QuickJS guest immediately over the same synthetic GET service.
Count this work for each side, even for HuGR. It would be unfair to give
the product team free maintenance. The product still runs the real HuGR
checkout readers and planner. No changes to production provider contracts
are implied by the simulated bulletins. This measures a common integration
strategy. It does not estimate vendor reliability, payroll or model billing.

## Frozen results

Each month has six fleet reports with 40 merchant evaluations across them.
Over six months the oracle requires 9 holds, 21 investigations, 6 clears
and 80 unavailable merchant evaluations out of 240. Month zero is excluded.
Incoming uses the last deployed snapshot before that month's bulletin.

| Author and stack | Frozen exact | Incoming exact | Maintained exact | Right action | Missed holds | GET attempts | Extra attempts | Source tokens edited |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Astra with HuGR | 8 | 20 | 36 | 36 | 0 | 3,687 | 357 | 1,416 |
| Astra raw | 8 | 20 | 36 | 36 | 0 | 3,390 | 342 | 1,299 |
| Luna with HuGR | 0 | 0 | 0 | 21 | 9 | 3,687 | 357 | 1,659 |
| Luna raw | 0 | 0 | 0 | 0 | 9 | 2,256 | 410 | 1,510 |

Both Astra programs scored 6/6, 1/6, 6/6, 0/6, 1/6, 6/6 before the
respective maintenance windows. Both retained 6/6 on the initial traffic
with the final code. Neither issued a false clear. Both missed seven
holds if left completely frozen. Astra retained the same saved query
digest throughout. The raw program also handled the changing bindings.
No separate model runs were needed for any replay.

Luna's startup attempts changed 288 source tokens with HuGR and 18 raw.
Both still scored 0/6 at startup. Its maintained raw program violated the
transport contract on all 36 reports, including parameter, window and retry
violations. Its HuGR reducer marked all 240 merchants unknown. Always asking
for investigation happens to match 21 actions. Neither arm establishes the
cost of keeping a working Luna program healthy.

A separate **post hoc** diagnostic in [diagnose.mjs](diagnose.mjs) removes
the provider string `dp` from a numeric check and reads it under its actual
projected name instead of `dprovider`. It changes no adapter, query,
fixture or scored submission. This yielded 33/36 exact, 36/36 actions and
36/36 unknown sets. It localizes a boundary error. There was no paired
debugging round, so this is excluded from the comparison.

[changes.json](changes.json) counts added and deleted source tokens using
[changes.py](changes.py) with tiktoken o200k_base. Astra changed 1,124
adapter tokens and 292 business tokens with HuGR, versus 1,058 and 241
raw. Its final files contain 2,692 tokens including the unchanged 380
token query versus 3,971 raw. This excludes the installed framework and
the common harness. Fewer source tokens left to read do not imply fewer
edits, requests, minutes, or model tokens.

## Can another author consume a fix?

In an exploratory check after scoring, [reuse.mjs](reuse.mjs) replaces
each successful consumer's adapter with each of the other three authors'
frozen adapters. Apply the February and May revisions unchanged. There
are 30 reports for February through June in each pairing.

| Consumer | Luna HuGR adapter | Luna raw adapter | Astra HuGR adapter | Astra raw adapter |
| --- | ---: | ---: | ---: | ---: |
| Astra with HuGR | 30/30 | 30/30 | original | 30/30 |
| Astra raw | 30/30 | 30/30 | 30/30 | original |

All six swaps worked, including adapters extracted from failing programs.
These are 30 recurring cases across six pairings, not 180 independent
problems. The common interface belongs to the benchmark. This does not
show that HuGR uniquely enables reuse, that independent parties can
publish and discover compatible modules, or that the runtime scales under
load. One workflow and one author per arm cannot establish those claims.

## Replay

After workspace installation, from packages/runtime run

```sh
base=../../benchmarks/investigation-pilot/raw/maintenance
node --import tsx --test "$base/replay.test.mjs"
node --import tsx "$base/diagnose.mjs"
```

[Receipts](receipts) keep each month's source hashes, predictions,
references, transport counts and failures. Identical revisions within a case
share a run. The reuse control records per-case metrics and hashes separately.
