# Function health — offline provisioned allocation scope

The original live handler and tests remain unchanged. Missing provisioned configuration data must not be interpreted as a verified absence, and configuration or lifecycle state cannot establish actual runtime health or cold-start latency.

The candidate `aws_lambda_provisioned_allocation_snapshot` compares 1–32 explicitly supplied, unique non-sensitive allocation aliases for one function at a supplied capture time. Each pair has nullable requested and allocated units; lifecycle and last-update state are separate normalized observations. The operator attests comparable non-overlapping entries and sample completeness. Retain exact signed differences for known pairs, and distinguish matching, below requested, above requested, zero request and unknown observations. Totals describe known pairs only, not a fleet. Score = exactly matching positive requests / comparable positive requests; coverage = known pairs / selected. Zero requests do not enter the score, and no comparable positive request yields an unscorable outcome. Unknown lifecycle information remains distinct from active/successful.

No real provider access, endpoints, network configuration, logs, user identities, credentials, predictions, security assessment, cold-start claims, or mutation. This is an offline allocation review only, not a qualification of the broad live health handler.

Only this offline implementation is proposed for qualification; publication requires full production CLI and standalone install CI. The original live health handler remains unregistered. See [acceptance record](../../../../../evidence/aws-lambda/provisioned_allocation_snapshot.md).
