# pd_dependency_reachability_snapshot — bounded offline scope

## Operator question and evidence

Which selected non-focus services have an observed dependency path to any selected focus service in the supplied graph? The snapshot derives a deterministic union of observed dependents and reports observed cycles. It does not discover services, establish real impact or health, prove independence or identify organizational orphans.

The operator supplies anonymous aliases and attests to the `supplied_selected_service_dependencies` basis. Input is a strict object with `scopeAlias`, epoch-second `capturedAt`, `selectionState` (`complete` or `partial`), that fixed `basis`, one to four unique `focusAliases`, and one to 24 unique `services`. Each service supplies only `alias`, dependency-list `state` (`complete`, `partial`, or `unavailable`) and a unique `dependsOn` list. All aliases use the shared one-to-48-character observation identifier format; every focus and dependency must be a selected service. The total directed-edge limit is 64, including self-loops. Duplicate aliases or edges, dangling references, extra fields and out-of-bound values are rejected.

`unavailable` means no dependency-list observations are supplied, so its list must be empty. Both `complete` and `partial` lists may be empty. Empty partial or unavailable lists do not establish an absence of dependencies. Observations describe the supplied selection; completeness and provenance are operator attestations, not independently verified facts.

## Direction, result sets and cycles

An edge `a -> b` means **a depends on supporting service b**. Dependents of the focus are found by following incoming edges. For `c -> b -> a` and focus `a`, the direct set is `[b]` and the transitive set is `[b, c]`. Focusing on `c` instead produces neither dependent set in that graph.

`directDependents` contains selected non-focus services with an edge directly to any focus. `transitiveDependents` is the union of **all** selected non-focus services with a path of one or more observed edges to any focus; its name includes direct dependents. The sets deduplicate diamonds, cycles and overlapping foci. All focus aliases are excluded from both sets and the score denominator, even if foci depend on each other. `withoutObservedPath` contains the remaining selected non-focus aliases. That label never asserts independence, especially when selection or dependency lists are incomplete.

`cycleComponents` preserves every observed strongly connected component containing more than one service, plus each singleton with a self-loop. These components cover the whole supplied graph, including focus aliases and disconnected cycles. A self-loop inside a larger component remains visible in the original graph and does not create an additional component. Observed cycles are descriptive evidence, not fault diagnoses. Incomplete graphs may hide more edges, paths or larger components.

Findings retain the scope alias, capture time, basis, selection state, sorted foci and original service rows with sorted dependency lists. Every derived alias list and every component's members are sorted; components are ordered by their first alias. No raw graph evidence is dropped, and input order does not change the result. The output avoids a full reachability matrix, repeated per-focus results and path witnesses. Reverse traversal visits each node once; Tarjan's deterministic SCC traversal has at most 24 recursive frames and 64 directed edges.

## Score, coverage and unscored evidence

The score is `100 * transitiveDependents.length / selectedNonFocusServices`, rounded to two decimal places with the shared percentage helper. It describes the share of the selected non-focus nodes that have an observed dependency path to any focus. Every selected non-focus node remains in the denominator, including rows with incomplete or unavailable lists. This is an observed graph statistic, not actual impact, service health, failure probability or an independence/orphan assessment. Neither high nor low scores imply a good or bad outcome.

For the fixture `a -> f`, `b -> f`, `c -> a,b`, `d -> c` and disconnected `z`, focus `[f]` yields direct `[a,b]`, transitive `[a,b,c,d]`, and without-observed-path `[z]`: four of five eligible services, or 80%. With overlapping foci `[a,b,f]`, the dependent union is `[c,d]`, and two of the three remaining nodes gives 66.67%.

Confidence is exactly the number of `complete` dependency-list rows divided by the selected row count. `coverage.completeDependencyListFraction` preserves that same fraction without percentage rounding. This is a completeness fraction, not a calibrated probability. `coverage.state` and the verdict are partial whenever selection is partial or any row is partial/unavailable. Partial selection with all rows complete therefore keeps confidence 1 while explicitly reporting partial coverage; the fraction does not measure omitted services.

If every dependency list is unavailable, or every selected node is a focus so there is no eligible non-focus denominator, the analytical result is `not_scored` with reason `insufficient_evidence`. `observedDependentSharePercent` is null and all findings remain present, including any cycles when no denominator exists. The existing runtime publishes those findings using `hugr/unscored/1`; no score or confidence is fabricated. A known empty complete list can support a scored observed zero when a denominator exists. Partial-only supplied lists can also support observed zero or observed paths, with confidence zero and explicit partial coverage.

## Publication and qualification boundary

The strict tool-specific findings schema bounds all lists and counts. The qualification fixture asserts publication below the default 20,000-byte envelope limit with 24 service aliases of length 48, four foci and exactly 64 edges. It logs `HUGR_BINDING_TOPOLOGY_VALIDITY` with the measured envelope bytes and zero provider calls. The analytical tests additionally cover direction, deduplication, direct/transitive inclusion, cycles, self-loops, disconnected nodes, incomplete evidence, both unscored cases, invalid references and bounds, raw-field rejection, and reversed input permutations.

This implementation has no provider access, live collection, credentials, real service identities, persistent history or actions. The original `pd_service_topology_snapshot` handler and its tests remain unchanged and unqualified. This is an offline candidate with a distinct public name and explicit package subpath `@hugr/pagerduty/dependency-reachability-snapshot`. Test authoring is not a claim that tests passed; promotion depends on the isolated candidate, transport and Linux CI evidence recorded by the qualification workflow.
