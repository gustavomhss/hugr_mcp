// Reviewed offline analyses. Never loads an SDK client, credentials, or live handler.
import { assessEc2StatusSnapshot,Ec2StatusSnapshotInput,Ec2StatusSnapshotFindings,EC2_STATUS_SNAPSHOT_TOOL } from "@hugr/aws-ec2/status-check-snapshot";
import { assessAlertFrequencySnapshot,AlertFrequencySnapshotInput,AlertFrequencySnapshotFindings,ALERT_FREQUENCY_SNAPSHOT_TOOL } from "@hugr/sentry/alert-frequency-snapshot";
import { assessLogDrainEvidenceSnapshot,LogDrainEvidenceInput,LogDrainEvidenceFindings,LOG_DRAIN_SNAPSHOT_TOOL } from "@hugr/vercel/log-drain-evidence-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createInstanceAlertDrainCandidates(now:()=>Date=()=>new Date()){
  return [
    defineLocalTool({
      id:"aws-ec2/instance_health_triage",name:EC2_STATUS_SNAPSHOT_TOOL,
      description:"Offline: classify supplied selected running-instance check states as observed impaired, all observed ok or incomplete. No root-cause or live AWS inference.",
      input:Ec2StatusSnapshotInput,findings:Ec2StatusSnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessEc2StatusSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"sentry/alert_noise_audit",name:ALERT_FREQUENCY_SNAPSHOT_TOOL,
      description:"Offline: review supplied normalized distinct rule-attributed incident counts against a threshold. No false-positive, tuning or noise assertion.",
      input:AlertFrequencySnapshotInput,findings:AlertFrequencySnapshotFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessAlertFrequencySnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
    defineLocalTool({
      id:"vercel/log_drain_health_check",name:LOG_DRAIN_SNAPSHOT_TOOL,
      description:"Offline: review supplied drain configuration and observed probe evidence. No endpoint verification, ongoing delivery or health certification.",
      input:LogDrainEvidenceInput,findings:LogDrainEvidenceFindings,openWorld:false,unscoredEvidence:true,
      async run(input){
        const r=assessLogDrainEvidenceSnapshot(input,now);
        if(r.kind==="not_scored")throw new UnscoredSnapshotFailure(r.findings);
        return r.envelope;
      },
    }),
  ] as const;
}
