import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { IncidentTriageInput } from "./schema.js";
import { incidentTriageHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: IncidentTriageInput,
  handler: incidentTriageHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
