import { assessRolePermissionScope, RolePermissionScopeInput, RolePermissionScopeFindings, TOOL } from "@hugr/aws-iam/role-permission-scope-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createRoleScopeCandidates(now: () => Date = () => new Date()) {
  return [defineLocalTool({
    id: "aws-iam/role_permission_blast_radius",
    name: TOOL,
    description: "Offline: classify supplied normalized permission and trust statements, preserving Allow, Deny, conditions and incomplete observations. Descriptive statement scope only; no effective IAM permission or blast-radius evaluation.",
    input: RolePermissionScopeInput,
    findings: RolePermissionScopeFindings,
    openWorld: false,
    unscoredEvidence: true,
    async run(input) {
      const report = assessRolePermissionScope(input, now);
      if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
      return report.envelope;
    },
  })];
}
