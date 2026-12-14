# EFF checkout candidate — implementation increment

The source checkout implements EFF-03 (joint capacity plan) and EFF-02 (RDS economic review priority). It does not register them in the stable catalog or change the six public investigation contracts. EFF-01, EFF-05 and other integrated/backlog proposals remain out of implementation scope.

- Pure deterministic engine: `packages/runtime/providers/efficiency-decisions.mjs`.
- Host-bound composition: `packages/runtime/providers/efficiency-investigations.mjs`. The existing collection session exposes a private dependency callback for validated normalized observations only; no new API operations, endpoint overrides, credential or command inputs. Each of the two required sources is collected once, concurrently, under the same deadline, with no retries. A denied billing opt-in is not silently replaced with a new usage-only collection.
- Checkout-only entry: `packages/runtime/bin/local-efficiency.mjs`; no release or registration.
- Candidate suite compares all 60 frozen selected-decision oracles from `casos.json` against the code (state, decision, numerical fields, blockers, abstention reason and rows; the descriptive supported reason and human action are not byte-for-byte assertions). It also tests invariants, simulated existing transport, rejection, expiration and MCP client discovery. No live credentials or production account calls are used. The remaining 15 cases concern cost-anomaly extensions or backlog and are not implemented.

## Explicit opt-in

Install the repository dependencies as documented in the pinned README. Prepare one private host case (absolute path). First run:

```sh
node packages/runtime/bin/local-efficiency.mjs --plan /absolute/private/efficiency.json
```

The preview performs structural and scope validation only, does not check credentials or call providers, and shows the two selected source IDs and the Cost Explorer consent flag. Then, only if you are authorized to read those resources, run the candidate through an MCP client using the executable Node and arguments:

```text
/path/to/repo/packages/runtime/bin/local-efficiency.mjs
--serve
/absolute/private/efficiency.json
```

Provide the usual environment credentials through your MCP host. Do not put secrets in the JSON. The single selected tool takes only `{}` or `{"detail":"evidence"}`; the two modes share the same bounded evidence. Restart for a new snapshot. Expired snapshots cannot be interpreted as current. The stable launcher remains separate.

## Case structure (synthetic identifiers, illustrative values)

The following is a template, not a runnable live example. Dates are historical synthetic seconds; replace with a complete, recent authorized measurement window and an approved, still-valid plan. The host must verify actual service identity and assumptions before setting attestations true.

```json
{
  "version": 1,
  "question": "investigate_joint_capacity_plan",
  "scope": {"service":"shop","environment":"production","caseId":"capacity","start":1699999820,"end":1700000000},
  "plan": {
    "planRevision":"p1","nRequested":3,"slotsPerWorker":10,"regionalFloor":100,
    "baseReservation":40,"validUntil":1700000600,"effectiveFrom":1699999820,
    "bindingAttested":true,"limitsStableSince":1699999820,"simultaneousAdditiveDemand":true,
    "maxAgeSeconds":300,"maxCollectionSkewSeconds":120
  },
  "aws":{"connection":{"accountId":"123456789012","region":"us-east-1"},"scopeAlias":"west","targetName":"demo-orders"},
  "peakBasis":"instantaneous",
  "supabase":{
    "ref":"abcdefghijklmnopqrst","requested":3,"maxAgeSeconds":300,
    "pools":[{"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","pool":"app","reserve":10,"perReplica":15}],
    "peakWindow":{"start":1699999820,"end":1699999940,"cadenceSeconds":60},
    "readings":{"ref":"abcdefghijklmnopqrst","samples":[
      {"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","at":1699999820,"used":60},
      {"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","at":1699999880,"used":60},
      {"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","at":1699999940,"used":60}
    ]}
  }
}
```

The Lambda selector uses direct regional inventory (up to 26 functions) and requires authority to inspect the complete regional reservation partition. The Supabase API provides pool configuration; usage history is independent host evidence, not a provider-returned peak. Only additive simultaneous constraints are modeled. For this increment, evidence is inline in the private host case; automated file binding and larger regional batches are future work.

```json
{
  "version":1,"question":"investigate_rds_economic_review_priority",
  "scope":{"service":"shop","environment":"production","caseId":"rds","start":1699747200,"end":1699999880},
  "policy":{"revision":"r1","lowCpuBps":2000,"thresholdPercent":10,"horizonSeconds":300,
    "responseLeadSeconds":120,"maxStorageAgeSeconds":120,"maxCpuAgeSeconds":172800},
  "bindingAttested":true,
  "aws":{"connection":{"accountId":"123456789012","region":"us-east-1"},"accountAlias":"west","databases":[
    {"id":"store","name":"store-db","resourceId":"db-ABCDEFGHIJKLMNOPQRSTUVWXYZ","stableSince":1699747200}
  ]},
  "cpuDayStart":1699747200,"storageAsOf":1699999800
}
```

RDS uses an explicit immutable resource ID in both collectors; stability is an independent host attestation across the selected day and recent measurements. Without cost consent the collector uses `usage_only`; monetary ranking is absent, not zero. To opt in to potentially billable Cost Explorer reads, each database needs a distinct `tagValue` and the case needs `"cost":{"exclusiveAllocationTag":"Allocation","acceptCostExplorerCharges":true,"tagValueExclusivityAttested":true}`. The attestation means the tag value is unique to the selected database for the requested period; it does not prove that every RDS bill line is tagged. The query returns observed unblended cost for selected resource-tagged lines only. Shared and unattributed portions of the wider RDS bill are explicitly **not collected**, not zero. Monetary ranking is limited to the selected tagged resources. The amount is observed attributed cost, never savings. If billing access is denied, explicitly prepare a new usage-only snapshot; the candidate does not retry or broaden access.

## Qualification boundary

The candidate has no infrastructure mutations, new provider permissions, releases, billing guesses or automatic remediation. The Linux candidate workflow is scoped to `codex/sq-05-efficiency`. Stable publication and promotion require independent review, a green full Foundation gate and explicit selection after consolidation. Comparative operator usefulness, real-account compatibility, complete adversarial fault matrix and live performance remain unqualified. The 60 literal cases are synthetic oracles, not a production benchmark.

## Qualification receipt — Linux candidate, 2026-12-14 UTC

**Result: PASS within the isolated candidate scope.** The qualified implementation is [`2110979aa73eb30bc7ff20fedede8ae2903bab6a`](https://github.com/gustavomhss/hugr_mcp/commit/2110979aa73eb30bc7ff20fedede8ae2903bab6a), tree `c9c3fcf4cc37df63b4012d9f932d6db37824931f`. The following receipt is documentation only and does not change that tested implementation.

- Initial run [49198786748](https://github.com/gustavomhss/hugr_mcp/actions/runs/49198786748), commit `f5a189ea67d2ec24583e3716de10f0217377c425`: 69/71 candidate tests passed; two capacity-composition integration tests failed. The fixed-task binder produced structurally equivalent evidence with reordered object properties; the EFF adapter incorrectly compared serialized JSON strings. The correction uses structural equality, retains digest verification, and strengthens failure diagnostics. No frozen oracle or acceptance assertion was removed or weakened.
- Requalification [49201793708](https://github.com/gustavomhss/hugr_mcp/actions/runs/49201793708), job [151360827306](https://github.com/gustavomhss/hugr_mcp/actions/runs/49201793708/job/151360827306): SUCCESS. The checkout log independently identifies the exact corrected commit above. Frozen production-dependency installation succeeded on Ubuntu with Node 22.
- EFF candidate suites: **71 tests passed, 0 failed, 0 skipped** (including all 60 selected-decision oracles and simulated collector / MCP integration).
- Existing diagnostic and investigation regression suites: **73 tests passed, 0 failed, 0 skipped**.
- Stable stdio smoke: **6 investigations, 2 output modes, 24 parity calls and 5 boundary cases**, plus scoped rejection checks; PASS.
- Combined Node test count: **144 passed, 0 failed, 0 skipped**. The stdio smoke receipt is reported separately, not added to that count.

The candidate diff relative to `4f61575dbb184f7feb83ac0823eaa9cd0eb2cd84` remains restricted to the isolated EFF launcher, analyzer, adapter, tests, qualification workflow, implementation documentation and a three-line opt-in observation hook in the existing session collector. The stable registry, six existing investigation contracts, provider operation allowlists, frozen specifications and cases remain untouched by the implementation increment.

**Disposition before integration:** the isolated candidate passed its own qualification. The full Foundation and standalone distribution gates were still pending at that point. Stable registry promotion, independent comparative operator benchmarks and real-account qualification remain separate gates. EFF-01 / EFF-05 extensions and deferred proposals remain outside the implemented scope. No merge or release was performed.

## Foundation integration handoff — PR #97

The candidate is submitted for integration review in [PR #97](https://github.com/gustavomhss/hugr_mcp/pull/97). The main revision observed at opening was `83177259e33ee6831b9105cce36c7a00ac8986f7`; GitHub reported a clean, mergeable draft. The first documentation-only receipt commit `ddfb4295171f036101ce151719ce83f389a56e10` carried a CI skip marker, so no PR Foundation run was observed on that head. The subsequent code head `e04ffb770a0cd1780e92b3891e87a7e2df369703` triggered both the candidate and full PR Foundation workflows. Their results are recorded below. The earlier 144-test candidate run remains a separate, historical receipt. The PR remains isolated from stable registration and release.

## Integration review correction: reproducible decision evidence

The first candidate receipt established correctness on synthetic fixtures but the report did not retain every operand required to recompute the decision without the private host case. This increment adds a bounded, typed `reviewInput` alongside `scope` and `answer`. It preserves approved policy/plan values, sanitized normalized observations, coverage and transport gaps; it contains no raw provider payload, credential, account identifier, project reference or native resource name. The adapter recomputes its decision from the report operands before discovery. Integration tests replay both supported and inconclusive reports and check concrete operands. No new API calls, permissions, or stable contract changes; the existing observation-envelope limit remains in force. This is a self-review correction, not independent external review. Earlier CI receipts remain historical evidence for their exact revisions; both candidate and Foundation gates must be repeated for this changed implementation.

## Final integration receipt — 2026-12-14

**Qualified implementation head:** `e04ffb770a0cd1780e92b3891e87a7e2df369703`. The implementation and its typed replayable evidence passed the candidate workflow [#49205340835](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205340835): 71/71 candidate tests and 73/73 existing diagnostic/investigation regressions, with zero failures or skips. The checkout log records this exact SHA.

The full pull-request Foundation workflow [#49205345448](https://github.com/gustavomhss/hugr_mcp/actions/runs/49205345448) completed successfully: **21/21 jobs passed**, including inventory/CI planning, kernel/shared protocol, experimental decision artifact, every workspace, standalone production installation, standalone distribution artifact and final Foundation gates. The standalone job built and exercised source and compiled launchers; descriptor parity passed, all 108 stable diagnostics were qualified/invoked in its broader smoke evidence, and the six stable investigations stdio smoke passed with two output modes, 24 parity calls and five boundary cases. These are repository-wide regression receipts, not claims that the two EFF candidates were live-tested against customer accounts.

The latest implementation increment also makes each EFF report independently replayable from bounded sanitized `reviewInput` plus its scope. The adapter recomputes the report answer before exposing the MCP tool; integration tests replay supported and inconclusive reports. The replay inputs intentionally contain no raw provider response, credentials, account IDs, project refs or native resource names. The source digests identify captured records; they are not cryptographic signatures or proof of authorization.

**Remaining governance gates:** an independent human review has not yet been recorded. The PR has no review submissions, inline threads, CODEOWNERS file or requested reviewer at this receipt. Marking it ready for review does not constitute approval. No merge, stable registry promotion or release has been performed. Live-account qualification and comparative operator benchmarking remain out of scope.

## Adversarial evidence hardening

- EFF-03 now retains the exact operator-attested plan binding, plan effective time and capacity-stability start. EFF-02 retains the binding attestation, the stability start per database and whether identity was checked against a pinned immutable RDS resource ID. These fields make premises reviewable; they are operator attestations, not cryptographic signatures or independent policy approval.
- Optional Cost Explorer failures are isolated from CPU collection. Authorization, rate-limit, timeout and bounded transport failures mark billing unavailable and stop further Cost Explorer calls, while preserving independently collected CPU/inventory evidence. The report distinguishes `not_requested`, `billing_unavailable`, `billing_partial` and complete exclusive attribution, alongside shared/unattributed totals and conflicts when available. A failed bill read is never converted to zero.
- An exact-period Cost Explorer amount of zero is retained as observed zero, not mistaken for a missing charge. This corrects the underlying RDS collector behavior used by EFF and has a dedicated regression test.
- These changes add no API operations, permissions, retries or billing inference. The candidate and Foundation gates must be rerun on this new code revision.

## Follow-up correction to the billing-isolation regression

The first CI run after this hardening caught an over-escaped decimal validation regex in the collector patch and an incorrect test expectation: the fixture's storage threshold is already inside the review horizon, so `storage_first` correctly outranks `economic_review` even when CPU evidence is preserved. The regex is corrected to validate ordinary decimal amounts; the assertion now checks both the storage-first decision and the preserved CPU observation. No oracle or production threshold was relaxed.

Malformed or incomplete Cost Explorer payloads (for example a continuation token, mismatched period or invalid unit) remain fail-closed and invalidate the combined collector result. Only typed transport failures are downgraded to `billing_unavailable`, preserving the independent CPU observations; malformed data is never reclassified as an ordinary permission gap.

The EFF-03 report explicitly labels Supabase pool usage and peak readings as `host_supplied`, while identifying pool configuration as provider API evidence. This prevents a composite source digest from being mistaken for an API-measured historical peak.

## Cost attribution boundary

EFF-02's Cost Explorer filter reads the selected database's exclusive tag value. It can rank observed unblended cost for the selected tagged resources when the operator attests that the tag value is unique. It does not query the whole RDS service invoice, reconcile all RDS lines or calculate shared/unattributed spend. Those two coverage dimensions are therefore returned as `not_collected` with null amounts, never as zero. `monetaryRankScope` is explicitly limited to selected resource-tagged costs. A separate bill-wide allocation query remains future work.

## Final candidate and Foundation receipt — 2026-12-14

The code revision `d2e0668839b9d5285f71d818e25c5de11dbecd12` passed [candidate qualification #49322668646](https://github.com/gustavomhss/hugr_mcp/actions/runs/49322668646): 71/71 EFF tests, 75/75 existing provider/investigation regression tests, zero failures or skips, plus the six-investigation stdio smoke (two output modes, 24 parity calls, five boundary cases).

The same revision passed [full PR Foundation #49322684979](https://github.com/gustavomhss/hugr_mcp/actions/runs/49322684979): **21/21 jobs succeeded**, including final Foundation gates. The PR merge-ref checkout was `1c95ec0f28f83bfe3301805b138b231af492e606`, whose parents were current `main` `1d6919157db06d4520f133e909004bcbfdc17e9a` and the EFF head above. This verifies integration against the then-current main, not just the isolated branch.

The following commit updates specification wording and adds assertions that the public report explicitly says whole-bill shared/unattributed spend is `not_collected`; it does not change runtime logic. Candidate and Foundation gates are being rerun on that final documentation/test head before the PR is marked ready for review.

## Current-main qualification refresh — 2026-12-14

The final documentation/test head `96b12f6011a9ae4448ac706956091169abbe4e39` passed Foundation [#49324178333](https://github.com/gustavomhss/hugr_mcp/actions/runs/49324178333), 21/21 jobs; the standalone checkout log identifies merge ref `17d28726aa4b7cbe436503e50e9c35ff1162da38`, with main `1d6919157db06d4520f133e909004bcbfdc17e9a`. Main has since advanced through the 1.2.0 release. Against main `26700b34c70696fa4479198ac9a007eaa2442e1e`, the three modified shared files (`aws-records.mjs`, `aws-records.test.mjs`, `session.mjs`) retain their original merge-base blob identities, and the PR remains mergeable. This documentation-only refresh triggers the existing dedicated EFF qualification and a new Foundation PR run against current main. Historical receipts are not current-head approval. The two opt-in candidates, frozen fixtures, independent review requirement, catalog, release and live-account boundaries remain unchanged.

## Integration receipt — merged 2026-12-14

**Status: merged into main as two opt-in checkout candidates**, not a stable catalog registration or a new release. [PR #97](https://github.com/gustavomhss/hugr_mcp/pull/97) was merged at 17:52:09 UTC with explicit owner authorization, producing [`bf3374ef220d43b4c695077d6c5c02a4ff908188`](https://github.com/gustavomhss/hugr_mcp/commit/bf3374ef220d43b4c695077d6c5c02a4ff908188).

- Integrated candidate head `651d89ed662989b620db806ab1cf0ae4e52048b2` incorporates main `c2cac68591df0331df4bb032ade89a3bb98cd795`. A three-tree comparison verified the 13 EFF paths and preserved all 2,698 non-tree entries of the combined tree (no conflicts or unrelated changes).
- [EFF qualification #49352142515](https://github.com/gustavomhss/hugr_mcp/actions/runs/49352142515): **71/71 EFF tests and 75/75 existing regression tests passed**, zero failures/skips; all six stable investigations also passed stdio smoke (two modes, 24 parity calls, five boundary cases).
- [Foundation #49352156779](https://github.com/gustavomhss/hugr_mcp/actions/runs/49352156779): **21/21 jobs passed**, including final Foundation gates. Checkout log identifies merge ref `4dd154df37440bb5c7742c010a91124eb6b94290` and the integrated head above.
- The intervening main change, `7dc273295f7e44cac359afdf58a5b9a420ac1457`, was documentation only (README and PERF guide/index). The final merge diff was checked: exactly the 13 intended EFF files, no unexpected paths. [Foundation post-merge #49353075025](https://github.com/gustavomhss/hugr_mcp/actions/runs/49353075025), on the actual merge commit, was not yet complete when this receipt was prepared; inspect the linked run for its final result.
- No independent formal review submission was recorded before the authorized merge. No live-account proof, comparative operator benchmark, whole-invoice allocation, stable catalog promotion or package release was claimed. The existing six investigation contracts and provider operation allowlists remain unchanged; EFF-01/EFF-05 and other deferred proposals remain outside the implemented scope.

The earlier qualification receipts are retained as historical provenance. This final receipt supersedes their pre-merge disposition.
