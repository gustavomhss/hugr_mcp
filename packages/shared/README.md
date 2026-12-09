# Shared analysis libraries

The canonical new-tool contract is hugr/1, implemented in src/protocol. The two recovered incident APIs in src/incident and src/incident/protocol support the imported candidates during migration. They are not separate products and do not justify duplicate runtime infrastructure.

These modules provide statistics, correlation, memory, output, provider signal clients, error handling and legacy format compatibility. They never register or invoke an MCP tool. The old payment, subscription, identity middleware, tier quotas and free-tier allowlists are not part of this package. Compatibility type names may remain until the 108 candidates are migrated.

The current foundation CI typechecks the entire shared source and exercises deterministic primitives. Full provider integration, data isolation and protocol parity tests are later qualification gates.
