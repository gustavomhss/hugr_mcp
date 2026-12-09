# aws-ec2 provider candidate workspace

Imported diagnostic implementations remain unqualified and are not exposed through MCP discovery or execution. The adapter and formatter support were recovered from the pinned upstream source, with legacy tier restrictions removed. No hosted server registration or deployment configuration is included.

Run `pnpm --filter @hugr/aws-ec2 typecheck` and `pnpm --filter @hugr/aws-ec2 test`. Use mocked or explicitly authorized sandbox providers only. These gates do not constitute production qualification.
