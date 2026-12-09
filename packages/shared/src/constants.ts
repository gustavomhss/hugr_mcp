// SS-003: Shared constants — exact values from spec P08

import type { DatadogApiName } from "./types/index.js";

// === SYSTEM ===
export const MCP_SERVER_NAME = "hugr-toolkits";
export const MCP_SERVER_VERSION = "1.0.0";

// === TOKEN BUDGETS ===
export const TOKEN_BUDGET_CONCISE = 2_000;
export const TOKEN_BUDGET_DETAILED = 5_000;
export const TOKEN_BUDGET_HARD_LIMIT = 5_000;

// === RATE LIMITS (Datadog API, per hour) ===
export const RATE_LIMITS: Record<DatadogApiName, number> = {
  metrics: 100,
  spans: 300,
  events: 300,
  monitors: 60,
  slo: 60,
  service_catalog: 60,
  incidents: 60,
  dora: 120,
  logs: 300,
  usage_metering: 60,
  apm_config: 60,
  logs_config: 60,
  monitor_config: 60,
  downtimes: 60,
  slo_corrections: 60,
  dashboards: 60,
  dashboard_lists: 60,
  embeds: 60,
};

// === CACHE TTLs (seconds) ===
export const CACHE_TTLS: Record<DatadogApiName, number> = {
  metrics: 60,
  spans: 300,
  events: 120,
  monitors: 300,
  slo: 300,
  service_catalog: 3_600,
  incidents: 60,
  dora: 120,
  logs: 120,
  usage_metering: 300,
  apm_config: 3_600,
  logs_config: 3_600,
  monitor_config: 3_600,
  downtimes: 300,
  slo_corrections: 300,
  dashboards: 300,
  dashboard_lists: 3_600,
  embeds: 3_600,
};

// === TIMEOUTS ===
export const TOOL_TIMEOUT_MS = 30_000;
export const API_CALL_TIMEOUT_MS = 10_000;
export const CIRCUIT_BREAKER_THRESHOLD = 5;
export const CIRCUIT_BREAKER_RESET_MS = 60_000;

// === CORRELATION ===
export const TEMPORAL_CORRELATION_WINDOW_MS = 300_000; // ±5 min

// === PAGINATION ===
export const MAX_RESULTS_DEFAULT = 10;
export const MAX_RESULTS_DETAILED = 50;
export const PAGINATION_DEFAULT_OFFSET = 0;

// === CSV (RFC 4180) ===
export const CSV_DELIMITER = ",";

// === TOKEN ESTIMATION ===
export const CHARS_PER_TOKEN = 4; // Rough heuristic

// === INV-S008: Forbidden conclusion words ===
export const CONCLUSION_FILTER_WORDS = [
  "caused by",
  "caused",
  "because",
  "root cause",
  "fault",
  "blame",
  "likely",
  "suggests",
  "probably",
  "may indicate",
  "appears to be",
  "seems like",
] as const;
