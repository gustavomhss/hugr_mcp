import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { WafRuleInvestigationInput } from "./schema.js";
import { wafRuleInvestigationHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: WafRuleInvestigationInput,
  handler: wafRuleInvestigationHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
