import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { WafIncidentTriageInput } from "./schema.js";
import { wafIncidentTriageHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: WafIncidentTriageInput,
  handler: wafIncidentTriageHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
