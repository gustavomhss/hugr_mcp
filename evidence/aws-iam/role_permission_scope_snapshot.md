# aws_iam_role_permission_scope_snapshot — offline qualification record

## Identity and supported scope

- Catalog ID: `aws-iam/role_permission_blast_radius`; MCP name: `aws_iam_role_permission_scope_snapshot`.
- Qualification scope: **offline_snapshot**. Original live code and the legacy MCP name remain unqualified.
- Published candidate head: [`b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f`](https://github.com/gustavomhss/hugr_mcp/commit/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f).
- Reviewed local commit: `f31738c84b1915d0054cc5d9ffdf40dc8bf0166f` (local review identity, not a published GitHub commit link).
- Reviewed, published and candidate-tested tree: `498fd0e06d8427e49a2b75cf8cf5902a2d4f8008`.
- Actual candidate checkout merge: `c661b12fa78bf40df00b05c8750c74d193e9d69b`, with parents `12ad9c5a96994db0b2b32c873b744e0301f38300` and the published candidate head above.

Operator questions: which fully observed Allow statements in the supplied normalized policy selection have broad action/resource scope, and which independent supplied trust statements combine a wildcard principal with AssumeRole? The results are descriptive statement observations. They do not establish effective permissions, reachable resources, compromise impact, exploitation, compliance or an AWS blast radius.

The strict input accepts at most **24 permission statements from 20 distinct policy aliases and 12 trust statements**, with bounded synthetic aliases and an explicit capture timestamp. Source completeness is operator-supplied. No raw policy documents, role/account identifiers, principal ARNs, credentials or live collection are accepted. The implementation uses the existing runtime admission and cooperative cancellation behavior; it adds no live-request or independent cancellation guarantee.

Pinned candidate sources:

- [Input, findings and deterministic analyzer](https://github.com/gustavomhss/hugr_mcp/blob/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f/packages/aws-iam/src/tools/tl_role_permission_blast_radius/snapshot.ts)
- [Provider fixtures and boundaries](https://github.com/gustavomhss/hugr_mcp/blob/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f/packages/aws-iam/src/tools/tl_role_permission_blast_radius/snapshot.test.ts)
- [Complete migration contract](https://github.com/gustavomhss/hugr_mcp/blob/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f/packages/aws-iam/src/tools/tl_role_permission_blast_radius/MIGRATION.md)
- [Complete literal scored/unscored findings](https://github.com/gustavomhss/hugr_mcp/blob/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f/packages/runtime/test/iam-role-scope-cases.mjs)
- [Official-client subprocess assertions](https://github.com/gustavomhss/hugr_mcp/blob/b4e45d31c596aa22fd8b2d3a247a4f57dd93a55f/packages/runtime/test/iam-role-scope-snapshots.test.ts)

## Semantics and preservation

Every supplied permission and trust statement remains in canonical alias order with its original normalized facts and a derived classification. Allow and Deny are independent observations; Deny is never used to cancel Allow. An unknown field makes that statement unverified, including a known Deny with another unknown field. Conditions are retained as none, present or unknown, without evaluating an expression. Labels containing `unrestricted` describe absence of a supplied condition, not unrestricted effective access.

The descriptive `broadAllowSharePercent` is broad fully observed Allow statements divided by comparable Allow statements, rounded to two decimals. Trust classifications do not enter the denominator. An aggregate decision requires a complete permission selection, fully observed permission statements and at least one comparable Allow. Otherwise the complete findings retain the known-subset ratio, explicit `scoreStatus`, source states and `permissionObservationCoverage` without a successful decision.

Scored confidence is one under those strict permission prerequisites. It is coverage of the supplied permission observations, not correctness or confidence in the separate trust context. Incomplete or unknown trust evidence remains degraded with a zero penalty to this separate metric. A complete Deny-only selection has no Allow denominator and stays unscored. Empty, unavailable and partial selections retain distinct metadata.

The official-client literal fixture has six permission and four trust statements. Four of five comparable Allow statements are broad: score **80**, permission coverage **1**. One trust condition is unknown, so the verdict remains partial while the permission ratio is preserved. In the unscored variant, one permission action becomes unknown: the known-subset proportion is **3/4 = 75**, observation coverage is **5/6**, and `scoreStatus: unknown_permission_facts` prevents an aggregate decision. All ten statements, the capture time, basis and source states survive.

Unscored results use complete `hugr/unscored/1` records. `isError: true` and the first `insufficient_evidence` text block remain compatible; a second JSON text block and structured content retain the full findings in both text modes. Invalid arguments produce sanitized errors without supplied details or retained invalid findings. Permission evidence references use `policy/<policyAlias>/<statementAlias>` and trust references use `trust/<statementAlias>`, keeping the namespaces disjoint even when a policy alias is literally `trust`.

## Candidate validation — PASS at the 86-tool baseline

[Foundation 48918851730](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730), run **231**, passed **18/18 jobs on attempt 1**. An independent reviewer read all 18 job logs and conclusions. All 17 jobs with checkout used the merge and exact tree recorded above; the remaining aggregate job evaluates their results.

| Gate | Result | Verified evidence |
| --- | --- | --- |
| Frozen installation, typechecks and original regressions | PASS | All required Foundation jobs passed on the candidate tree |
| IAM analysis, classifications and boundaries | PASS | [IAM job 150452684984](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730/job/150452684984): **68 tests / 4 files** |
| Official SDK discovery/invocation, full findings and both text modes | PASS | [Runtime job 150452685006](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730/job/150452685006): **166 tests / 40 files**, including four IAM subprocess tests |
| Complete unscored findings and sanitized invalid input | PASS | Same runtime job; full literal evidence and both error text blocks asserted |
| Candidate and legacy production quarantine | PASS | Candidate-stage production CLI rejects both names; synthetic registry invokes only the isolated candidate |
| Historical catalog baseline | PASS | [Inventory job 150452647100](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730/job/150452647100): **86 qualified tools**, **13 catalog tests** |
| Historical clean production installation | PASS | [Standalone job 150452646799](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730/job/150452646799): **86 scored + 86 unscored + 3 distinction cases**, both modes, evidence parity, unrelated CWD, production dependencies only, all **11** live SDK exclusions |
| Full candidate aggregate | PASS | [Foundation gates 150453585975](https://github.com/gustavomhss/hugr_mcp/actions/runs/48918851730/job/150453585975): PLAN, CORE, WORKSPACE and STANDALONE all success |
| Independent source and literal-oracle review | PASS | `vercel41` reviewed the nine candidate files and the namespace correction; no remaining findings |
| Final 87-tool production-registration gate | PENDING | Separate promotion and final Foundation receipt must be recorded in [PR #33](https://github.com/gustavomhss/hugr_mcp/pull/33) before merge |
| Live provider integration and authorized AWS account testing | N/A | No live provider path is invoked or qualified by this offline implementation |

The independent nine-file review is bound to ordered path + NUL + bytes + NUL SHA-256 `556dfcbdfefdf0e92975378138ecf949e7f70871963d78a58759e61d0ef15ee5`. The complete literal fixture SHA-256 is `c652576e7b5e574b21b55b83c395448aab1195c0dfd347a0ed07cc5a559f3a5a`. These are agent code reviews, not claimed human GitHub approvals.

All six legacy implementation/regression files remain byte-identical to the main baseline. The provider package only adds the explicit snapshot export. Candidate changes do not alter dependencies, lockfiles or workflows. At candidate time, production catalog and registry remain at 86 tools; the candidate CI must not be represented as an 87-tool installation proof.

### Failures and review correction retained

The recovered draft candidate had an incorrect expected canonical order and a maximum-input test exceeding the unchanged 20,000-byte publication limit. The order was corrected. The accepted input domain is now explicitly 24 permission and 12 trust statements, and excess input is rejected before analysis; the previous unqualified 64/32 bound is not claimed. Maximum aliases, all accepted rows and the strict publication boundary remain covered.

Independent review then identified a possible collision between a permission under policy alias `trust` and a trust statement. The namespace correction above and an explicit collision regression resolved it. The corrected candidate is the one measured and tested in the passing run. No failing test was skipped, no output was trimmed and no publication cap was relaxed.

## Specified-fixture measurements

Provider boundary fixtures retain 24 permission statements, 12 trust statements and 48-character aliases. Sparse/narrow scope, dense broad scope and complete unscored findings are separate exercised scenarios.

| Record | UTF-8 JSON bytes |
| --- | ---: |
| Sparse/narrow-scope supplied input | 8,234 |
| Sparse/narrow-scope scored canonical envelope | 13,908 |
| Dense broad-scope supplied input | 8,558 |
| Dense broad-scope scored canonical envelope | 18,035 |
| Dense complete unscored outer record | 10,568 |
| Official-client scored response with full JSON text | 14,152 |
| Official-client scored response with Summary text | 7,095 |
| Identical scored structured content in either mode | 6,732 |
| Official-client complete unscored structured record | 2,745 |

The provider emitted `HUGR_IAM_ROLE_PERMISSION_SCOPE` and `HUGR_IAM_ROLE_SCOPE_DENSE`; the runtime emitted `HUGR_IAM_ROLE_SCOPE_STDIO` and `HUGR_IAM_ROLE_SCOPE_UNSCORED`. The four JSON receipts match the corrected local candidate measurements. Unscored parity is true in both modes. The unchanged cap applies to the canonical envelope or complete unscored record, not a full MCP response containing textual and structured copies.

These are specified-fixture byte measurements. They do not establish exhaustive maxima, token reduction, latency, model utility or superiority over another MCP implementation. Provider-call absence is based on source review, not instrumented network tracing. The code imports only Zod and shared offline snapshot primitives; it performs no AWS request, credential loading, account discovery, file access, persistence or remediation.

## Promotion decision and remaining gate

The bounded offline candidate passes its analytical, transport, regression and independent-review gates. The proposed explicit registration adds only `aws_iam_role_permission_scope_snapshot`, moving the production catalog from **86 to 87 qualified offline snapshots out of 108 imported IDs**, with **21 imported IDs remaining unqualified**. The 128 pending designs and unrelated catalog records remain separate.

The separate final gate is **pending in this candidate record**. [PR #33](https://github.com/gustavomhss/hugr_mcp/pull/33) must record the exact registration head, full successful Foundation run and clean installation invoking **87 scored + 87 complete unscored + 3 distinction cases**, with both text modes, unrelated CWD and all 11 SDK exclusions, before merge. The existing 86 fixtures and legacy-name negatives must remain intact; the newly registered offline name must succeed through the production CLI and the preserved legacy name must remain rejected.

The final receipt in that PR supplements this historical 86-tool candidate proof. This record does not certify effective AWS permissions, live integration or public package distribution.
