import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { DlpViolationTriageInput } from "./schema.js";
import { dlpViolationTriageHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: DlpViolationTriageInput,
  handler: dlpViolationTriageHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
