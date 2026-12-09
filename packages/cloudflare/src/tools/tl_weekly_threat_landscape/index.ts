import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { WeeklyThreatLandscapeInput } from "./schema.js";
import { weeklyThreatLandscapeHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: WeeklyThreatLandscapeInput,
  handler: weeklyThreatLandscapeHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
