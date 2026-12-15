---
name: hugr-compose-query
description: Write or edit a relational HuGR Smart Query in YAML or JSON to filter diagnostic rows, join sources by equality, project columns or define typed inputs. Use hugr-compose-correlation for ordered events and hugr-run-query to execute a saved plan.
---

# Compose a relational HuGR Smart Query

Start with the decision and what one output row represents. Prefer a direct diagnostic when it already answers the question. If event order matters, use a supported `correlate` contract. Equality joins cannot establish chronology.

## Discover

Use the provided catalog search and inspection interface. For local authoring read [the CLI and declaration reference](references/authoring.md). A server exposing only `smart_query_saved` and `smart_query_page` can run its existing plan only.

- Map each requested condition and output to a published field. Inspect likely sources together. Check the collection's population, allowed values, units, identity and time basis. Similar field names can describe different populations.
- Use a portable measurement ID for provider substitution only when its meaning fits. An explicit diagnostic ID pins the provider. Keep account selection, paths and credentials with the host.

## Compose

Write one `operation: compose` declaration. Give each `from` entry an `as` alias and a `source`. Follow the interface's requested serialization.

- Put scalar prerequisites in `require`. Their failure means insufficient evidence. Put qualifying conditions in `where` on the alias that owns each field. Filtering a required coverage flag can turn missing evidence into a misleading empty result.
- Give **every joined alias, including the first**, its own `on` list. For one shared identity each list holds exactly one local path. Hypothetically, invoices could use `["items[].accountId"]` and accounts `["accounts[].id"]`. Each additional position adds a component of a compound key. Never concatenate both sides in one list.
- Use one array per alias. Keep independent scalar context unkeyed. Default lookups require unique matching keys after the first alias. Explicit many-to-many expansion counts combinations.
- Use typed `inputs` for changing values and `{"input":"name"}` in a filter value or scalar argument. Reserve alias prefixes for `select`, mapping each output name to `alias.path`. Set `limit` for page size.

## Verify

Plan before collecting when available. Fix rejected declarations using the reported hint and catalog. Preserve the question, thresholds and coverage requirements. Check whether a valid empty result reflects the intended population and join. Report ambiguity rather than silently broadening a query. Save the validated declaration for reuse when requested.
