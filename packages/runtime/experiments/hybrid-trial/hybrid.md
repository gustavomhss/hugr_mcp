Implement integration.ts (or integration.mjs) exporting named integration
with define from './sdk.js'. GUIDE.md and sdk.ts are provided. The runtime
automatically checks the rules in COMMON.md, subject to the exact mappings,
claims and transforms you supply. Include both equivalent and decoy profiles.
Use the supplied tools.json and static imports. No SDK changes, filesystem
or network access from callbacks. Do not implement an MCP client.
