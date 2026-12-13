import type { Target } from "../operations/targets.js";
import * as stripe from "@hugr/stripe/acquisition-read-pilot";
import * as stripeFixtures from "./stripe.js";
import * as vercel from "@hugr/vercel/acquisition-read-pilot";
import * as vercelFixtures from "./vercel.js";
import * as pagerduty from "@hugr/pagerduty/acquisition-read-pilot";
import * as pagerdutyFixtures from "./pagerduty.js";
import * as sentry from "@hugr/sentry/acquisition-read-pilot";
import * as sentryFixtures from "./sentry.js";
import * as supabase from "@hugr/supabase/acquisition-read-pilot";
import * as supabaseFixtures from "./supabase.js";
import * as aws_cloudwatch from "@hugr/aws-cloudwatch/acquisition-read-pilot";
import * as aws_cloudwatchFixtures from "./aws-cloudwatch.js";
import * as cloudflare from "@hugr/cloudflare/acquisition-read-pilot";
import * as cloudflareFixtures from "./cloudflare.js";
import * as aws_lambda from "@hugr/aws-lambda/acquisition-read-pilot";
import * as aws_lambdaFixtures from "./aws-lambda.js";

export const targets: Target[] = [
  { id: "stripe/balance_fund_flow_reconciliation", description: "Reconcile transaction amounts, fees and net changes in one test currency.",
    adapter: stripe, fixture: stripeFixtures },
  { id: "vercel/build_cache_health", description: "Compare the selected deployment's build-to-ready interval with earlier deployments.",
    adapter: vercel, fixture: vercelFixtures },
  { id: "pagerduty/oncall_program_health_audit", description: "Compare observed assignment counts within a selected on-call scope.",
    adapter: pagerduty, fixture: pagerdutyFixtures },
  { id: "sentry/issue_triage_and_forensics", description: "Check event detail coverage for one application issue.",
    adapter: sentry, fixture: sentryFixtures },
  { id: "supabase/incident_triage", description: "Compare function execution and error counts over bounded intervals.",
    adapter: supabase, fixture: supabaseFixtures },
  { id: "aws-cloudwatch/log_error_investigation", description: "Compare occurrences of a fixed application error across adjacent windows.",
    adapter: aws_cloudwatch, fixture: aws_cloudwatchFixtures },
  { id: "cloudflare/sre_alert_investigation", description: "Check notification associations for one selected service alert policy.",
    adapter: cloudflare, fixture: cloudflareFixtures },
  { id: "aws-lambda/concurrency_capacity_planner", description: "Compare reserved concurrency with supplied demand for selected functions.",
    adapter: aws_lambda, fixture: aws_lambdaFixtures },
];
