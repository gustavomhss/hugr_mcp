# @hugr/contracts

Define a portable read-only operation with capability({name,version:1,description,
input,output,run}). Use Zod 4 strictObject for both schemas. run(args,{signal})
returns an object or Promise. await operation.invoke(args,{signal}) checks input
and output. The descriptor includes both JSON schemas. fingerprint covers
descriptor and integer version, not implementation or semantic equivalence.
Bump version when semantics change. Trusted application code only.
