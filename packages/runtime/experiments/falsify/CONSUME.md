Solve TASK.md. Discover published tables only via node client.mjs search
followed by terms (returns a JSON array ranked by number of matching terms,
ties by id). Scope results with ordinary Node pipes if needed. Catalog size
is 5000. Search again with different terms if useful. Use node client.mjs
show ID ... to inspect metadata. Beware of misleadingly similar versions,
scope, clocks and units. Do not read raw catalog or index files.
Choose contracts yourself. Write roles.json mapping your own unique aliases
to the exact contract IDs in required reading order of YOUR choice. Then
run node client.mjs use roles.json to save selection.json.
Write decision.mjs exporting a synchronous function decide(data,{at})
returning exactly the requested JSON. data[alias] is the validated array
of canonical rows for that contract. Resolve wire names to canonical via
integration maps if needed. Use pure Node 22 JS without imports or IO.
No new registrations or edits. For missing evidence write refusal.json only.
