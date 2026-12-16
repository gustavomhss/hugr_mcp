# Changes since 2.0.0

## Dynamic discovery

Add [`--discover`](../clients.md#dynamic-discovery) for agents to search, inspect and run diagnostics through three tools. Glama uses the synthetic catalog alongside six investigations. A local selection limits execution to its own registry. Existing launcher modes and the 2.0.0 artifacts are unchanged.

## Investigation discovery

This is a backwards-compatible documentation change to the MCP descriptors for
`investigate_latency_spike`, `investigate_deployment_regression`,
`investigate_incident_blast_radius`, `investigate_payment_failure`,
`investigate_revenue_drop` and `investigate_cost_anomaly`. Each description
now explains the decision and a limitation. The optional `detail` field
describes when to ask for the evidence in the same session.

Only the new `properties.detail.description` changes the input schema hashes.
Removing that annotation reproduces the 2.0.0 input fingerprints. The accepted
values, default, permissions, discovery plan, output schemas, example answers
and 108 individual diagnostics are unchanged. No data migration is needed.
Reconnect clients that cache tool definitions after updating the server.

The [Glama deployment](../../distribution/README.md#glama-directory) uses the
synthetic shop. Existing installs of the offline catalog keep their original
launcher. The directory build is separate from the 2.0.0 npm and MCPB artifacts.
