// Reviewed bounded offline implementations only. No live provider imports or calls.
import { assessRefundReviewSnapshot,RefundReviewSnapshotInput,RefundReviewSnapshotFindings,REFUND_REVIEW_SNAPSHOT_TOOL } from "@hugr/stripe/refund-amount-review-snapshot";
import { assessAssignmentBurdenSnapshot,AssignmentBurdenSnapshotInput,AssignmentBurdenSnapshotFindings,ASSIGNMENT_BURDEN_SNAPSHOT_TOOL } from "@hugr/pagerduty/assignment-burden-snapshot";
import { assessRecoveryWindowSnapshot,RecoveryWindowSnapshotInput,RecoveryWindowSnapshotFindings,RECOVERY_WINDOW_SNAPSHOT_TOOL } from "@hugr/supabase/recovery-window-evidence-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createRefundBurdenRecoveryCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"stripe/ops_charge_refund_resolver",name:REFUND_REVIEW_SNAPSHOT_TOOL,
      description:"Offline: compare supplied complete confirmed refund amounts against supplied accounting expectations, keeping pending and inconsistent totals separate. No payment lookup or execution.",
      input:RefundReviewSnapshotInput,findings:RefundReviewSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessRefundReviewSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"pagerduty/oncall_program_health_audit",name:ASSIGNMENT_BURDEN_SNAPSHOT_TOOL,
      description:"Offline: compare supplied anonymous aggregate assignment-minute totals against a median multiplier. No identities, schedules, staffing decisions or provider access.",
      input:AssignmentBurdenSnapshotInput,findings:AssignmentBurdenSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessAssignmentBurdenSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"supabase/pitr_restore_readiness",name:RECOVERY_WINDOW_SNAPSHOT_TOOL,
      description:"Offline: compare supplied target times with explicitly reported recovery intervals. No provider query, actual recoverability claim or restoration action.",
      input:RecoveryWindowSnapshotInput,findings:RecoveryWindowSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessRecoveryWindowSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
