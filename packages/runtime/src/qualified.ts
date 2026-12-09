import type { LocalTool } from "./registry.js";

// Explicit production registry. There are zero qualified tools at baseline.
// Do not import candidate handlers until their individual acceptance gates pass.
export const qualifiedTools: readonly LocalTool[] = Object.freeze([]);
