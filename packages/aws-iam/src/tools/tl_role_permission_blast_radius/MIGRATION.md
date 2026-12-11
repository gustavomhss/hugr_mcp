# IAM role permission scope snapshot — candidate scope

## Identity
- Existing catalog ID: `aws-iam/role_permission_blast_radius`
- Candidate MCP name: `aws_iam_role_permission_scope_snapshot`
- Qualification scope: offline snapshot only; this document records scope, not approval.

## Operator question
Given a complete operator-supplied normalized inventory of a role's inline/attached permission statements and trust-policy statements, which supplied Allow statements have broad action/resource scope, and which trust statements permit wildcard principals?

## Input contract
- Synthetic role, policy and statement aliases only.
- Explicit completeness state for the selected permission-policy set and trust policy.
- Permission statements preserve policy kind, Effect, action scope, resource scope and whether a condition is absent, present or unknown.
- Trust statements preserve Effect, principal class, condition state and whether the action is AssumeRole.
- Bounded to 20 policies in the upstream source model, 64 normalized permission statements and 32 trust statements.

## Classification rules
- Unrestricted admin scope: Allow with Action=* and Resource=* and no condition.
- Conditional admin scope: same action/resource scope with a supplied condition. The condition is not evaluated.
- Service-wide scope: Allow with a service wildcard action; broad action scope is retained even when Resource is specific. Condition presence is preserved separately.
- Wildcard-resource scope: Allow with Resource=* and narrower action scope. Action=* with a specific Resource is separately classified as broad action scope.
- Specific/conditioned Allow: known Allow that does not meet the broad-scope patterns.
- Deny observations are preserved independently and are never used to claim effective permissions or cancel Allows.
- Wildcard trust: Allow with Principal=* and AssumeRole, distinguishing no condition from a supplied condition.
- Unknown fields or incomplete policy/trust selection remain unverified and prevent a scored conclusion.

## Score semantics
The proposed score is the percentage of fully observed Allow statements whose normalized action/resource scope is broad. It is a statement-level descriptive ratio, not effective permission coverage, exploitability, role compromise impact or an AWS blast-radius estimate. Trust statements are reported separately and are not part of the denominator.

## Explicit exclusions
- No live AWS SDK calls, credentials, account discovery, policy retrieval, role ARNs, account IDs or raw policy JSON.
- No full IAM evaluation: identity-based and resource-based policy interaction, permissions boundaries, session policies, SCPs, RCPs, VPC endpoint policies, policy variables, NotAction/NotResource expansion, condition operator evaluation, service-specific authorization, and cross-account context are excluded.
- Deny statements are not evaluated against Allows; their presence is evidence only.
- No exploitability, data sensitivity, business impact, remediation safety or compliance verdict is inferred.

## Validation
- Analyzer and synthetic boundary tests are pending.
- Production registry and catalog must remain unchanged until the candidate, actual MCP stdio fixture, full Foundation CI, production install scored/unscored parity, exact-tree verification and review pass.
