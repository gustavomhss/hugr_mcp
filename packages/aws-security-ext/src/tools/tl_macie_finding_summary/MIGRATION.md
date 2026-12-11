# Macie bucket finding thresholds — offline qualification scope

## Operator question and inputs

For selected anonymous bucket aliases, which caller-supplied finding-count thresholds are definitely reached, definitely not reached, or indeterminate under the supplied evidence?

`aws_macie_bucket_finding_threshold_snapshot` analyzes normalized observations supplied by an operator. It does not call Macie, collect credentials, inspect sensitive-data contents, infer classification-job coverage, persist history or execute remediation. The original `tl_macie_finding_summary` live handler and its tests remain unchanged and unqualified.

The strict input contains a scope alias, capture time in integer epoch seconds, explicit selection and finding-list completeness, a fixed basis, a minimum severity, one to 12 selected buckets with positive integer thresholds, and at most 24 unique finding observations. The fixed basis is `supplied_selected_bucket_finding_observations`. Bucket and finding aliases are caller-generated anonymous labels, not native provider IDs. They allow only ASCII letters, digits, `_` and `-`, and have a maximum of 48 characters. No raw finding body or unknown fields are accepted.

The minimum severity is one of the normalized labels `low`, `medium`, `high`; the comparison is inclusive in that order. Thresholds are integers from 1 to 1,000,000. They are operator policy, never a calibrated risk scale. Each finding has an alias, a nullable bucket alias and nullable severity. A known bucket alias outside the selection is retained explicitly. A null bucket is unknown attribution, not evidence that a finding belongs to every bucket.

## Deterministic interpretation

For each selected bucket:

1. `knownMatchingFindings` counts only findings with that exact bucket alias and known severity at least the minimum.
2. `possibleAdditionalSuppliedFindings` counts known-attributed findings with unknown severity and findings with unknown attribution whose severity is qualifying or unknown. Each row counts at most once per bucket.
3. `maximumMatchingFindings` is the sum of those counts only when the supplied finding list is declared complete. For partial or unavailable lists it is null because omitted findings have no defensible finite upper bound.
4. A threshold is `reached` when the known matching count is at least the threshold, including exact equality. It is `below` only when a finite maximum is below the threshold. Every remaining case is `indeterminate`.

The same unknown-attribution finding can be a possibility for several buckets. These are alternative per-bucket bounds; they must never be summed into a population count. Known findings attributed outside the selection contribute to neither bound. A finding below the severity minimum contributes to neither bound even when its bucket is unknown.

The score is the percentage of determinate selected buckets that definitely reach their threshold. Indeterminate buckets are excluded from the score denominator but remain explicit in the findings and counts. Confidence is the determinate selected-bucket fraction. Neither is a probability, a risk estimate, a statement about a complete AWS account, or a safe/unsafe decision. Partial selection, partial/unavailable lists and unknown attribution or severity produce a degraded result, even if every selected bucket is determinate.

## Empty, partial and unscored observations

A complete empty finding list yields measured zero matches and `below` for every positive threshold. Partial-empty and unavailable lists remain separate input states and produce null upper bounds and indeterminate bucket results. An unavailable list cannot contain observed findings.

When no selected bucket has a determinate threshold result, the analyzer returns `not_scored` with the complete typed findings. The reviewed runtime adapter publishes these through `hugr/unscored/1`: it preserves the legacy `insufficient_evidence` error and retains all evidence without inventing a score. Known threshold reach can still be determined from partial supplied findings; being below the threshold cannot.

## Evidence, bounds and limitations

The output preserves every normalized finding once, annotated with severity and attribution checks, plus a sorted assessment for every selected bucket. It retains capture time, selection/list states, thresholds, counts, denominator and possible-match bounds. Sorting is deterministic and input arrays are not mutated. Findings do not duplicate full witness lists for every bucket; rows and alias equality make the counts independently reconstructable.

Tests cover inclusive thresholds, independent unknown severity and attribution, outside-selection findings, complete-empty versus partial-empty versus unavailable lists, exact denominators, partial positive evidence, strict schemas, duplicate rejection, limits, deterministic order, no mutation and canonical payload size. The maximum-cardinality fixture uses 12 buckets, 24 findings and maximum-length aliases. Its measured byte counts are fixture measurements, not token savings or exhaustive maximum-size proofs. The publication boundary remains a hard 20,000 UTF-8-byte limit and fails explicitly rather than deleting evidence.

Input provenance, normalized severity accuracy, row uniqueness and completeness are caller assertions. The analyzer cannot establish data coverage, affected objects or people, sensitive-data exposure, incident causality, policy compliance, remediation success or live provider behavior. No raw live API counters are imported as proof of finding-to-bucket joins.

Candidate validation and final catalog/registry and production-install gates are recorded separately in [the qualification evidence](../../../../../evidence/aws-security-ext/macie_bucket_finding_threshold_snapshot.md).
