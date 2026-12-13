import type { Target } from "../operations/targets.js";
import * as aws_cloudwatch from "@hugr/aws-cloudwatch/health-read-pilot";
import * as aws_cloudwatchFixtures from "./aws-cloudwatch.js";
import * as aws_lambda from "@hugr/aws-lambda/health-read-pilot";
import * as aws_lambdaFixtures from "./aws-lambda.js";
import * as aws_rds from "@hugr/aws-rds/health-read-pilot";
import * as aws_rdsFixtures from "./aws-rds.js";
import * as pagerduty from "@hugr/pagerduty/health-read-pilot";
import * as pagerdutyFixtures from "./pagerduty.js";
import * as sentry from "@hugr/sentry/health-read-pilot";
import * as sentryFixtures from "./sentry.js";
import * as stripe from "@hugr/stripe/health-read-pilot";
import * as stripeFixtures from "./stripe.js";
import * as supabase from "@hugr/supabase/health-read-pilot";
import * as supabaseFixtures from "./supabase.js";
import * as vercel from "@hugr/vercel/health-read-pilot";
import * as vercelFixtures from "./vercel.js";

export const targets: Target[] = [
  { id: "aws-cloudwatch/get_metric_data", description: "Align two scoped CloudWatch count series and report coverage.",
    adapter: aws_cloudwatch, fixture: aws_cloudwatchFixtures },
  { id: "aws-lambda/function_health_snapshot", description: "Compare provisioned Lambda capacity with the requested allocation.",
    adapter: aws_lambda, fixture: aws_lambdaFixtures },
  { id: "aws-rds/db_instance_health", description: "Check storage headroom for one scoped database instance.",
    adapter: aws_rds, fixture: aws_rdsFixtures },
  { id: "pagerduty/incident_health_snapshot", description: "Review incident status and timing for one PagerDuty service.",
    adapter: pagerduty, fixture: pagerdutyFixtures },
  { id: "sentry/latency_spike_investigation", description: "Compare latency quantiles over two scoped windows.",
    adapter: sentry, fixture: sentryFixtures },
  { id: "stripe/terminal_fleet_audit", description: "Count terminal readers by reported state at a single Stripe location.",
    adapter: stripe, fixture: stripeFixtures },
  { id: "supabase/replica_scale_readiness", description: "Review the projected connection budget under explicit assumptions.",
    adapter: supabase, fixture: supabaseFixtures },
  { id: "vercel/canary_health_snapshot", description: "Check a scoped canary deployment against required checks.",
    adapter: vercel, fixture: vercelFixtures },
];
