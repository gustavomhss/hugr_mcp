# Supabase operator questions

Use [these synthetic selections](./supabase.examples.mjs) as host options. Each MCP call takes `{}`. Keep `ref` fixed to an authorized 20-letter project reference. Use Unix seconds, non-sensitive aliases and explicit coverage. Array positions in results start at zero. Only the named evidence fields below can come from an independent evidence file. Check the source aliases, coverage and export times before use.

Hybrid reads require `SUPABASE_ACCESS_TOKEN` with the indicated permission. Each performs one project-scoped read using the [Management API](https://api.supabase.com/api/v1-json). Unexpected continuation, denied access, malformed required responses and inconsistent scope abort collection. No writes, connection attempts to reviewed addresses or automated remediation occur. Synthetic tests have no live credentials.

## API reads with independent evidence

- **supabase/jwt_rotation_scope** reads [functions](https://supabase.com/docs/reference/api/v1-list-all-functions) with `edge_functions:read`. Supply `policy` with a revision and up to 48 rules keyed by function ID. An exception applies only to a known mismatch before its exclusive expiry. Missing flags, missing functions and removed functions stay unresolved. Up to 500 returned rows are accepted. Extra rows are counted outside policy. The check covers reported settings only.
- **supabase/network_threat_view** reads [network restrictions](https://supabase.com/docs/reference/api/v1-get-network-restrictions) with `projects:read`. The beta endpoint must report an allowed, applied configuration and an IPv4 list. Supply `inventory` with up to 64 reviewed labels and IPv4 addresses, and `proposal` as a manifest or `"pending"` for the provider's pending list. To compare two exports locally, add `baseline` with the same manifest structure as the proposal. Each list accepts up to 256 CIDRs. A miss in a partial list remains unknown. The output gives literal set membership only, including for empty lists. IPv6 and connectivity are outside scope.
- **supabase/replica_scale_readiness** reads [pool limits](https://supabase.com/docs/reference/api/v1-get-pooler-config) with `database:read`. Set the requested additional application replicas, maximum reading age and up to 24 pools. Supply `readings` at one instant keyed by identifier, mode and side. As in [pool diagnostics](../supabase.md), use the client maximum for client usage or default pool size for a single default-sized server pool. Ensure the limit still applies and the per-replica cost is the peak incremental usage for that same scope. The minimum whole-replica budget across selected pools binds the plan. A stale reading or missing cost withholds the maximum. A known excess still rules out the request. No throughput prediction.

## Local defaults with optional API reads

- **supabase/edge_deploy_readiness** uses `first` and `second` from distinct CI runs of one function. Include the full Git revision, hashes of resolved dependencies and build parameters, package bytes and SHA-256, and up to 64 file aliases with hashes per run. Use null for unknown hashes. Hash the same artifact contents in each job. Missing or differing inputs suspend repeatability. File differences remain visible even with equal package sizes. Identical files alone cannot certify the archive.
- **supabase/session_compromise_assessment** uses `profile` and `logins` from one authorized account. Export only opaque aliases and times for up to 32 identities and 128 events. Never supply subjects, tokens, emails or message bodies. Each event needs exact owner and identity references to link. Provider equality and equal timestamps never establish ownership. The comparison uses the half-open window from start through end exclusive. Delta equals identity time minus profile time. Source row indexes identify links at either timestamp, other linked events and ambiguous events. This cannot establish compromise.
- **supabase/storage_compliance_snapshot** uses `expected` and `observed` for the same bucket, instant and ordered key space. Use stable numeric boundaries shared by both exports, independent of returned row order. Each manifest takes up to 32 half-open intervals in bytes with at most 100 trillion bytes per interval. A complete export must cover all intended ranges, including empty ones. The host attests that coverage. Overlap, partial coverage, empty comparisons, unmatched boundaries or missing bytes suspend totals. Separate shortages and excesses prevent offsetting discrepancies from disappearing.

### Compare the latest deployed Edge package

With `edge_functions:read`, set `source` to `deployed_ezbr`. The [function metadata GET](https://supabase.com/docs/reference/api/v1-get-a-function) supplies the latest active deployment's `ezbr_sha256`. The returned ID, slug and version must match the selected CI run. Require 64 lowercase hex digits. If CI also provides a second package hash, it must agree. No function code is downloaded.

```json
{
  "ref":"abcdefghijklmnopqrst","fn":"worker","source":"deployed_ezbr",
  "functionId":"f1","slug":"worker-prod",
  "first":{
    "ref":"abcdefghijklmnopqrst","fn":"worker","run":"ci7","coverage":"partial",
    "bytes":1200,"artifactSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "files":[],"revision":null,"dependenciesSha256":null,"parametersSha256":null
  },
  "second":{
    "ref":"abcdefghijklmnopqrst","fn":"worker","run":"ci8","version":8,"coverage":"partial",
    "bytes":1200,"files":[],"revision":null,"dependenciesSha256":null,"parametersSha256":null
  }
}
```

Only use this mode when both CI records describe the **same EZBR packaging format** as the deployment. CI must establish the association between run and version, byte count, file list and inputs. A source ZIP digest cannot substitute for an EZBR digest. This example leaves repeatability inconclusive because inputs are unknown. To compare successive deployments with [history](../history.md), replace `first` with `"rolling":true`. Each subsequent capture for the same function ID and slug requires a distinct run and a strictly higher version. Local history remains separate.

### Administrative metadata through the read-only database endpoint

The next two options require `database:read` and access to the indicated administrative metadata. Use only a project where this permission is authorized. Each calls [the beta Management API read-only endpoint](https://supabase.com/docs/reference/api/v1-read-only-query) once by POST. [Two fixed SELECT statements](./supabase-queries.mjs) accept only a single bound scope parameter each. No selection can provide SQL. Only one result row containing the projected JSON object is accepted. The [OpenAPI specification](https://api.supabase.com/api/v1-json) leaves the 201 response shape unspecified. Tests use a simulated row array. Live behavior remains unverified.

The reads require an unfiltered view of the selected object's or account's related rows. Active row filtering on the child table, missing parent records, overflow, invalid scope or database time more than 15 seconds from collection start abort the comparison. Keep the host clock synchronized.

#### Storage metadata

```json
{
  "source":"storage_metadata","ref":"abcdefghijklmnopqrst",
  "bucket":"docs","bucketId":"app-documents","boundaries":[0,100,4503599627370496],
  "expected":{
    "ref":"abcdefghijklmnopqrst","bucket":"docs","bucketId":"app-documents",
    "validFrom":1699999940,"validUntil":1700000060,"unit":"bytes",
    "ordering":"object_id_sha256_52","coverage":"complete",
    "objects":[{"index":4,"bytes":40},{"index":150,"bytes":100}]
  }
}
```

Use `bucketId` to select the [bucket and its metadata rows](https://supabase.com/docs/guides/storage/schema/design). `bucket` is the report alias. Provide an independent expected inventory valid throughout the declared half-open interval. Replace the sample times with the actual validity bounds. Both collection start and database statement time must fall inside. The report uses statement time.

For each `storage.objects.id`, hash its lowercase UUID string in UTF-8 with SHA-256 and interpret the first 13 hex digits as an unsigned integer. Use this same stable index for the expected inventory. Observed or expected duplicate indices fail. Truncated hashes can collide between inventories. Boundaries must span zero through 2⁵². The projection includes up to 4,096 rows, including noncurrent versions where present, using [metadata sizes](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size). Missing sizes suspend totals. The read cannot verify the underlying file contents or actual physical storage.

#### Login timestamps

```json
{
  "source":"login_metadata","ref":"abcdefghijklmnopqrst",
  "accountId":"00000000-0000-4000-8000-000000000001",
  "start":1699999940,"end":1700000000,
  "logins":{
    "ref":"abcdefghijklmnopqrst","owner":"11e594f481958c10e3015d0bf0447a22",
    "start":1699999940,"end":1700000000,"coverage":"partial",
    "events":[{"owner":"11e594f481958c10e3015d0bf0447a22",
      "identity":"e79acd97ac88086665d85a762f43d533","at":1699999985}]
  }
}
```

Keep the selected authorized account UUID in private host options only. The query projects [user](https://supabase.com/docs/guides/auth/users) and [identity](https://supabase.com/docs/guides/auth/identities) login times and hashed IDs. It selects no sessions, contact details or provider subjects. For the independent login export, use the first 32 lowercase hex digits of SHA-256 of each lowercase UUID string in UTF-8. Use `auth.users.id` for the owner and `auth.identities.id` for the identity. Unknown event references stay null. Rows in the answer follow ascending identity hash order.

The export interval must contain the requested window and end by collection time. Replace the top-level `start` and `end` with `lastSeconds` for a sliding window and refresh the export accordingly. The API supplies current profile timestamps even when inspecting older events. These timestamps retain microsecond precision for comparisons. Fractional differences leave integer `deltaSeconds` or `maxLagSeconds` null. Specify each event inside the declared export interval with either `at` in whole seconds or `atUs` in integer Unix microseconds. Never round a time to create a link.

## Optional preparation from operating records

These examples use the same project and simulated records as the selections above. Keep the original options except where specified. They add no provider requests.

### Edge builds from CI files

Run this standalone host command from the repository root in each CI job, after freezing the files. Use an existing private directory and a distinct run alias for each job. Set `GIT_SHA` to the full checked-out revision.

```sh
umask 077
node packages/runtime/providers/tasks/supabase-build-manifest.mjs \
  --ref abcdefghijklmnopqrst --fn worker --run ci12 --revision "$GIT_SHA" \
  --coverage partial --artifact /ci/build/worker.zip \
  --dependencies /ci/build/resolved.lock --parameters /ci/build/build-parameters.json \
  --file A=/ci/build/index.js --file B=/ci/build/helper.js \
  > /private/current.tmp && mv /private/current.tmp /private/current.json
```

The producer hashes the exact bytes of the artifact, resolved dependency record, non-secret parameter record and each named output. The artifact limit is 64 MiB, each other file 16 MiB, all reads together 128 MiB. Use trusted absolute paths to regular files. Final symlinks fail. No automatic directory traversal or archive extraction occurs. You must attest the project, function, revision, run, correspondence of these files to that build, alias consistency and file-list coverage. The producer records observation time when it starts hashing. It cannot recover historical inputs from today's checkout.

To compare extracted content, pass `--extracted-sha256 "$DIGEST"` in both jobs or set `extractedSha256` on each manifest. Use lowercase SHA-256 of a compact UTF-8 JSON array of pairs `[entryName, contentSha256]`, sorted by the UTF-8 bytes of the exact relative entry name. Include every extracted file, including empty files, with its unmodified content digest in lowercase hex. Reject duplicate names and unsupported entries in CI. Exclude archive metadata such as timestamps. Use the same extraction and serialization policy in both jobs. CI owns the digest and coverage attestation. The producer only validates its format.

Only two complete manifests with equal known inputs, different raw hashes and equal canonical hashes can yield `packaging_only`. The raw difference remains visible. Partial coverage or missing canonical hashes leave the origin undetermined. Conflicting file and digest evidence prevents the packaging conclusion.

For complete, consistently reported file lists with known hashes, `payloads` compares file contents while ignoring alias order. After removing unchanged pairs, each digest group lists zero-based indexes in `files` from each run. For example, two identical files replaced by one under a new alias lose one copy. Equal multiplicities with changed aliases yield `alias_redistribution`. This does not establish which file moved or whether the archive is reproducible.

Enable [private history](../history.md) in the selection and use this source to supply only the latest manifest.

```json
{
  "id": "supabase/edge_deploy_readiness",
  "options": {"ref":"abcdefghijklmnopqrst","fn":"worker","rolling":true},
  "artifacts": [{
    "file":"/private/current.json",
    "match":{"/ref":"abcdefghijklmnopqrst","/fn":"worker"},
    "observedAt":"/observedAt",
    "fields":{"second":"/manifest"}
  }]
}
```

The first collection seeds the checkpoint for that project and function. The next distinct run compares against the last collected manifest in that slot. Supplying the same run twice consecutively fails. Collect once per job in build order. Without history, omit `rolling` and map two independent files to `first` and `second`.

### JWT policy across the project

For a project-wide rule, replace `policy` with the following object.

```json
{"ref":"abcdefghijklmnopqrst","revision":"r7","all":true,"verify":true,
 "overrides":[{"id":"c1","fn":"C","verify":true,"exceptionUntil":1700000100}]}
```

The host still supplies the policy, revision and approved overrides. The single functions read supplies the remaining IDs. Each receives the default requirement and a stable alias formed from `F_` and the first 16 lowercase hex digits of SHA-256 of its ID. Missing overrides stay visible as missing functions. Only named IDs can be checked for absence. Use an empty overrides array if none apply. More than 48 combined entries or an alias collision fails the comparison.

For either policy form, add `"nextReviewAt":1700172800` beside `policy` in host options. Choose a Unix second after collection. `review.newDeviations` lists only currently divergent exceptions expiring on or before that instant assuming unchanged settings and policy. Current counts stay independent.

`exceptionCalendar.schedule` groups all current exceptions by expiry and projects cumulative known deviations separately from unresolved rules. With a review date, `addedDeviationSeconds` sums each new deviation's elapsed seconds through review. Two exceptions expiring 10 seconds before review add 20. One expiring exactly at review counts immediately and adds zero seconds. This is administrative accounting under unchanged settings.

### IPv4 changes from a reviewed change set

Replace `proposal` with a versioned edit to the applied configuration or a complete local baseline.

```json
{"ref":"abcdefghijklmnopqrst","revision":"v2","remove":["192.0.2.0/24"],"add":["192.0.2.0/25"]}
```

Supply both arrays, one of which may be empty. Literal CIDR strings identify entries. Duplicate entries, missing removals, already present additions and partial baselines fail. The host still supplies the authorized address inventory. The comparison constructs the proposed list in memory and never submits changes.

For two complete lists, `addressChanges` counts distinct IPv4 addresses entering and leaving the unions, including network and broadcast addresses. Overlaps and duplicate ranges count once. Partial lists yield null. These counts describe address sets independently of inventory labels.

#### Does the inventory account for all changes?

`inventoryReconciliation` counts each listed address once. Two labels for the same address add one to `extraLabels`. If 128 addresses leave and only those two labels change, `leaving.listed` counts one and `leaving.unlisted` counts 127. Check `entering` separately.

For complete lists, each minimum equals its maximum. With a partial list, a recorded address is present and an omitted address could be present or absent. The minimum counts guaranteed changes. The maximum allows every compatible omission across the IPv4 address space. Entering and leaving maxima may require different completions. Unlisted counts describe mathematical set sizes only and say nothing about actual devices or use.

### Pool usage from timestamped samples

Replace `readings` with up to 576 samples across the selected pools.

```json
{"ref":"abcdefghijklmnopqrst","samples":[
  {"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","at":1699999880,"used":48},
  {"identifier":"abcdefghijklmnopqrst","mode":"transaction","side":"client","at":1699999940,"used":60}
]}
```

The current scenario uses the newest instant. A missing pool at that instant stays unknown even if an earlier sample exists. Future timestamps, unselected pools and repeated keys at one instant fail. Provide authoritative usage, age limit, reserves, selected pools and additional worker demand. The provider read supplies configured limits only.

To compare against sampled peaks, add `"peakWindow":{"start":1699999880,"end":1699999940,"cadenceSeconds":60}` beside `readings`. Supply 2–576 expected instants including both endpoints with a positive whole-second step. The end must have passed or equal collection time. In-window samples must align to that grid. The end uses the same freshness limit as the latest reading. Confirm that current capacity, reserves and demand apply throughout. Each pool uses its highest observed usage independently. A missing or null sample counts toward `missingSamples` and withholds a fit or exact additional budget. A known excess still rules out the request. With gaps, `overBy` measures the observed excess only.

### Can the requested fleet fit with a smaller per-worker budget?

`demandLimits` holds worker count and reserve fixed. For each pool,
`maxPerReplica` is the largest whole additional connection count per worker
compatible with the budget. A margin of 30 across three workers allows ten
each. With a declared demand of 15, `reductionPerReplica` is five. Check every
pool independently. Zero means no positive allowance fits, and a positive
`existingDeficit` means the reserve was already breached before the expansion.
With a fresh reading, a negative margin rules out expansion even if demand
per replica is missing. For example, 95 connections in use and a reserve of
10 against a limit of 100 already exceed the budget by five. The plan is
`exceeds`, while the exact excess after expansion (`overBy`) and required
reduction remain unknown. A sampled deficit also rules out a peak plan
when other samples are missing.

When a peak window is configured the calculation uses each pool's observed
peak, even if the latest snapshot looks healthy. Gaps, stale readings and
unknown capacities suppress that pool's ceiling. The model assumes unchanged
capacity and cannot predict unsampled peaks or validate application performance.

### Login records in a sliding window

Replace `start` and `end` with `"lastSeconds":180` for the 180 seconds before collection, excluding collection time. Profile and identity login times, event times and explicit window bounds also accept whole-second UTC timestamps such as `"2023-11-14T22:12:20Z"`. Fractional times fail to avoid introducing false matches through rounding. Keep independent authorized profile and event exports, explicit coverage for the intended window and consistent opaque owner and identity references.

Each identity lists linked event positions in `beforeProfile` and `afterProfile` even when the event also matches the identity time. `maxLagSeconds` measures the largest observed positive difference from profile login, or null without a later link. Missing or out-of-window profile times withhold both lists. Ambiguous events never contribute. Partial exports describe observed links only.

#### Could filling in missing references explain every identity timestamp?

`linkGaps.missingLinkRows` indexes in-window identity timestamps without an explicit event at the same second. `minimumAdditionalEvents` asks how many more rows would still be required if every missing owner or identity reference could be filled optimally. One event can support one identity. If three identities share a second, two ambiguous events naming the first identity and one with no identity can cover at most two. Known references stay fixed. This hypothetical assignment leaves observed links unchanged.

`supersededRows` identifies identity timestamps with a later explicit link, even when an exact match also exists. Missing or out-of-window identity times go to `unassessedRows`. `profileVsLatestLink` compares the profile time with the latest explicitly linked event across all supplied identities. `identitiesAtLatestLink` counts distinct identities tied there. With partial exports these results describe only supplied rows. A gap can reflect incomplete records.

### Storage partitions from individual object records

Use these options for two independent, same-instant inventories. Each row has one unique stable numeric object index and a byte count. Row positions in separate exports cannot establish a common index.

```json
{
  "ref":"abcdefghijklmnopqrst","bucket":"app","boundaries":[0,50,100],
  "expected":{"ref":"abcdefghijklmnopqrst","bucket":"app","coverage":"complete",
    "at":1699999940,"unit":"bytes","ordering":"index_v2",
    "objects":[{"index":4,"bytes":40},{"index":49,"bytes":60},{"index":50,"bytes":100}]},
  "observed":{"ref":"abcdefghijklmnopqrst","bucket":"app","coverage":"complete",
    "at":1699999940,"unit":"bytes","ordering":"index_v2",
    "objects":[{"index":4,"bytes":90},{"index":50,"bytes":110}]}
}
```

Choose 2–33 strictly increasing boundaries covering all supplied indices. Each adjacent pair defines a half-open interval. The collector totals up to 4,096 rows per export. An empty interval in a complete export contributes zero. A null byte count withholds that interval. A partial export withholds all its subtotals. You must provide a shared ordering, scope, capture instant and trustworthy coverage for both inventories.

Complete object exports with known byte counts also produce `byIndex`. Use the same permanent object-to-index mapping in both exports. An index absent from a complete side contributes zero bytes there. Separate index shortages and excesses include every change even if the partition balances. The report lists the first 64 nonzero differences by ascending index and counts omitted rows. Missing bytes or partial coverage withhold this comparison. Partition-only manifests cannot establish index differences.
