# Fleet interval/event association snapshot — qualification evidence

- Existing catalog ID: `cloudflare/connectivity_investigation`.
- MCP name: `cf_fleet_interval_event_association_snapshot`; scope: `offline_snapshot`; successful contract: `hugr/1`.
- Explicit export: `@hugr/cloudflare/fleet-interval-event-association-snapshot`.
- Local provider commit: `d89d773daf85d03ca2faaf628da05f333552b615`; tree `990b4a9ca5204976922c72c832296fd8c3296488`.
- Four-file digest, sorted UTF-8 relative path + NUL + bytes + NUL: `262db968d81e7b1e864a5ff2e473219ba6844431876d97ffeda2eff29cbd525d`.

- [Strict input, findings and analyzer](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_connectivity_investigation/snapshot.ts).
- [Provider tests and boundary fixtures](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_connectivity_investigation/snapshot.test.ts).
- [Full migration contract and legacy assessment](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/cloudflare/src/tools/tl_connectivity_investigation/MIGRATION.md).
- [Complete literal MCP cases](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-cases.mjs) and [official-client assertions](https://github.com/gustavomhss/hugr_mcp/blob/1111bfca1b390b93af6c88568ea107c5b3c363e1/packages/runtime/test/firewall-connectivity-dlp-snapshots.test.ts).

## Operator question and legacy boundary

Which supplied WARP events have an explicit focal-location association with the caller-selected fleet observation intervals, and which numeric differences between each pair of observations are known?

The preserved handler requires DEX data even for disconnection investigation, infers adjacent fleet deltas in received order, uses a fixed count threshold and a fixed 60-second event radius, and can label coincidence as a WARP-triggered failure. Its region filtering does not govern the raw correlation set, optional failures can become empty collections, unknown tunnel state can become degraded, and output can be trimmed. This qualification uses only explicit supplied intervals, event locations and times. The six original files and legacy name `cf_connectivity_investigation` remain unchanged and unqualified. DEX, tunnels, Gateway configuration, reachability and incident causation are outside this contract.

## Strict evidence and independent numeric differences

Every input field is required and every object is strict. Context is scopeAlias, focal locationAlias, capturedAt and exact basis `supplied_fleet_interval_change_events`. Both interval and event sources have complete/partial/unavailable state and at most eight rows; unavailable sources must be empty. Aliases are unique within each independent source namespace and have 1–48 ASCII letters, digits, underscores or hyphens.

An interval retains alias, nullable locationAlias, and explicit previous/current observations, each with nullable observedAt, connectedCount and disconnectedCount. An event retains alias, nullable locationAlias and occurredAt, reportedType connected/disconnected/reauth/other/unknown, and nullable deviceAlias. Known times are integer epoch seconds 1..4,102,444,800; known counts are integers 0..1,000,000,000. No adjacency inference, duplicate-time collapse, resampling or synthetic baseline is applied.

Both collections sort in ASCII alias order without input mutation. Exact case-sensitive focal-location identity yields matched, mismatch or unknown. Each interval preserves previous/current capture offsets, elapsedSeconds, forward/same_time/reversed/unknown order, independently known connected/disconnected count deltas, and the disconnected delta's higher/equal/lower/unknown sign. Count differences remain available for foreign locations, missing/reversed times and unscored associations. Known timestamps preserve future as well as past offsets, bounded by ±4,102,444,799; count deltas are bounded by ±1,000,000,000. A higher current value alone does not establish a temporally valid increase.

## All pair relations and aggregate semantics

Each pair uses exactly the closed window [previous.observedAt,current.observedAt]. Both endpoints are included; equal endpoints are a valid point. A single known bound, reversed bounds or a missing event time does not determine temporal membership.

Pair precedence is: a known nonfocal location on either side gives nonmatch; otherwise two known ordered bounds and a known event time outside give nonmatch even with unknown location; both matching locations and a known event inside a valid window give match; everything else is unresolved. Future timestamps participate normally and degrade only contextual quality. No fixed tolerance or wall-clock filtering is applied.

All matching and unresolved indexes are stored in both directions against canonical row order. Known nonmatches are the complement within the complete supplied domain of up to 64 pairs. Interval presence is observed_match when any event matches, otherwise no_match_in_supplied_selection only for complete events with no unresolved pair, otherwise unknown. Event association is matches when any interval matches; absent a match, a known nonfocal event is does_not_match regardless of interval availability, while other no-match events require complete intervals with no unresolved candidate. Incomplete selections cannot manufacture aggregate absence, and positive witnesses survive partial sources.

Complete empty intervals establish that the supplied domain contains no candidate interval, yielding a real zero association score for supplied events. Partial/unavailable empty intervals keep focal or unknown-location events unresolved; known nonfocal events remain explicit exclusions. Empty events yield null coverage. These are separate facts, not interchangeable placeholders.

The nineteen summary fields count interval observations, known connected/disconnected deltas, all four disconnected sign classes, all four temporal-order classes, events, matched/nonmatching/unknown/determinate events and matched/nonmatching/unresolved pairs. Every supplied row contributes to its descriptive counts. Each event counts once even with several interval witnesses. Score/associationSharePercent is matched events / determinate events ×100 rounded to two decimals; confidence/associationCoverage is the exact determinate/all-events fraction. A nonempty wholly unresolved set gives null share and zero coverage, retaining every interval, event, delta and witness.

Quality is unavailable only when both sources are unavailable. Complete requires both sources complete, matching locations, all four count fields and both ordered nonfuture times on every interval, plus known nonfuture event time, known device alias and non-unknown type on every event. Other is a known type. All other context is partial, independently of numerical coverage. The strict findings validator reconstructs input and recomputes every identity, offset, delta, order, reciprocal index, count, share, coverage and quality value.

## Independent review and provider receipt

The independent reviewer first read the two cases in the root oracle module as data, never executed the module, and recalculated all 72 pair relations before reading source. The scored 6 × 6 case has 3 matches, 21 nonmatches and 12 unresolved pairs; its event totals 2/1/3 yield score 66.67 and coverage 0.5. The unscored case retains 0/16/20 pair totals and six unknown events, null share and coverage 0. All offsets, count differences, nineteen totals and reciprocal indexes agree with the literal expectations.

The original pre-source review SHA-256 is `b85aa36f72cb88e20d9444cb642934bd11b0ade50484e55ee64cd632d2036e29`. The annotated review including the disclosed aggregate-result communication has SHA-256 `dbca486142c0e584abfc79a710cfc316a58ecffee82486133cff25531755b434`. The subsequent source review read all four changed files and all six preserved legacy files, independently verified blobs/digest/log hashes and returned PASS without a blocking finding; review receipt SHA-256 `34240862ac95b571b457c2170b65c2c32ca3d18b43c78c643b52b32786daac8b`. No analyzer, oracle or test was executed by that reviewer. The precise qualification on blindness is retained below.

Local typecheck and the first full verbose Cloudflare suite passed **302 tests in 27 files**, including **41 new tests** and all 261 previous regressions. The provider's separate complete handwritten fixture uses two intervals and six events, shared endpoints, score 60 and coverage 5/6. A full unscored fixture retains independently known count deltas. Further cases cover known exclusions before unknowns, point/reversed/missing intervals, partial positives, complete-empty versus unavailable, future times, independent metadata, canonical order, immutability, all scalar/cardinality limits and forged findings. A documentation-call JavaScript parse error happened before a command or test ran; the actual typecheck and suite passed on their first executions.

| Provider fixture (8 intervals, 8 events, 64 pairs, 48-character aliases) | UTF-8 bytes |
| --- | ---: |
| Dense normalized input | 4,594 |
| Dense future canonical scored envelope | 14,103 |
| Dense past canonical scored envelope | 13,643 |
| Sparse canonical scored envelope | 14,051 |
| Mixed canonical scored envelope | 13,765 |
| Complete unscored outer record | 8,806 |

```text
HUGR_FLEET_INTERVAL_EVENT_ASSOCIATION_BOUND {"tool":"cf_fleet_interval_event_association_snapshot","intervals":8,"events":8,"pairDomain":64,"aliasLength":48,"inputBytes":4594,"denseBytes":14103,"pastDenseBytes":13643,"sparseBytes":14051,"mixedBytes":13765,"unscoredBytes":8806,"providerCalls":0,"providerCallBasis":"source_review_only"}
```

The report clock is 2026-01-01T00:00:00Z. Typecheck log SHA-256: `92c3e7b52367fe63f6aa8154f3865e7afa8a3512c38ab6d596bb540fc3e1ae35`. Full-suite log SHA-256: `fe0157b4ad018c8c75456ad4c69600a3c73232ae3471c1e9ab5bb9ee93baed19`. The maximum domain and all row metadata survive every measured scored/unscored fixture; no test was rerun to extract its marker.

## Candidate, review and publication scope

The corrected published candidate is [`1111bfca1b390b93af6c88568ea107c5b3c363e1`](https://github.com/gustavomhss/hugr_mcp/commit/1111bfca1b390b93af6c88568ea107c5b3c363e1), tree `ff7e3a595f0ea3e1522341b2158173305fd137cf`, based on main96 `b54d6f2e1f459a30789386e9097757f53c6e622c`, tree `565ef7e237d1c483a6984dd1b2e31213f4ff4d92`. Its tree matches the reviewed local correction commit `aff31aa1c427b6a4a7e1a56f2a7a502c78514469`. All sixteen files from the initial candidate remain byte-identical.

Corrected candidate scope is **17 distinct files**: eleven provider files, five isolated runtime files and one narrowly corrected legacy Sentry test file. The three files in each new provider module retain their reviewed handoff blobs. The shared Cloudflare manifest is intentionally the union of the two independent new exports; its composed blob is `637491b10bac490ae18cbe4c4312ab1f267f79ce`, so it differs from each separate Cloudflare handoff. All 18 original handler/test/schema/type/meta/index files belonging to these three snapshot modules remain byte-for-byte unchanged. The separate Sentry correction changes only a test; product source, dependencies, lockfile, workflows, pending designs and live adapters are unchanged.

The root froze six complete literal scored/unscored expectations before reading the analyzers. Their combined 63,256-byte fixture has SHA-256 `bfb0b52ba6291c55300066a0f474c7cf1014249a3ecdbd711cd463ff8e5c76f0`; the five isolated candidate runtime files have sorted-path/NUL digest `8d23dd83ab177350eebd09252c1039ee9e1a3e29ad028a563ddedf54cdf6ecba`. An independent reviewer recalculated both connectivity oracles, including all 72 relations, before reading that implementation. The reviewer then sent aggregate totals to its implementer before the commit closed; the implementer reports source and provider tests were already written and no oracle file was opened or source/test adjustment made from those totals. That explicit qualification prevents a claim of fully blind separation through commit. These reviews are code-agent reviews, not human GitHub approvals.

### Initial failed gate and preserved correction history

The initial candidate `fb6dfc1d038df6e3a8c92cc1bc19d63771374608`, tree `a493b21bbd4d252a911238c5d09e21dcb15a82d9`, matched the locally tested runtime commit `09ff3a3b2bf632b75e4c2176780ac38b0d060ea6`. Its [Foundation run 48932433884](https://github.com/gustavomhss/hugr_mcp/actions/runs/48932433884), number 253, **failed** on one legacy Sentry ranking assertion. Cloudflare **336/28**, Vercel **570/36**, runtime **182/44**, all nine new measurement markers and the **96 scored + 96 unscored + 3 distinction** installation cases passed. Root and the independent reviewer preserved the failed overall receipt; passing individual jobs did not make that gate green. The actual initial checkout was `65f871ee9bb66571425219ed2a2dd24002a24b67`, with main96 and the initial candidate as ordered parents and the matching initial tree.

The failure came from a global substring search for event counts 245 and 87 in the entire report. At the reproduced clock `2026-12-12T04:49:00.000Z`, the earlier impact section contained duration 387041 minutes, so its 87 substring preceded the correctly sorted CSV rows. Only `packages/sentry/src/tools/tl_deploy_regression_report/handler.test.ts` changed: the test supplies that reproducing clock, reverses the input counts, retains the collision and checks the exact CSV header and both complete ranked rows. This tests sorting, rank/title/count consistency and all row metadata without changing the product.

The original assertion was reproduced as FAIL. The first extractor attempt also failed because a multiline end anchor stopped after the header; correcting the extraction to the complete section produced **1 focused PASS**, with 42 other cases excluded by the name filter. That focused receipt is not a full-suite result. Log SHA-256 values are `f3d2a65470877fcc17f3101369fdabe98396744b122d53adf3934f8981a99f41` (original failure), `759d9b60e1630b37cac5d1c345f162fd6dd62f769ea935c38d41c7ded0d16253` (extractor failure), and `39b47e02fa46cf5d79e5a5c357328d2b6fcdd2d87b7fdfd5156de965bd0304d9` (final focused pass). The test blob changed from `7e78d13feb5cc2e70b9d5becc4a9a36f30ffe0f3` to `6300473fe05096a278e6be89e0e0f99533fecc13`; final file SHA-256 is `a9e2dc465b9fac8723f0e328ea1eb76250ad99989a4f1c988942583673f33758`. Independent correction review passed, with receipt SHA-256 `b1d4909e8a34a4c9abfd64dd8113f392e59be54f998c0c9671ac793acc9832c9`, confirming stronger assertions and unchanged product source.

### Revised candidate and separate final gate

[Corrected candidate Foundation CI 48933439698](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698), number 256, attempt 1, passed **18/18 jobs and 190/190 steps**. Root reviewed all eight critical job logs, confirmed all nine complete measurement markers against the original local receipts, and verified actual checkout `fd10850e0b6821aefd16d6ed211b90c1d54b064e`, ordered parents `b54d6f2e1f459a30789386e9097757f53c6e622c` and `1111bfca1b390b93af6c88568ea107c5b3c363e1`, and matching tree `ff7e3a595f0ea3e1522341b2158173305fd137cf`. Root CI receipt SHA-256: `b27838fea92aa5cd40c429ca0fa0492e59537040221cb408e1ef9367e3e04c6b`. An independent DLP code-agent reviewer also read all 18 complete job logs and conclusions, verified all 17 checkout records, ordered parents and matching tree, compared all nine complete markers and the full 96-tool installation record, and confirmed 190 successful steps with no failed or skipped step: **PASS, no divergence**. Independent audit receipt SHA-256: `5ac6f28fbbc586fdb0c42dbaf08ae5b7c093f5fbba2f9c3a2bacd7fbf5940c6d`. No tests or analyzers were rerun for that audit.

| Corrected candidate job | Verified result |
| --- | --- |
| [Cloudflare](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035835) | Typecheck and 336 tests / 28 files PASS; both provider boundary markers identical |
| [Vercel](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035908) | Typecheck and 570 tests / 36 files PASS; provider boundary marker identical |
| [Runtime](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501035816) | Typecheck and 182 tests / 44 files PASS; all six stdio/unscored markers identical |
| [Sentry](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501036013) | Typecheck and 969 tests / 26 files PASS, including the corrected legacy assertion |
| [Standalone production install](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150501000873) | 96 registered, 96 scored, 96 unscored plus 3 distinction cases; both text modes, full evidence parity, unrelated working directory, production dependencies only, all 11 excluded live SDK checks PASS |
| [Foundation aggregate](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698/job/150502101668) | PASS |

The candidate production registry remained **96 tools**; its isolated fixture exposed exactly **three candidates**. These receipts certify that corrected candidate and its 96-tool installation scope. They do not certify the separate final 99-tool registration or installation.

[PR #50](https://github.com/gustavomhss/hugr_mcp/pull/50) tracks the separate final registration, installation and merge gate. Promotion touches five files, one already in candidate scope, and adds nine documentation/evidence files: **30 distinct files** in the final change. Final registration moves **96 → 99 qualified / 108 imported IDs**, leaving **9 unqualified**, and requires a separate **99 scored + 99 unscored + 3 distinction** installation matrix with the same parity and dependency checks. The 96 prior descriptions retain their exact bytes and order. All 128 unimplemented unique designs, one implemented-but-unqualified design (129 design IDs total) and 23 historical REFACTOR names remain separate and unchanged. The local promotion receipt below is distinct from the final 99-tool CI and merge gate; neither the focused fix nor the 96-tool candidate result certifies that later execution.

## Local official-client receipt

Runtime typecheck and **4 tests in 1 file** passed on their first executions against the isolated fixture. The official client exercised discovery, full scored findings, full unscored findings in JSON and Summary, unsupported-input rejection without input echo, and the production CLI's continued exclusion of all three candidate and three legacy names. Both text modes preserve identical structured findings and both compatible unscored error blocks. No literal oracle was adjusted to pass this run.

Runtime typecheck log SHA-256: `179056d86f20ae0ef2941fc12bd18d64dd7f1dc3a160800655b94ff29b3abe30`. First isolated suite log SHA-256: `3161aa54d41d20ef54a2e3303e39f3a554409d1632b33e9af67703cdbb097ee6`. Provider-call counts are based on pure source review, not network tracing.

| Specified MCP object | UTF-8 bytes |
| --- | ---: |
| Full scored JSON MCP response | 20,902 |
| Scored Summary MCP response | 10,409 |
| Identical scored structured content in both modes | 10,014 |
| Complete unscored canonical outer record, identical in both modes | 5,202 |

These runtime measurements use the complete root-authored cases, independently of the maximum-cardinality provider fixtures above. Summary changes only the duplicate successful text fallback. All structured evidence stays present, and both unscored text blocks stay compatible in both modes.

The **20,902-byte full JSON MCP response** is permitted because it duplicates the complete **10,014-byte canonical report** in text and structured content. The canonical report remains below 20,000 bytes, and Summary retains identical structured evidence.

## Local promotion receipt and final gate

After corrected candidate validation, local promotion typecheck and **18 tests / 2 files** passed on their first executions: 4 batch cases plus 14 unscored-boundary cases. The local 99-tool production registry invokes all three new names and rejects the three legacy names. All six scored/unscored runtime markers remain identical to the original isolated receipts. Typecheck log SHA-256: `179056d86f20ae0ef2941fc12bd18d64dd7f1dc3a160800655b94ff29b3abe30`; suite log SHA-256: `c3bb354d486d158c4806d73ef5db1bc6d3c881a65bab03b8811da63e5ca6236b`. Promotion receipt SHA-256: `303f15a5badfc83d296c8132ded8fc6ec10e90d8205bfa8a85e6bf4ec494d97a`.

This is local promotion evidence for those 18 cases. The separate final 99-tool Foundation CI, complete production-only 99 scored + 99 unscored + 3 distinction installation matrix and merge are tracked in [PR #50](https://github.com/gustavomhss/hugr_mcp/pull/50); neither the 96-tool candidate CI nor these local checks certify that later gate.

## Practical limits

The unchanged **20,000-byte limit covers a canonical scored envelope or the complete unscored outer object**, not the MCP response that duplicates that object in text and structured content. Cardinality limits are enforced before analysis, every accepted observation survives, and oversized publication fails explicitly. The listed fixture sizes are not an exhaustive mathematical maximum, token benchmark, latency comparison or proof of superior operational/model utility.

Input syntax does not establish provenance, authorization, consistent normalization or anonymization. Complete means complete within the supplied selection, without certifying upstream paging, account inventory or retention. These pure analyzers load no credentials, read no files, make no provider calls, preserve no history and perform no probe, rule modification or remediation. Live collection, permission handling, retries, rate limits, paging and upstream cancellation remain outside qualification. Shared runtime admission and cooperative cancellation remain unchanged. MIT, free, standalone, self-hosted use is preserved.
