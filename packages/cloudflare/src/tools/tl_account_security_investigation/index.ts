import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { AccountSecurityInvestigationInput } from "./schema.js";
import { accountSecurityInvestigationHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: AccountSecurityInvestigationInput,
  handler: accountSecurityInvestigationHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
