# Contributing

Use a dedicated branch and small, reviewable commits. Start with the [roadmap](docs/roadmap.md) and [qualification standard](docs/tool-standard.md).

- Keep provider code isolated and shared abstractions small.
- Update the canonical inventory for any tool addition, removal, rename or lifecycle change.
- Never introduce a mandatory external HuGR service, account, telemetry, paid tier or license check.
- Do not add secrets, production fixtures, real customer data or live credential requirements to CI.
- Use pinned dependencies and Linux CI. Run `pnpm check` for the current foundation; provider and MCP conformance gates will be added during F1/F2.
- Do not mark an imported implementation qualified without an evidence file and passing relevant tests.
