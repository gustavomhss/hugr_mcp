import { it } from "vitest";
import { runToolSelectionSmoke } from "./tool-selection-smoke.mjs";

it("selects exact qualified tools through stdio while preserving complete contracts",async()=>{
  console.info("HUGR_TOOL_SELECTION "+JSON.stringify(await runToolSelectionSmoke()));
},120_000);
