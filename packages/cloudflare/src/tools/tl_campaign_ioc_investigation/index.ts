import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { CampaignIocInvestigationInput } from "./schema.js";
import { campaignIocInvestigationHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: CampaignIocInvestigationInput,
  handler: campaignIocInvestigationHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
