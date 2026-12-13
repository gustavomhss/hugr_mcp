# Discovery cost of the offline registry

The server advertises every qualified output contract. The pinned TypeScript SDK asks its JSON Schema provider for a validator for every listed tool on each discovery. The error path can also carry structured evidence. Dropping those constraints would change the contract.

## Rule and equivalence

A tool with two closed envelope shapes uses the same required object for both sets of findings. Each branch still requires the key and permits no undeclared keys. An empty schema at that key permits the enclosing object to apply the common findings schema once alongside the union. Ordinary scored-only tools and optional or reference-bearing findings keep the existing representation.

A deterministic schema URI is derived from the output constraints using SHA-256. In the pinned SDK, this lets one client reuse its compiled Ajv validators when listing the same schemas again. A changed constraint changes the URI. Each new client still performs its initial compilation. Other clients may have different cache behavior. This changes the location of findings constraints for clients manually walking JSON Schema. Read the complete schema, including root properties and the union. Canonical results, payload limits, registry checks and the server validation path are unchanged.

For the 96 tools in b54d6f2, the serialized list fell from 1,445,365 to 1,123,534 UTF-8 bytes. All 96 descriptors matched the reference after reversing the factoring and removing the new IDs. The SHA-256 of the reconstructed list is `cedf650a293d1c3838fccd2f606be93984674f2c58e3582440c0df2bd9280c1e`. Treat this as evidence for that revision only. Bytes are not model tokens.

## Reproduction

Create two disposable checkouts of the reference and candidate. Copy the two discovery diagnostic scripts from the candidate to the same paths in the reference. In each checkout use the production dependencies only.

```sh
pnpm --filter @hugr/mcp-runtime... install --prod --frozen-lockfile
node packages/runtime/test/discovery-equivalence.mjs
node packages/runtime/test/discovery-benchmark.mjs
node packages/runtime/test/install-smoke.mjs
```

Compare expanded digests and the actual advertised byte counts. Run five interleaved pairs of the benchmark with a new process on each side. Record the node version and both source revisions. A sample includes client connection, two complete list calls, one scored invocation and one unscored invocation. The separately reported client CPU and validator times are included in list time. The validator measurement wraps the official provider unchanged and includes both cache lookup and compilation. List sizes exclude transport framing. The installation smoke verifies every scored and unscored fixture after first discovery in JSON mode and after rediscovery in summary mode. It retains its existing limits.

The benchmark measures a local synthetic client. It does not exercise a remote provider, real model selection, token accounting or non-SDK client compatibility.
