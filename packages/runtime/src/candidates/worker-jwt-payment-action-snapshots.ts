// Bounded offline candidates; the imported live handlers remain separate.
import {
  assessWorkerBindingTarget,
  WorkerBindingTargetInput,
  WorkerBindingTargetFindings,
  TOOL as WORKER_TOOL,
} from "@hugr/cloudflare/worker-binding-target-snapshot";
import {
  assessJwtConfigurationInventory,
  JwtConfigurationInventoryInput,
  JwtConfigurationInventoryFindings,
  TOOL as JWT_TOOL,
} from "@hugr/supabase/jwt-configuration-inventory-snapshot";
import {
  assessPaymentActionEvidence,
  PaymentActionEvidenceInput,
  PaymentActionEvidenceFindings,
  TOOL as PAYMENT_TOOL,
} from "@hugr/stripe/payment-action-evidence-snapshot";
import { defineLocalTool, UnscoredSnapshotFailure } from "../registry.js";

export function createWorkerJwtPaymentActionCandidates(now: () => Date = () => new Date()) {
  return [
    defineLocalTool({
      id: "cloudflare/worker_dependency_diagnosis",
      name: WORKER_TOOL,
      description: "Offline: join supplied Worker D1/KV bindings with separate target lookup observations by kind and alias. Preserve missing references, mismatched identities and unresolved lookups without inferring runtime health, cause or rollback readiness.",
      input: WorkerBindingTargetInput,
      findings: WorkerBindingTargetFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessWorkerBindingTarget(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "supabase/jwt_rotation_scope",
      name: JWT_TOOL,
      description: "Offline: inventory supplied PostgREST JWT configuration flags, function verification flags and independently classified secret aliases. Preserve unknowns and source completeness without accepting secret values or inferring key usage or rotation impact.",
      input: JwtConfigurationInventoryInput,
      findings: JwtConfigurationInventoryFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessJwtConfigurationInventory(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
    defineLocalTool({
      id: "stripe/payment_3ds_diagnosis",
      name: PAYMENT_TOOL,
      description: "Offline: compare selected requires-action observations with reported primary next-action material presence, retaining separate return-URL presence and card 3DS metadata. No raw payload, authentication outcome, payment success or customer-wide conclusion is inferred.",
      input: PaymentActionEvidenceInput,
      findings: PaymentActionEvidenceFindings,
      openWorld: false,
      unscoredEvidence: true,
      async run(input) {
        const report = assessPaymentActionEvidence(input, now);
        if (report.kind === "not_scored") throw new UnscoredSnapshotFailure(report.findings);
        return report.envelope;
      },
    }),
  ];
}
