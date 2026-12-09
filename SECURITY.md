# Security

HuGR MCP is intended for authorized, user-owned environments. Until qualified runtime releases exist, imported handlers are development candidates and should not be deployed as a public service.

Use dedicated least-privilege read-only provider credentials and avoid committing secrets. Do not expose local stdio or a future network listener directly to the public Internet without independently reviewed authentication and isolation.

Report suspected security problems privately to the repository maintainer via GitHub private vulnerability reporting if available. Do not include live credentials or customer data in reports.
