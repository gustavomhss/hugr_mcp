# hugr_mcp

Clean monorepo of HuGR MCP tools that passed adversarial triage.

## What's here

- **Protocol** — shared primitives for composite tools (Decision, Onset, Join, Memory, Impact, next_actions, Degraded, Skill)
- **SOTA tools** — the composite tools built after triage (AWS, Stripe, Vercel, Sentry, PagerDuty, Supabase, CloudWatch)
- **Ledger** — triage results for the original toolkit (which tools were REFACTOR candidates vs KILL)

## Triage summary (original toolkit)

| Package | KEEP | REFACTOR | KILL |
|---------|------|----------|------|
| Stripe  | 0    | 15       | 35   |
| Vercel  | 0    | 18       | 22   |
| PagerDuty | 0  | 12       | 22   |
| Sentry  | 0    | ~5       | ~5   |

The original tools had **0 KEEP**. The REFACTOR candidates are listed in `TRIAGE_LEDGER.md` and can be elevated with joins.

## Structure

```
packages/
  shared/          # protocol primitives
  aws-ec2/         # SOTA tools
  aws-iam/
  aws-cloudwatch/
  stripe/
  vercel/
  sentry/
  pagerduty/
  supabase/
```

## Install

```bash
git clone https://github.com/gustavomhss/hugr_mcp
cd hugr_mcp
pnpm install
```
