// Stripe-specific minor-unit and currency validation. All generic offline
// report primitives live in the shared protocol package.
import { z } from "zod";
export { observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";

export const currencyCode=z.string().regex(/^[a-z]{3}$/);
export const signedMinor=z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
export const nonnegativeMinor=signedMinor.min(0);
