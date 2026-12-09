# Build cache health — offline duration snapshot scope

The legacy handler and tests remain unchanged. Its duration comparison selects the oldest few available builds, may substitute an older build for the current deployment, and treats missing cache size/status as zero/disabled. Duration alone cannot demonstrate remote-cache efficiency or identify a regression cause.

The candidate `vercel_build_duration_snapshot` compares one explicitly selected current build with up to 30 earlier builds that the operator identifies as the same workload and measurement basis. IDs are unique non-sensitive aliases; baseline completions strictly precede current completion. Only successful builds with positive measured durations enter the comparison; at least three eligible baseline builds and a successful measured current build are required. The median uses all eligible supplied baseline observations, with a strict current > median × threshold comparison. No score is produced when evidence is insufficient.

Score is the percentage of assessable baseline builds strictly faster than current (higher means slower), not cache efficiency. Confidence is coverage of the selected observations. Cache status is independent context, including unknown. No historical onset, actual hit rate, cause, fleet-wide conclusion or financial estimate. No provider access, logs, credentials, network requests or changes. Scope is explicitly offline; registry acceptance requires reviewed evidence and green CI.

See [acceptance evidence](../../../../../evidence/vercel/build_duration_snapshot.md).
