# Required field audit — offline presence snapshot scope

The original live handler and its tests remain intact. Failed field-value reads currently become empty arrays, so unavailable observations can be classified as missing. Paginated service lists and missing team metadata do not establish account-wide compliance.

The candidate `pd_required_field_presence_snapshot` consumes an explicit selected set of 1–12 required field aliases and 1–24 service aliases. Every row contains one normalized state per field in the same order: present, missing, or unknown. Team alias is optional by null; null means attribution was not supplied, not confirmed unassigned. Duplicate aliases and unequal matrix dimensions are rejected. The tool accepts no field values, credentials, provider account queries or live service discovery. The selected fields must be declared required by the operator for the selected service scopes.

Score = missing / known selected service-field pairs, and confidence = known / selected pairs (coverage, not probability). Unknown is not missing. Present does not establish type validity or compliance. Counts and team groups retain the distinct evidence states; no known pairs yields a not-scored result. No account-wide extrapolation, dispatch, remediation or changes. This is a bounded offline metadata review, not live PagerDuty qualification. This offline snapshot is the only proposed qualified implementation for this catalog ID. The original live handler remains unregistered; publication requires full production CLI and install CI.

See [acceptance evidence](../../../../../evidence/pagerduty/required_field_presence_snapshot.md).
