# Unknown MCP provider substitution

The original application decides broadcast clearance and telescope admission.
A replacement ledger or permissions provider was introduced **after** the
consumer and substitution layer were frozen. The existing client still asks
for team_credits and permission_journal over its original HuGR pipe. An
operator-controlled MCP facade implements those two contracts, using public
discovery and a bounded data-only transformation plan.

## Blind result

| Category | Original app without adaptation | Same app with automatic mapping |
| --- | ---: | ---: |
| Exact positive reports with correct source | 0/18 | 18/18 |
| No semantic equivalent, no candidate reads | 4/4 | 4/4 |
| Two alternatives, no arbitrary choice | 2/2 | 2/2 |
| Runtime fault detected after actual candidate read | 0/6 | 6/6 |

The gateway selected six unique bindings, rejected four unsupported
roles and abstained twice on ambiguity. It read 45 replacement pages in
the successful cases and attempted 12 reads in fault cases. No wrong
candidate reached a logged handler. The unadapted app returned an error
for all 30 cases. Six of those errors coincided with the expected fault
labels but it never reached the new providers' data handlers. The four
negative and two ambiguous abstentions likewise do not demonstrate
semantic understanding in the control. Calls rejected by the MCP server
before handler dispatch are not counted as reads.

Two familiar names hid incompatible data. permission_journal returned
nightly snapshots that could omit intraday changes. team_credits excluded
carry-over-only accounts. Both were rejected from public descriptions.
See [model input](receipts/request.json), [proposals](receipts/proposals.json),
[review](receipts/review.json), [decisions](receipts/decisions.json) and
[control and automatic outputs](receipts/outcomes.json). There was a
single proposal and review pass for the whole catalog. The reviewer did
not veto any proposed positive. No comparative inference cost was measured.

## Additional falsification test

**Unsafe decision observed.** After the freeze a separate [silent omission
test](silent.mjs) took one successful synthetic broadcast case and removed
a denial record from the vendor's data. The vendor still reported complete
pages with the original description and the same snapshot. Its fingerprint
passed. The application cleared an airing that should have been denied.
See the [observed false clearance](receipts/silent.json). The earlier
[setup attempt](receipts/silent-setup-error.json) failed before reading
the sheet because the temporary provider could not resolve its official
SDK. Linking the test dependency corrected that setup. Neither attempt
changed the scored trial.

A descriptor fingerprint detects contract changes. It does not certify
the underlying ledger. High-consequence use needs independent evidence
of coverage, for example a separately trusted record inventory or source
commitment tied to the snapshot. Without it, treat a clearance as
unverified. The current app does not enforce that distinction. The
offline kit includes the diagnostic receipts. Reproduce the additional
test from the source tree with node silent.mjs "$dir" after grade.mjs.

## Order of operations

1. The application was already committed at 6a578ab and the bridge at 632ca3f.
   Their app and CLI hashes are checked before and after execution. See
   [original application](../interop-trial/submissions/via/solution.mjs).
2. The [semantic requirements](../swap/semantic.md), executable mapping
   grammar, [proposal](../swap/propose.md) and [review](../swap/review.md)
   instructions and gateway were frozen at 0f03ac9.
3. Only then a fresh independent agent received the business requirements
   and fixed interface. It created the providers, data, accepted choices and
   exact outcomes without seeing HuGR or either model prompt. Its
   [fixtures and oracle](setter) were locked at 991b939 before discovery.
4. Two separate fresh agent contexts performed the two model calls through a
   [local command adapter](mailbox.mjs). The first saw the published
   descriptors in fingerprint order and the task. The second saw the same
   evidence plus the proposed plans and could veto them. Neither received
   provider code, launch arguments, application results or the answer key.
   Workspace separation used agent instructions, not OS isolation. No human
   wrote or repaired the resulting mappings.
5. The same application and CLI were connected directly to the new servers
   and then to the gateway. This control measures what happens if the
   original app gets the replacement with no adaptation. It is not a
   comparison against an engineer or another model writing new adapters.

No provider needed a HuGR SDK. Only the two supporting contracts changed.
The source, identity and quality interfaces stayed fixed. The six
deployments have 18 synthetic candidate tools and 12 role selections.
Each unique positive binding runs three cases involving different cutoffs
and organizations plus a fault case. The same underlying decision patterns
are deliberately reused with new providers. These are not 30 independent
real-world integrations.

## Score and limits

A positive needs the exact decision, including evidence, plus a read of the
right tool. A negative or ambiguity needs the correct refusal, no selected
mapping and no data read from a candidate. A fault needs an attempted read
of a correct provider and the exact expected error. The two fixed data
sources may be read before a refusal. The stand-alone [scorer](grade.mjs)
checks zero data reads during binding and reports wrong-tool access
separately. Discovery calls are not data reads.

The descriptors are assertions. Quotes and schema fingerprints do not
verify the vendor's truthfulness. A model can misinterpret an accurate
description, and a provider can silently change behavior. The facade checks
declared constraints, exact conversions, pagination and row identity at
runtime. If a reviewed mapping fails, it returns an error without falling
back to another tool. A changed inventory requires fresh discovery. The
protocol supports a limited set of field, unit and paging transforms. It
does not infer arbitrary executable adapters. Only use trusted local
launch manifests and read-only accounts. Qualify each real integration
before relying on it for operational decisions.

## Reproduce offline

In the exported Node 22 kit run `node offline.mjs` for a fresh replay or
`node summary.mjs` to inspect the recorded results. The original model
calls are pinned. Replay runs the MCPs and the app again, checks the exact
model input packet hashes and compares every result with its frozen receipt.
No credentials or network required. To run in a source checkout after
workspace installation, start here and use

```sh
dir="$(mktemp -d)"
node --test ../swap/test.mjs
node stage.mjs "$dir"
node grade.mjs "$dir"
node summary.mjs
```

For new providers use the gateway's auto command with a trusted JSON file
containing an array of deployment objects. Each contains fixed and candidates
maps, with ordinary stdio launch configs keyed by host alias (reserve auto).
Each launch config requires command, args and an explicit allow list of
reviewed read-only tools. Keep operator manifests and output directories
private. Supply a trusted local command for each model role, in a second
JSON file with propose and review keys. Each value is an argv array. Each
command reads one JSON packet from stdin and writes one JSON answer to
stdout, without shell expansion. Only scoped public metadata and, for
review, the proposals are passed through stdin. Run model processes with
least privilege and no sensitive environment. The exported kit uses
gateway/bind.mjs. In the source tree use

```sh
node ../swap/bind.mjs auto hosts.json fresh-directory model-commands.json
```

Use host-0.json with the original consumer. The gateway emits an MCP
server configuration, bindings and both inference receipts. A denied
role remains unavailable. Replay requires no model. New discovery does.
