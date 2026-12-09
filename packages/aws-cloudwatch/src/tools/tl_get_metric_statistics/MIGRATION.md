# Metric statistics — offline weighted aggregate snapshot scope

The original handler and its regression tests remain intact. Its overall mean weights each bucket equally and its reported extrema are extrema of bucket averages rather than the underlying reported minimum and maximum.

The proposed `aws_cloudwatch_metric_statistics_snapshot` consumes a single operator-selected metric and unit on an explicit half-open period grid of 1–60 equal-duration slots. Supply non-overlapping bucket aggregates: start, integer sample count, sum, minimum and maximum. Measured empty slots require zero count/sum and null extrema. Missing slots are inferred from absent starts and retained explicitly; they are not empty measured slots. Duplicate, out-of-grid or contradictory aggregates are rejected. Input is normalized and bounded, not arbitrary CloudWatch API data.

The report sums observed bucket sums and sample counts, computes their weighted mean, and takes the observed extrema of reported extrema. Summation is compensated binary64 arithmetic; not exact decimal accounting or verification of the underlying raw samples. No nonempty samples means null numerical statistics. Score = observed / expected slots (%); confidence = the same coverage ratio, not health or probability. No observed slots yields a not-scored outcome. Even a fully observed empty window is not a health claim.

No provider access, resource discovery, credentials, log data, file reads or mutation. This is the offline aggregate analysis only, not a qualified CloudWatch API integration. This offline implementation alone is proposed for qualification. The legacy live handler remains unregistered, with its SDK dependencies retained for development and regression tests. Publication requires full production CLI and install CI.

See [acceptance evidence](../../../../../evidence/aws-cloudwatch/metric_statistics_snapshot.md).
