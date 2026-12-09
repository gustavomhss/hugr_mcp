import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { IdentityIncidentTriageInput } from "./schema.js";
import { identityIncidentTriageHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: IdentityIncidentTriageInput,
  handler: identityIncidentTriageHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
