# Unseen MCP development trial

Freeze the entire SDK, package sources, docs and tests in Git first.
Then assign an independent fresh-context setter to create two novel hard
problems with synthetic inputs, public specifications and a private checker.
The setter cannot read the repository or SDK. Lock both specs and the
checker before authors start. Use two fresh-context agents with the same
default model settings, one per arm. Each authors both tasks and may run
their own tests without accessing the checker, repository, peer or network
except loopback fixtures. Use identical Node 22, official SDK 1.29.0 and
Zod 4.4.3, plus the packaged modules in just the experimental arm. Allow
selective adoption including mixed official SDK and HuGR use.

Report first scored artifacts, failures, independent acceptance counts,
authored source size (including helpers), module selection and elapsed
sessions. Do not tune code from test results. Restoring a broken checker
requires disclosing the change and retaining the original outcome.
Prefer correctness over compactness. One paired trial cannot demonstrate
typical developer efficiency or isolate a causal effect.
