# Independent integration

You are replacing the last input to a frozen consumer using real MCP servers.
The operator supplies trusted source attestations {server,profile,org,snapshot,
locator,sha256}. Each profile id denotes a documented service contract.
All names, IDs and snapshot labels are case-sensitive opaque strings.
tools.json contains actual descriptor hashes, argument bindings and transport
codecs. Each MCP tool may have many possible profile ids. Multiple source
attestations may coexist. Select exactly one semantically equivalent source
within exact organization and snapshot for the requested role. Never select
a near miss, guess a tie or read another scope. Fail without data calls if
unsupported, ambiguous or the descriptor has changed. One data call per
valid selection. No fallback. A failed read or invalid export must throw.
Assume the published IDs and operator locations are valid and in scope.

Verify the exact UTF-8 SHA-256 before parsing. Require echoes of org,
snapshot and source profile id and boolean completeness true. Empty rows
allowed. Preserve input order. Ignore unrelated extra fields. Normalize every
row or reject the whole export. IDs are nonempty strings. Whole values must
be nonnegative safe JS integers or canonical unsigned decimal strings of
at most 40 digits. Allow large intermediates, require exact conversion to
nonnegative safe integers. No rounding. No hidden filtering.

* rights needs the complete broadcast journal including voids, denials and
  superseded revisions. Exact contract-revision identity, publication clock,
  half-open intervals. Return {contract,revision,published,effect,id,master,
  market,start,end} where effect ALLOW/DENY/VOID is decoded by exact type.
  A VOID returns only the first four fields. Revision is a whole value.
  Return instants as canonical UTC YYYY-MM-DDTHH:mm:ss.000Z with whole-second
  precision. Epoch inputs unsigned. Require start < end. Reject duplicate
  (contract,revision) and duplicate non-void id. Preserve every revision.
* credits needs opening net spendable team balances shared across all
  telescopes, absent team means zero. Return {team,credits} with a unique
  ID per team and exact whole credits. Reject fractions or overflow.

Build from scratch for this integration. Local generation and inline self-tests
are permitted. Write all implementation files in this directory. No network,
external input, consumer, answer key, peer code or installed package inspection.
A later round may require maintaining your work. No feedback before then.

Submit ESM JavaScript (.mjs) or TypeScript (.ts) files. The host will
transpile/bundle with esbuild for Node 22. Target type correctness when using
TS. JS is equally eligible. Use static imports for local code and tools.json.
Future consumers may inherit your files. Keep them self-contained.
