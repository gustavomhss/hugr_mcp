# Metric anomaly check — offline deviation snapshot scope

The original handler and tests remain intact. Its historical and recent requests may use different periods, absent samples become zero-valued averages, and zero baseline deviation becomes a normal verdict. None of those establish a comparable statistical result.

The proposed `aws_cloudwatch_metric_deviation_snapshot` consumes supplied equal-duration bucket statistics for one metric/unit/comparison basis: adjacent, non-overlapping baseline (5–60 slots) and recent (2–30 slots) half-open windows. The same statistic applies to both. Duplicate or misaligned timestamps are rejected. Missing slots remain unknown; no interpolation or zero fill. At least five baseline and two recent observations and 80% observed-slot coverage in each window are required.

The report compares observed recent values to baseline mean +/- the supplied threshold times baseline sample standard deviation. The recent mean deviation and direction are separate from the share of observed recent points outside that band. Equal-duration bucket statistics receive equal weights; this is not a raw-sample weighted mean. Flat or numerically unresolved baselines, or inadequate coverage, return a not-scored outcome, not normality. Score = outside-band / observed recent buckets, confidence = lesser of baseline and recent coverage. The descriptive historical band is not a significance test, seasonality model, forecast, or probability of anomaly. No incident-cause, operational impact or financial assertion.

No AWS API calls, credentials, resource discovery, log data, file reads or mutation. Operator supplies comparable observations and attests their basis. This offline implementation alone is proposed for qualification. The legacy live handler remains unregistered. Publication requires full production CLI and install CI.

See [acceptance evidence](../../../../../evidence/aws-cloudwatch/metric_deviation_snapshot.md).
