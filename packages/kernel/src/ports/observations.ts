import type { ZodType } from "zod";

// A host supplies a reader already restricted to the selected provider scope.
// No implicit network fallback, session discovery or retry in the analyzer.
export interface ObservationReader {
  get(path: string, query: Record<string, string>, signal: AbortSignal): Promise<unknown>;
}

const reasons = ["timeout", "not_found", "unavailable", "access_denied", "rate_limited"] as const;
type Reason = typeof reasons[number];

export type Observation<T> =
  | { state: "observed"; value: T }
  | { state: Reason | "malformed" };

export async function observe<T>(
  source: ObservationReader, signal: AbortSignal, schema: ZodType<T>,
  path: string, query: Record<string, string> = {},
): Promise<Observation<T>> {
  signal.throwIfAborted();
  let value: unknown;
  try {
    value = await source.get(path, query, signal);
  } catch (error) {
    signal.throwIfAborted();
    // Only a typed reason supplied by the reader may indicate confirmed absence.
    // Never classify from arbitrary message text or return the exception payload.
    const reason = error instanceof Error && "reason" in error ? error.reason : undefined;
    return { state: reasons.find(code => code === reason) ?? "unavailable" };
  }
  signal.throwIfAborted();
  const parsed = schema.safeParse(value);
  return parsed.success ? { state: "observed", value: parsed.data } : { state: "malformed" };
}
