import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { BgpAnomalyInvestigationInput } from "./schema.js";
import { bgpAnomalyInvestigationHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: BgpAnomalyInvestigationInput,
  handler: bgpAnomalyInvestigationHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
