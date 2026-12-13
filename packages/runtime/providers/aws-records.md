# AWS record decisions

These experimental adapters collect in the host's authorized commercial AWS account and region. See [synthetic options and matching queries](./aws-records.examples.mjs). Times are Unix seconds. Use non-sensitive aliases for all output identifiers. Protect the host configuration, including policy baselines. All four adapters require independent host evidence. No live accounts were used for the example tests.

## Shorter tasks

[Four executable examples](./aws-records.tasks.mjs) show the following opt-in paths. The full reviews below remain available.

- **Storage trend.** Set `lagMinutes` and `stableForWindow: true` to replace per-instance `stableSince` values. This is a host declaration that every selected database met the same stability conditions below from the first of the three sample minutes through collection. Recheck it on every run. The client supplies the threshold and horizon.
- **RDS configuration and usage.** Use `mode: "usage_only"` with `lagDays` to see configuration flags and daily CPU means. Omit all tag and Cost Explorer options. This path skips Cost Explorer entirely. Billing is unavailable, amounts and ranks stay null, and the USD field is only the full review's reporting unit. The same `stableForWindow` declaration can cover the entire selected day through collection. Neither RDS task accepts this declaration alongside separate stability evidence.
- **Shared rotation deadline.** Give one `commonCycle` object with `cycle`, `startsAt` and `dueAt` for all selected secrets. Omit individual schedules and `calendar`. The single-rotation assurance still applies to each item. Missing history for any secret withholds deadline conclusions across the selection.
- **Role trust.** Set `mode: "trust_only"` and give `approved` with `id`, `at` and `trust` only. Omit `inlinePolicy`. One scoped GetRole read compares trust statements to the approval. Permission coverage is unavailable and the permissions result stays incomplete. A trust scope change identifies a difference in the principal field.

## Optional exact names

The default options below pin immutable identifiers. A host may instead set `resolveByName: true` in the source options to authorize the **current** resources at the exact configured names. Choose one mode for the entire selection. The client cannot select names. No new IAM permissions are needed.

- For both RDS decisions omit every `resourceId`. Keep the same aliases, names and independent evidence. One [DescribeDBInstances](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DescribeDBInstances.html) call filters by the selected `db-instance-id` values. It must return exactly those instances with distinct [DbiResourceId values](https://docs.aws.amazon.com/AmazonRDS/latest/APIReference/API_DBInstance.html) and matching regional account ARNs in one page. This replaces N inventory calls with one. Per-instance metrics and billable requests are unchanged.
- For rotation replace every `arn` with `name`, for example `{"item":"key","name":"sample"}` with a separate calendar. The same DescribeSecret read must return both the exact name and its complete regional account ARN.
- For IAM omit `roleId`. Each GetRole ARN must match the returned path, account and role name. The first GetRole read supplies the [stable RoleId](https://docs.aws.amazon.com/IAM/latest/APIReference/API_Role.html). In the full review a second read must confirm it after reading the inline policy. Creation must precede or coincide with approval.

Names can be reused. Keep explicit identifiers when identity must be fixed before collection. In name mode the optional RDS and rotation histories retain a SHA-256 digest of each resolved identity. A changed identity under the same retained selection fails collection. Changing selection or mode, starting without history or letting history expire removes that continuity check. A fresh read cannot independently verify that historical evidence applies to the resource. Rebind any external evidence to the new configuration before use.

## RDS

Both RDS decisions require [rds:DescribeDBInstances](https://docs.aws.amazon.com/cli/latest/reference/rds/describe-db-instances.html) and [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/get-metric-statistics.html). Select standalone PostgreSQL, MariaDB or MySQL instances in `databases` by the DB identifier `name`, immutable `resourceId` and alias `id`. Set `account` to a display alias. By supplying `stableSince`, the host attests the identifier, instance class, storage type, single storage volume and allocated capacity have remained unchanged since that second through collection. It must cover the full requested interval. Current inventory cannot prove historical stability. [RDS metrics](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/rds-metrics.html) are scoped by DB instance identifier.

- **aws-rds/db_instance_health** reads three consecutive minute averages of FreeStorageSpace through the minute starting at `asOf`, floored to MiB. Supply a UTC minute boundary within 14 days and allow the final minute to close before collection. Up to 15 instances, two calls each. Coverage describes completion of the reads. Missing points stay absent for the analyzer's missing, stale or insufficient evidence checks.
- **aws-rds/db_cost_optimizer** additionally requires [ce:GetCostAndUsage](https://docs.aws.amazon.com/cli/latest/reference/ce/get-cost-and-usage.html) and explicit `acceptCostExplorerCharges: true`. Up to 10 instances, three calls each including one potentially billable Cost Explorer request per instance. Supply one completed UTC day by midnight `start` within 62 days. The host must verify that the activated `exclusiveAllocationTag` and each distinct `tagValue` covered only and fully the selected instance's charges throughout the day. The comparison covers only those tagged RDS totals within the linked account and region. Shared, untagged and other costs outside the filters are excluded. No shared allocation is attempted. USD UnblendedCost is rounded half-up to cents per total. Zero totals yield no line, negative or malformed amounts and additional pages fail closed, and estimated periods suppress ranking. CPU means require 24 hourly averages with 60 samples each. Incomplete coverage suppresses means across the selection.

## aws-security/secrets_rotation_compliance

[secretsmanager:DescribeSecret](https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_DescribeSecret.html) reads metadata only, once per full regional secret ARN. Provide an `account` alias and up to 30 `secrets` with unique item aliases, one cycle each, a common `startsAt` and individual `dueAt`. Set `singleRotationPerCycle` to true only with independent assurance of at most one successful rotation per secret since the start and that it belongs to this cycle. The cutoff is host collection time. LastRotatedDate is reduced to whole Unix seconds. Disabled rotation or missing history makes the selection insufficient. Historical cycles and multiple completions require independent history. Allow for AWS metadata propagation before relying on an overdue result.

## aws-iam/role_permission_blast_radius

[iam:GetRole](https://docs.aws.amazon.com/cli/latest/reference/iam/get-role.html) brackets one [iam:GetRolePolicy](https://docs.aws.amazon.com/cli/latest/reference/iam/get-role-policy.html) read. Provide `scopeAlias`, `roleAlias`, exact `roleName`, immutable `roleId`, one `inlinePolicy` name and a host-approved baseline with revision `id`, timestamp `at` and matching `permissions` and `trust` documents. The host must verify approval and provenance. Only version 2012-10-17 documents with 1–12 uniquely identified Sid statements and positive Action and Resource or Principal forms are accepted. Use stable Sids across revisions. The comparison assigns opaque references within this snapshot. It reports structural differences, with string sets normalized. Inline permission coverage stays partial, so matched statement changes are visible but added or removed permission statements cannot be established. No managed policies, effective access or other roles are evaluated. These reads do not constitute an atomic revision.

## Independent evidence and optional history

Use [the paired examples](./aws-records.history.examples.mjs) for the options, clock and queries on consecutive collections. Resource selectors always stay in local configuration. The following fields may instead be refreshed through the host evidence file. Each supplied field must be absent from the inline options. Evidence import and the persistent history settings are independent.

| Decision | Allowed file field | Owner and scope |
| --- | --- | --- |
| Both RDS decisions | `stability` | Change-control evidence as an array of `{id, stableSince}`, one per configured alias. Omit `stableSince` from each database selector when using this array. |
| Rotation deadlines | `calendar` | Scheduling records as an array of `{item, cycle, startsAt, dueAt}`, one per selected secret alias. Keep only `item` and `arn` in each secret selector. |
| IAM revision review | `approved` | Independent approval process supplying the entire baseline object described above. An observed policy never becomes an approved one automatically. |

### RDS change detection

Enable `trackConfiguration: true` with the host history store. Use `lagMinutes` (1–20158) instead of `asOf` for a rolling storage window, or `lagDays` (1–61) instead of `start` for a rolling cost day. Both lags count back from the current UTC minute or day boundary. Each full cost collection can incur fresh Cost Explorer charges.

Both collectors save the alias, observed instance class, storage type, capacity and most recent contrary observation time. The full cost review additionally checks the current [instance TagList](https://docs.aws.amazon.com/cli/latest/reference/rds/describe-db-instances.html) for the selected allocation. During the attested interval, a contradictory observation or missing tag makes the result partial and suppresses projections or rankings. A subsequent matching point cannot erase the conflict. To resume, an independent declaration must start after the last contrary observation and still cover the full requested period. On first use or history expiry, only the current observation and the independent declaration are available. Matching point samples cannot prove continuity or tag exclusivity. Retain the stability declaration and independent allocation checks.

### Rotation continuity

Enable `trackRotations: true` with the host history store and up to 24 items. Keep the independent single-rotation assurance. Publish each new cycle after its start, before collecting with the superseded calendar. Use a new cycle alias and a common start for all items. For consecutive cycles the new start is exactly one second after the prior inclusive deadline.

The store retains the current cycle and at most one adjacent prior cycle per alias with the last witnessed rotation second. No ARN is stored in the observations. Regressing timestamps, conflicting schedules or two observed successful rotations in one cycle fail collection. Missing rotation metadata degrades coverage. The first collection can review the current cycle. Subsequent results also include the prior cycle only when every item has adjacent coverage and a witnessed completion or a last-rotation timestamp still covering that deadline. A gap, expired history or an unwitnessed intervening rotation can limit the review to the current cycle. A new LastRotatedDate alone cannot recover superseded events.
