# Incident health snapshot — offline recovery scope

The original live handler and tests remain intact. A current active status alone does not establish recovery from a prior impact, and an incomplete dashboard or dependency read cannot support an all-clear. The new scope is deliberately limited to selected before/after status evidence, not topology or full blast-radius assessment.

The candidate `pd_service_recovery_snapshot` accepts up to 40 unique non-sensitive service aliases, a business/technical classification and normalized operational, impacted or unknown statuses at two explicitly ordered observation times. The same selected cohort must be compared; the operator attests the observation basis. Only previously impacted rows with a known current status enter the recovery denominator. Previously operational rows cannot be counted as recovered. Newly impacted and unknown states remain distinct, including current impact when a prior status is unknown.

Score = recovered / comparable previously impacted selected services. Confidence = known before/after pairs / selected (metadata coverage, not probability). Empty recovery denominator yields a not-scored result, not zero or healthy. No service inventory, dependency graphs, provider access, credentials, live queries, incident cause inference, all-clear, or mutation. This cannot certify full incident recovery. This offline snapshot is the only proposed qualified implementation for this catalog ID. The original live handler remains unregistered; publication requires full production CLI and install CI.

See [acceptance evidence](../../../../../evidence/pagerduty/service_recovery_snapshot.md).
