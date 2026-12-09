import type { LocalTool } from "./registry.js";
import { createStripeSnapshotCandidates } from "./candidates/stripe-snapshots.js";

// Explicit offline-only registry. No live provider adapters are registered.
// Qualification scope and evidence are recorded in the canonical catalog.
export const qualifiedTools: readonly LocalTool[] = Object.freeze([...createStripeSnapshotCandidates()]);
