Create a new independent contract for a read-only local application. Node 22,
TypeScript ESM or JS, Zod 4 available. Separate the business contract and
decision (contract.ts) from mappings (feeds.ts). Initial authors implement
all four transports as needed by their method, including tools for future
feeds. A new maintainer will later supply more mappings in extra.ts without
editing any original files. Do not import other feeds from mappings. Imports
use .js suffix for local TypeScript. No unrelated files, real data or services.

Each request identifies an exact versioned contract, org and snapshot (opaque
nonempty strings) and input. For each role in documented order require one
semantically matching profile from operator sources with exact contract,
org and snapshot. A near miss has different business claims. Unknown profile
within that scope, missing match or tie for ANY role must fail before data
reads. Ignore other scopes. Discover tools, verify pinned descriptors and
source SHA-256 format before data reads. Read exactly once per role in order.
Verify digest of exact UTF-8 text, parse JSON {org,snapshot,profile,complete,rows}.
Check all three scope echoes exactly, require boolean true and an array.
Normalize to the business records specified below. Preserve row order and
validate all rows, including unused ones. Reject duplicate canonical keys
per role. On any failure throw immediately, no fallback or subsequent reads.
Output {sources:{roleName:[...],...},answer} with exact normalized records
and decision JSON. No IO from business logic or mappings. You can self-test
in memory. Do not open other directories. Do not solicit grades or assistance.

Enforce ALL independent uniqueness constraints within each role across the
entire normalized export. Preserve typed values and component boundaries.
One violation requires a refusal before another read. Validate the input
before data calls. Require the exact contract ID, including its version.

Use conventional explicit types for decoder return values to avoid widening
literal unions. Multiple roles may use the same physical server and tool,
with distinct profiles. Do not assume role from tool or server name.
