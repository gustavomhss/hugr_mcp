import { checkSources } from "./check-sources.js";
import { targets as health } from "../health/targets.js";
import { checkComparison, checkLimitations } from "../operations/check-comparison.js";
import { targets as operations } from "../operations/targets.js";
import { targets as review } from "../review/targets.js";
import { targets as scope } from "../scope/targets.js";
import { targets } from "./targets.js";

checkComparison(targets, [...operations, ...health, ...review, ...scope]);
checkLimitations(targets, new Map([
  ["stripe/balance_fund_flow_reconciliation", /test postings only/],
  ["vercel/build_cache_health", /cache unknown/],
  ["pagerduty/oncall_program_health_audit", /workload unknown/],
  ["sentry/issue_triage_and_forensics", /selected_events_only$/],
  ["supabase/incident_triage", /Synthetic counts only/],
  ["aws-cloudwatch/log_error_investigation", /returned events only|unknown/],
  ["cloudflare/sre_alert_investigation", /Delivery unknown/],
  ["aws-lambda/concurrency_capacity_planner", /Live usage unknown/],
]));
checkSources(targets, 8);
