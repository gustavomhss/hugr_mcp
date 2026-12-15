---
name: hugr-compose-correlation
description: Write or revise a HuGR Smart Query that matches events in sequence for the same order, service, revision or application. Use for before/after conditions with time limits. Use hugr-compose-query for equality joins and hugr-run-query to execute a saved plan.
---

# Compose a HuGR event sequence

Start with what to count once. Inspect the host's correlation contracts and the requested events. For the source CLI and two worked declarations see [the sequence reference](references/sequences.md). A server exposing only a saved plan cannot accept a new sequence.

- `order` links requests and payment attempts by order. A captured attempt can be partial. Choose the top-level `outcome` using the whole order at cutoff, or `any` when only the events matter.
- `service` links deployments and incident openings by host mapping. `revision` links deployments and traffic by project and commit. `application` requires at least three distinct streams. Deployments and traffic share a revision. Incidents and payments link only to the application. Use `outcome: any` for all three mapped entities.

Write one YAML or JSON declaration with `operation: correlate`, `by`, a supported `question` ID and `use` containing exactly the measurement IDs for the chosen streams, each once.

1. Write `sequence` in time order. Each step has `from` and the stream's event field and value. Only steps after the first take a required `withinSeconds` (1–2,592,000). Each gap runs from the previous matched event, strictly later through the inclusive bound. Other events may intervene.
2. Choose `outcome` and `groupBy` from that entity's contract. `groupBy` takes a single string such as `groupBy: team`. Arrays are invalid. For evidence use `output: {view: rows, fields: [ref, trace], limit: 50}`. Each entity contributes one matching path.
3. Plan before saving. Check identity, time bounds, projection and host coverage requirements. If unsupported, report the missing condition. Never infer identity from time, relax a bound or claim causation. Keep credentials and mappings with the host.
