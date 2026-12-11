// Offline-only Function URL posture analysis. No AWS SDK or live provider imports.
import { assessFunctionUrlPosture,FunctionUrlPostureInput,FunctionUrlPostureFindings,TOOL } from "@hugr/aws-lambda/function-url-posture-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure } from "../registry.js";
export function createLambdaFunctionUrlPostureCandidate(now:()=>Date=()=>new Date()){
  return defineLocalTool({
    id:"aws-lambda/function_url_exposure",
    name:TOOL,
    description:"Offline: assess supplied normalized Lambda Function URL authentication and resource-policy posture. Requires both public invocation permissions; not a complete AWS IAM authorization proof.",
    input:FunctionUrlPostureInput,
    findings:FunctionUrlPostureFindings,
    openWorld:false,
    unscoredEvidence:true,
    async run(input){
      const result=assessFunctionUrlPosture(input,now);
      if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
      return result.envelope;
    },
  });
}
