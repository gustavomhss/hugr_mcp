// Staged adapter, not imported by the production qualified registry.
import { z } from "zod";
import type { RdsCostSession } from "@hugr/aws-rds/cost-review";
import { RDS_COST_TOOL, RdsCostFindingsSchema } from "@hugr/aws-rds/cost-review/report";
import { defineLocalTool, LocalToolFailure } from "../registry.js";

export function createRdsCostCandidate(session:RdsCostSession|null) {
  return defineLocalTool({
    id:"aws-rds/db_cost_optimizer",name:RDS_COST_TOOL,
    description:"Review explicitly configured RDS instance observations for configuration flags; no billing or savings estimate. Read-only.",
    input:z.strictObject({}),findings:RdsCostFindingsSchema,openWorld:true,
    async run(_input,signal){
      if(!session)throw new LocalToolFailure("not_configured");
      const report=await session.readReport(signal);
      if(report.kind==="not_scored")throw new LocalToolFailure("insufficient_evidence");
      return report.envelope;
    },
  });
}
