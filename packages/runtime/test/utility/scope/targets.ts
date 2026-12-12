import type { Target } from "../operations/targets.js";
import * as stripe from "@hugr/stripe/scope-read-pilot";
import * as stripeFixtures from "./stripe.js";
import * as vercel from "@hugr/vercel/scope-read-pilot";
import * as vercelFixtures from "./vercel.js";
import * as pagerduty from "@hugr/pagerduty/scope-read-pilot";
import * as pagerdutyFixtures from "./pagerduty.js";
import * as sentry from "@hugr/sentry/scope-read-pilot";
import * as sentryFixtures from "./sentry.js";
import * as supabase from "@hugr/supabase/scope-read-pilot";
import * as supabaseFixtures from "./supabase.js";
import * as aws_cloudwatch from "@hugr/aws-cloudwatch/scope-read-pilot";
import * as aws_cloudwatchFixtures from "./aws-cloudwatch.js";
import * as cloudflare from "@hugr/cloudflare/scope-read-pilot";
import * as cloudflareFixtures from "./cloudflare.js";
import * as aws_ec2 from "@hugr/aws-ec2/scope-read-pilot";
import * as aws_ec2Fixtures from "./aws-ec2.js";

export const targets: Target[] = [
  { id: "stripe/authorization_pattern_analysis", description: "Compare test authorization outcomes across two bounded cohorts.",
    adapter: stripe, fixture: stripeFixtures },
  { id: "vercel/broken_env_recovery_check", description: "Compare presence of nonsecret UI settings across two supplied manifests.",
    adapter: vercel, fixture: vercelFixtures },
  { id: "pagerduty/incident_automation_triage", description: "Check incident workflow references against scoped definitions.",
    adapter: pagerduty, fixture: pagerdutyFixtures },
  { id: "sentry/incident_triage", description: "Review incident and alert rule associations within one supplied scope.",
    adapter: sentry, fixture: sentryFixtures },
  { id: "supabase/fleet_cost_audit", description: "Review gross charges by project from a supplied synthetic ledger.",
    adapter: supabase, fixture: supabaseFixtures },
  { id: "aws-cloudwatch/get_metric_statistics", description: "Summarize aligned metric buckets with sample counts and coverage.",
    adapter: aws_cloudwatch, fixture: aws_cloudwatchFixtures },
  { id: "cloudflare/platform_incident_triage", description: "Compare aggregate workload throughput over bounded observation windows.",
    adapter: cloudflare, fixture: cloudflareFixtures },
  { id: "aws-ec2/network_interface_diagnosis", description: "Count agreement and gaps between two synthetic membership ledgers.",
    adapter: aws_ec2, fixture: aws_ec2Fixtures },
];
