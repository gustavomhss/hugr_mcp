// Explicit, test-only mapping to existing inventory IDs. No dynamic discovery.
import type { z } from "zod";
import type { Read, replay } from "../replay.js";
import * as aws_cloudwatch from "@hugr/aws-cloudwatch/operations-read-pilot";
import * as aws_cloudwatchFixtures from "./aws-cloudwatch.js";
import * as aws_ec2 from "@hugr/aws-ec2/operations-read-pilot";
import * as aws_ec2Fixtures from "./aws-ec2.js";
import * as aws_lambda from "@hugr/aws-lambda/operations-read-pilot";
import * as aws_lambdaFixtures from "./aws-lambda.js";
import * as aws_rds from "@hugr/aws-rds/operations-read-pilot";
import * as aws_rdsFixtures from "./aws-rds.js";
import * as pagerduty from "@hugr/pagerduty/operations-read-pilot";
import * as pagerdutyFixtures from "./pagerduty.js";
import * as sentry from "@hugr/sentry/operations-read-pilot";
import * as sentryFixtures from "./sentry.js";
import * as supabase from "@hugr/supabase/operations-read-pilot";
import * as supabaseFixtures from "./supabase.js";
import * as vercel from "@hugr/vercel/operations-read-pilot";
import * as vercelFixtures from "./vercel.js";

export type Target = {
  id: string;
  description: string;
  adapter: {
    request: z.ZodObject;
    policy: z.ZodObject;
    read(reader: ReturnType<typeof replay>, host: unknown, args: unknown, signal: AbortSignal): Promise<object>;
    review(host: unknown, args: unknown, raw: unknown): { answer: string } | null;
  };
  fixture: {
    host: object;
    cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[];
  };
};

export const targets: Target[] = [
  { id: "aws-cloudwatch/alarm_triage", description: "Check an alarm’s current state and recent transitions.",
    adapter: aws_cloudwatch, fixture: aws_cloudwatchFixtures },
  { id: "aws-ec2/instance_health_triage", description: "Distinguish instance and system status checks for a scoped instance.",
    adapter: aws_ec2, fixture: aws_ec2Fixtures },
  { id: "aws-lambda/event_source_triage", description: "Check a scoped Lambda event source mapping and its last processing observation.",
    adapter: aws_lambda, fixture: aws_lambdaFixtures },
  { id: "aws-rds/db_event_log", description: "Summarize recent event categories for a scoped DB instance.",
    adapter: aws_rds, fixture: aws_rdsFixtures },
  { id: "pagerduty/incident_context", description: "Check incident status, urgency and the linked service.",
    adapter: pagerduty, fixture: pagerdutyFixtures },
  { id: "sentry/error_backlog_overview", description: "Review unresolved issues for a single project and preserve coverage gaps.",
    adapter: sentry, fixture: sentryFixtures },
  { id: "supabase/edge_deploy_readiness", description: "Check a deployed Edge Function's version and reported status.",
    adapter: supabase, fixture: supabaseFixtures },
  { id: "vercel/deployment_failure_triage", description: "Review production deployment outcomes over a bounded period.",
    adapter: vercel, fixture: vercelFixtures },
];
