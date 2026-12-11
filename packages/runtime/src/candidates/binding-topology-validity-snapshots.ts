// Bounded offline candidates; original live handlers remain separate.
import { assessAddressBinding,AddressBindingInput,AddressBindingFindings,TOOL as TOOL_0 } from "@hugr/aws-ec2/address-binding-snapshot";
import { assessDependencyReachability,DependencyReachabilityInput,DependencyReachabilityFindings,TOOL as TOOL_1 } from "@hugr/pagerduty/dependency-reachability-snapshot";
import { assessCertificateValidity,CertificateValidityInput,CertificateValidityFindings,TOOL as TOOL_2 } from "@hugr/vercel/certificate-validity-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createBindingTopologyValidityCandidates(now:()=>Date=()=>new Date()){
 return [
  defineLocalTool({
   id:"aws-ec2/elastic_ip_inventory",name:TOOL_0,
   description:"Offline: reconcile supplied address binding expectations and observations, preserving unknown and unassociated states. No resource discovery, cost estimate or changes.",
   input:AddressBindingInput,findings:AddressBindingFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessAddressBinding(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"pagerduty/service_topology_snapshot",name:TOOL_1,
   description:"Offline: derive direct and transitive dependents and cycles from a supplied selected service graph. Missing paths in partial observations do not prove independence.",
   input:DependencyReachabilityInput,findings:DependencyReachabilityFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessDependencyReachability(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
  defineLocalTool({
   id:"vercel/ssl_cert_health",name:TOOL_2,
   description:"Offline: compare supplied certificate validity intervals with a supplied time and review horizon. No certificate trust, renewal or live TLS assurance.",
   input:CertificateValidityInput,findings:CertificateValidityFindings,openWorld:false,unscoredEvidence:true,
   async run(input){const report=assessCertificateValidity(input,now);if(report.kind==="not_scored")throw new UnscoredSnapshotFailure(report.findings);return report.envelope;},
  }),
 ] as const;
}
