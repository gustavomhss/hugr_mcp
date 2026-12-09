import type { ToolModule } from "@hugr/kernel/tool";
import type { CloudflareClient } from "../../adapter/client";
import { meta } from "./meta.js";
import { WorkerDependencyDiagnosisInput } from "./schema.js";
import { workerDependencyDiagnosisHandler } from "./handler.js";

export const tool: ToolModule<unknown, CloudflareClient> = {
  name: meta.name,
  description: meta.description,
  schema: WorkerDependencyDiagnosisInput,
  handler: workerDependencyDiagnosisHandler as ToolModule<unknown, CloudflareClient>["handler"],
};
