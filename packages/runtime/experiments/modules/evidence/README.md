# @hugr/evidence

Standalone digest(json) returns hex SHA-256 of compact JSON with recursively
sorted object keys and stable array order. For finite JSON values only.
evidence(max=1000) creates an in-memory per-operation set.
.add(source,id,row) returns {source,id,sha256} with an immutable fingerprint of
the row. Duplicate string references must describe the same content. .list()
returns references in insertion order. Supply public source labels and IDs.
Digests alone cannot verify origin or make sensitive low-entropy facts private.
