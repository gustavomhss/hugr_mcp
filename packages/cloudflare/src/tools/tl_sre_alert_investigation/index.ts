import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { SreAlertInvestigationInput } from "./schema.js";
import { sreAlertInvestigationHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: SreAlertInvestigationInput,
  handler: sreAlertInvestigationHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
