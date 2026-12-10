// Pure arithmetic for normalized, explicitly supplied capacity observations.
import { z } from "zod";
export const units=z.number().int().min(0).max(1_000_000_000);
export const count=z.number().int().nonnegative();
export const totalUnits=z.number().int().min(0).max(40_000_000_000);
