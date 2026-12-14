# Pilot interface · v1

Frozen internal seam for independent work. No new public MCP protocol. Each code lane exports synchronous pure functions from index.mjs in its directory. Plain JSON in/out. Reject malformed requests with TypeError, return explicit missing evidence for valid but unanswerable questions. Never evaluate user code. Bound inputs, references and output size. Use opaque aliases without personal information.

## Discovery

catalog/index.mjs exports discover({text, selected, limit = 5}). selected is a host-provided array of authorized v1.4 diagnostic IDs. Return {cards, missing}, missing is an array of short reason codes. Each card is {id, source, measure, grain, unit, clock, keys, fields, modes, requires}. id is a stable capability ID, source an exact selected diagnostic ID, measure a short canonical concept, grain/unit/clock strings, keys an array of actually observable identity fields, fields a map of available diagnostic answer paths to "number", "string" or "boolean", modes a subset of ["diagnostic","linked"], requires an array of missing prerequisites. For the two checkout measures use modes ["diagnostic","linked"] with requires ["orders","attempts"] for payment_outcome and ["requests"] for release_exposure. Linked mode is conditional on those actual host collections, not inferred keys in the aggregate answer. Cards describe possibilities, not proof of host support. No provider response records or configuration.

## Planning

planner/index.mjs exports compile({intent,cards,selected,available}). Host supplies the three latter values. intent = {question, use, operation, checks?}. question is one of the six full IDs in decisions.md. use is a list of chosen card IDs. operation is "check" or "compare_exposure". checks for check are an array of {card,field,op,value} using the supported scalar predicates of v1.4. available is a host-declared array of names of evidence collections from the next section. The agent supplies no provider options, credentials, scope, field mappings or arbitrary expressions.

Output {status, route, request, needs}. status is "ready", "missing" or "unsupported". route is "diagnostic", "composition", "linked" or null. needs is a bounded string array. A single directly answerable check routes to its authorized diagnostic with {id,checks}. A compatible series of checks produces an existing v1.4 {plan} request after contract preflight. Never imply independent checks prove a relationship. A linked request is {question,operation,use} and requires orders, attempts and requests plus compatible measures. For this vertical slice use compare_exposure only for investigate_deployment_regression. Report all unmet requirements without I/O, request null if blocked. Codex binds cards and collections to the host again before execution.

## Evidence

evidence/index.mjs exports analyze({question,scope,orders,attempts,requests}). Support investigate_deployment_regression and investigate_payment_failure first. Shape of input for the paired checkout cases follows. Arrays are separate host-normalized facts. No source has access to the final answer.

- scope = {service,environment,start,end,cutoff,currency,baseline,candidate,complete}. Times UTC integer seconds. start < end <= cutoff. Orders created in [start,end), outcomes through cutoff inclusive. baseline and candidate are distinct revision aliases. complete = {orders,attempts,requests} with boolean values.
- orders[] = {ref,order,at,amountMinor,currency}. Positive safe integer face value.
- attempts[] = {ref,order,at,state,amountMinor,currency,issuer}. state in failed, captured, pending. Each ref names a unique attempt. issuer may be null. No cross-currency sum.
- requests[] = {ref,order,at,revision,route}. revision may be null. Never infer a missing revision from the publication time or from a nearby record.
- All relations are already scoped by the host to a single service/environment/account group. The order key is only valid in that scope. No arbitrary joins. No implicit completeness, even for empty arrays.

Return {status,decision,metrics,against,gaps,refs}. status in observed, partial, inconclusive. decision is a short operator recommendation. against, gaps, refs are bounded string arrays. metrics includes failedOnly, recovered, unresolved, atRiskMinor, candidateFailed, baselineFailed, excessOrders as numbers or null. A null is unknown. Never claim causation. Additional fields allowed if documented and bounded. Measured risk and modeled excess are distinct. The integrator will validate output before it can be surfaced.
