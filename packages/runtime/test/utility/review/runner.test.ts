import { targets as health } from "../health/targets.js";
import { checkComparison, checkLimitations } from "../operations/check-comparison.js";
import { targets as operations } from "../operations/targets.js";
import { targets } from "./targets.js";

checkComparison(targets, [...operations, ...health]);

const limitations = new Map<string, RegExp>([
  ["stripe/account_capability_inspector", /snapshot only|unavailable:/],
  ["vercel/artifact_storage_audit", /SAMPLE ONLY|UNKNOWN\//],
  ["pagerduty/escalation_resolver", /handoffs unverified|coverage unknown/],
  ["sentry/alert_noise_audit", /config_only/],
  ["supabase/connection_pool_diagnostics", /client count unknown|utilization unknown/],
  ["aws-cloudwatch/filter_log_events", /returned logs only|total unknown|matches unknown/],
  ["cloudflare/incident_triage", /downtime unknown|timing unavailable/],
  ["aws-ec2/elastic_ip_inventory", /Spare capacity unknown/],
]);

checkLimitations(targets, limitations);
