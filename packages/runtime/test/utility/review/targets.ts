import type { Target } from "../operations/targets.js";
import * as stripe from "@hugr/stripe/review-read-pilot";
import * as stripeFixtures from "./stripe.js";
import * as vercel from "@hugr/vercel/review-read-pilot";
import * as vercelFixtures from "./vercel.js";
import * as pagerduty from "@hugr/pagerduty/review-read-pilot";
import * as pagerdutyFixtures from "./pagerduty.js";
import * as sentry from "@hugr/sentry/review-read-pilot";
import * as sentryFixtures from "./sentry.js";
import * as supabase from "@hugr/supabase/review-read-pilot";
import * as supabaseFixtures from "./supabase.js";
import * as aws_cloudwatch from "@hugr/aws-cloudwatch/review-read-pilot";
import * as aws_cloudwatchFixtures from "./aws-cloudwatch.js";
import * as cloudflare from "@hugr/cloudflare/review-read-pilot";
import * as cloudflareFixtures from "./cloudflare.js";
import * as aws_ec2 from "@hugr/aws-ec2/review-read-pilot";
import * as aws_ec2Fixtures from "./aws-ec2.js";

export const targets: Target[] = [
  { id: "stripe/account_capability_inspector", description: "Compare current, future and shared requirement counts on one test capability.",
    adapter: stripe, fixture: stripeFixtures },
  { id: "vercel/artifact_storage_audit", description: "Sum reported artifact sizes for an approved sample and report missing metadata.",
    adapter: vercel, fixture: vercelFixtures },
  { id: "pagerduty/escalation_resolver", description: "Measure level-one schedule coverage, gaps and adjacent boundaries.",
    adapter: pagerduty, fixture: pagerdutyFixtures },
  { id: "sentry/alert_noise_audit", description: "Compare enabled alert frequency settings to a threshold. Configuration only.",
    adapter: sentry, fixture: sentryFixtures },
  { id: "supabase/connection_pool_diagnostics", description: "Measure unavailable PostgREST slots and report waiting requests separately.",
    adapter: supabase, fixture: supabaseFixtures },
  { id: "aws-cloudwatch/filter_log_events", description: "Count returned BatchCompleted events and report the observed time span.",
    adapter: aws_cloudwatch, fixture: aws_cloudwatchFixtures },
  { id: "cloudflare/incident_triage", description: "Measure the union of closed incident intervals on the recent provider feed.",
    adapter: cloudflare, fixture: cloudflareFixtures },
  { id: "aws-ec2/elastic_ip_inventory", description: "Count binding observations for a fixed test selection. Spare capacity is unknown.",
    adapter: aws_ec2, fixture: aws_ec2Fixtures },
];
