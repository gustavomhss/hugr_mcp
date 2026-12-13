import { targets as health } from "../health/targets.js";
import { checkComparison, checkLimitations } from "../operations/check-comparison.js";
import { targets as operations } from "../operations/targets.js";
import { targets as review } from "../review/targets.js";
import { targets } from "./targets.js";

checkComparison(targets, [...operations, ...health, ...review]);
checkLimitations(targets, new Map([
  ["stripe/authorization_pattern_analysis", /test snapshot only/],
  ["vercel/broken_env_recovery_check", /UI fixtures only/],
  ["pagerduty/incident_automation_triage", /execution unverified/],
  ["sentry/incident_triage", /association_only/],
  ["supabase/fleet_cost_audit", /Synthetic ledger (only|unavailable)/],
  ["aws-cloudwatch/get_metric_statistics", /observed samples only|latency unknown|no observed samples/],
  ["cloudflare/platform_incident_triage", /Host totals only/],
  ["aws-ec2/network_interface_diagnosis", /Toy ledgers only/],
]));
