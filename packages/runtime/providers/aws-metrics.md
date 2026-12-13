# AWS metrics and logs for experimental decisions

See [host options, matching MCP queries and simulated AWS responses](./aws-metrics.examples.mjs).
Use the host's verified AWS account and region, a non-sensitive `scopeAlias`, and Unix seconds.
Replace all fixture times with the intended observation window. Use only public-safe aliases and
classification labels. Pagination stops on a terminal page, rejects cycles and fails after 12
pages or the shared read budget. All coverage refers to the AWS observations available at
collection time. Delayed ingestion, retention and concurrent changes can affect results.

## aws-cloudwatch/alarm_triage — partial

Grant [cloudwatch:DescribeAlarms](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarms.html),
[cloudwatch:DescribeAlarmHistory](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_DescribeAlarmHistory.html)
and [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html).
Set `alarmName`, `alarmAlias`, `transitionAt` (the [StateUpdate history](https://docs.aws.amazon.com/cli/latest/reference/cloudwatch/describe-alarm-history.html)
timestamp truncated to seconds) and **independently confirmed** `evaluationEnd` (exclusive minute
boundary of the last evaluated period). Use one alarm incarnation. The current
[metric alarm](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_MetricAlarm.html)
must predate the transition. Supports an explicit unit, basic statistic, single metric,
minute-multiple periods, up to 12 slots in the past 14 days. Later revisions, unsupported
rules and incomplete grids leave the comparison unresolved. History covers only the selected
second, with a 12-item bound including boundary records. This compares observed aggregates
against the configured threshold and does not reproduce AWS evaluation internals.

## aws-cloudwatch/log_error_investigation — direct, structured errors

Grant [logs:FilterLogEvents](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_FilterLogEvents.html)
on one service-specific `logGroupName`. Set `service`, inclusive `start`, exclusive `end` (up to
24 hours within retained history), `codes` and `operations` allowlists. The query's `changeAt`
should be inside this interval. Only original JSON events with top-level `level` equal to
`ERROR` qualify. At most 40 matches. Missing or unapproved `code` or `operation` values
remain unresolved. No unmasking, raw messages or AWS event IDs in the decision.
Coverage describes matching records in this log group, independent of emission or delivery gaps.

## aws-ec2/instance_health_triage — direct, selected instances

Grant [cloudwatch:GetMetricStatistics](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricStatistics.html).
Set `group`, `instances` (1–6 unique name/alias pairs with instance IDs as names), aligned
`start`, `periods` (1–12 minutes within the last 14 days) and `checks`. The [EC2 metrics](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_metrics_with_cloudwatch.html)
use the maximum of StatusCheckFailed_System (system), StatusCheckFailed_Instance (guest)
and StatusCheckFailed_AttachedEBS (storage). A published [status check](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/monitoring-system-instance-status-check.html)
represents a running sample. Missing checks remain gaps, including unsupported storage checks.
There is no lifecycle reconstruction or dynamic group discovery.

## aws-lambda/concurrency_capacity_planner — direct, bounded regional inventory

Grant [lambda:GetAccountSettings](https://docs.aws.amazon.com/lambda/latest/api/API_GetAccountSettings.html),
[lambda:ListFunctions](https://docs.aws.amazon.com/lambda/latest/api/API_ListFunctions.html)
and [lambda:GetFunctionConcurrency](https://docs.aws.amazon.com/lambda/latest/api/API_GetFunctionConcurrency.html).
Provide `functions` as unique name/alias pairs for all regional functions (1–26).
Regional listing reads function metadata, including potentially sensitive configuration.
Only approved aliases and reservation counts enter the decision. The list must match
the aliases' names and account function count. Mismatch yields incomplete coverage,
more than 64 listed functions fails collection. An empty successful reservation read
means unconfigured, zero remains zero. The analyzer requires the totals to reconcile.
These sequential reads provide reserved-only arithmetic, without a transactional snapshot,
forecast, provisioned concurrency analysis or approval to change capacity.
