# Successful observations without a score

`hugr/observation/1` is an additive contract for a completed, schema-validated observation report. It answers a concrete operator question without requiring a numerical score. The first consumer is the isolated [PagerDuty grouping candidate](pagerduty-grouping-session.md).

```json
{
  "protocol": "hugr/observation/1",
  "tool": "pd_service_grouping_observation",
  "findings": {
    "scope": { "id": "S1", "name": "Checkout" },
    "answer": { "state": "absent", "serviceId": "S1" },
    "observations": [
      {
        "resource": "service",
        "serviceId": "S1",
        "outcome": { "state": "observed", "value": { "id": "S1", "name": "Checkout" } }
      },
      {
        "resource": "settings",
        "serviceId": "S1",
        "page": 1,
        "outcome": {
          "state": "observed",
          "value": {
            "alert_grouping_settings": [],
            "total": 0,
            "afterFingerprint": null,
            "beforeFingerprint": null
          }
        }
      }
    ]
  }
}
```

This example establishes absence only for the bound service and the complete empty response represented by its observations. It is synthetic documentation, not an account observation.

## Meaning and validation

The wrapper contains exactly `protocol`, `tool` and `findings`. A tool supplies its own strict findings schema and semantic validator. The shared publication boundary checks the protocol, exact tool identity and JSON compatibility, then rejects any validation that changes or drops accepted data. Object key order is immaterial; array order, values, omitted fields and explicit nulls are preserved. It does not invent a score, confidence, impact, timestamp or memory record.

A successful invocation means that a complete report was produced and validated. It does not mean that every upstream read succeeded. In the PagerDuty contract, an observed configuration, confirmed absence, unavailable source, incomplete pagination and identity mismatch have distinct typed states. The accepted earlier observations remain alongside a later source failure. Source failures therefore can be findings of a successful report; an unexpected exception is not converted into findings.

The protocol does not independently prove source authenticity, real-account permissions, causal relationships or operational usefulness. Those require tool-specific evidence.

## Full evidence and the fixed byte boundary

The complete canonical wrapper must occupy **at most 20,000 UTF-8 bytes** when serialized as JSON. This limit is fixed for this protocol. Both the text block and `structuredContent` contain that same complete object. Summary mode preserves it unchanged because there is no scored decision to summarize. MCP transport may exceed 20,000 bytes because it includes both representations; that transport size is measured separately.

Admission is atomic. If the valid complete report exceeds the limit, the tool returns the existing fixed `payload_too_large` MCP error, without a partial `structuredContent` report. It does not remove members, pages or findings, or relabel a large valid result as malformed or insufficient evidence. An oversized MCP call supplies no report; callers must not infer an empty result from that rejection.

The original programmatic PagerDuty session retains its independent six-MiB report bound. This adapter does not reduce its source limits or change how it collects evidence. Large shared configurations can therefore remain valid session results while being too large for canonical MCP publication. The [evidence record](../evidence/pagerduty/service_grouping_observation.md) records both accepted and rejected size cases.

## Runtime boundary and errors

`defineObservationTool` is a sibling of the existing scored factory. The host supplies an explicit handler, strict input schema and findings schema. The factory fixes read-only, non-destructive and open-world annotations; it does not discover providers, load credentials or register a tool.

| Situation | Result |
| --- | --- |
| Valid complete report within the cap | Success with full JSON text and identical structured evidence |
| Expected unavailable, malformed, denied or incomplete upstream observation | Success only when the tool's findings schema represents and validates that state |
| Host configuration absent | Fixed `not_configured` error |
| Invalid caller input | Fixed `invalid_arguments` error before provider reads |
| Invalid, changed or non-JSON report | Fixed validation error, without echoing report data |
| Oversized complete canonical object | Fixed `payload_too_large` error, without partial findings |
| Unexpected exception | Fixed `tool_failed` error |
| Cancellation or runtime deadline | Existing cancellation/deadline handling takes precedence over late findings |

## Candidate status and compatibility

The PagerDuty adapter is exposed only by an explicit one-entry candidate map in a test host using the existing `createLocalServer`. Its input is exactly `{}`; the host binds one service and owns configuration. Caller-supplied names, IDs, endpoints, cursors and credentials are rejected. The fixture host uses controlled HTTP responses and performs no live account calls.

Official-client discovery, invocation, rediscovery, JSON/Summary parity and installation with production dependencies are separate candidate gates. Eleven complete literal expected reports were frozen independently of the provider validator. Boundary fixtures additionally cover valid large observations, atomic overflow and missing configuration.

The 108 qualified offline contracts, their descriptors, the production registry, CLI and public archive remain on their existing contracts. Catalog `connected.contractVersion` still accepts `hugr/1`; this candidate does not bypass it or mark itself qualified. Production promotion requires a reviewed catalog/registration decision, authorized live acceptance and a utility assessment for the selected REST/host contract. The new protocol alone does not close those gates.
