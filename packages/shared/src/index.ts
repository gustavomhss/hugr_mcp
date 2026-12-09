// Neutral shared exports; the old hosted middleware is deliberately not imported.
export type * from "./types/index.js";
export * from "./constants.js";
import "./datadog/methods.js";
export { DatadogClient } from "./datadog/client.js";
export type { DatadogClientConfig } from "./datadog/client.js";
export { withRetry } from "./datadog/retry.js";
export { CircuitBreaker, sharedCircuitBreaker } from "./datadog/circuitBreaker.js";
export { RateLimitManager } from "./datadog/rateLimitManager.js";
export { formatCSV, formatYAML, enforceTokenBudget, getTokenBudget, getMaxResults } from "./formatter/output.js";
export { handleError, ToolExecutionError, noDataError, validationError } from "./formatter/errors.js";
export { IdResolver } from "./formatter/idResolver.js";
export { correlateByTimestamp, findTemporalCorrelations } from "./correlator/temporal.js";
export type { TimestampedEvent } from "./correlator/temporal.js";
export { validateHints } from "./correlator/hintFilter.js";
export { resolveMaxPages } from "./aws/pagination.js";
export { escapeQueryValue, escapeQueryFilter } from "./datadog/queryEscape.js";
