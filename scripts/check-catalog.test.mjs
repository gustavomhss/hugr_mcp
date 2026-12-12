import { planWorkspaces } from "./ci-workspaces.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { check, validateInventory, validateProviderWorkspaces } from "./check-catalog.mjs";

const candidate = {id:"demo/health", path:"packages/demo/src/tools/tl_health", status:"imported_unverified"};
const sample = () => ({schemaVersion:1,tools:[{...candidate}],designs:[{id:"next",group:"demo",status:"designed"}],unresolvedRefactorNames:[]});
const actual = new Set([candidate.path]);
const valid = (p) => p.startsWith(candidate.path + "/");
test("actual inventory is complete and internally consistent", () => {
  const counts = check(fileURLToPath(new URL("..", import.meta.url)));
  assert.ok(counts.tools > 0);
  assert.ok(counts.designs >= counts.pendingDesigns);
});
test("valid candidate has no errors", () => assert.deepEqual(validateInventory(sample(), actual, valid), []));
test("uncataloged tools fail closed", () => assert.match(validateInventory(sample(), new Set([...actual, "packages/demo/src/tools/tl_other"]), valid).join(), /uncataloged/));
test("missing artifacts and missing directories fail", () => assert.match(validateInventory(sample(), new Set(), () => false).join(), /missing tool directory.*missing artifact/s));
test("duplicate ids and paths fail", () => { const i=sample(); i.tools.push({...candidate}); assert.match(validateInventory(i, actual, valid).join(), /duplicate tool id.*duplicate tool path/s); });
test("qualified entry requires evidence and MCP name", () => { const i=sample(); i.tools[0].status="qualified"; assert.match(validateInventory(i, actual, valid).join(), /MCP name.*qualification evidence/s); });
test("design cannot be qualified before implementation", () => { const i=sample(); i.designs[0]={id:"next",group:"demo",status:"qualified",toolId:candidate.id}; assert.match(validateInventory(i,actual,valid).join(), /design qualified before/); });
test("a duplicate design is rejected", () => { const i=sample(); i.designs.push({...i.designs[0]}); assert.match(validateInventory(i,actual,valid).join(), /duplicate design/); });
test("provider-qualified tool ids distinguish same basename", () => { const i=sample(); i.tools.push({id:"other/health",path:"packages/other/src/tools/tl_health",status:"imported_unverified"}); const a=new Set(i.tools.map(t=>t.path)); assert.deepEqual(validateInventory(i,a,()=>true),[]); });

test("provider workspace requires a manifest, scripts, license and configs", () => {
  const manifest = {name:"@hugr/demo",license:"MIT",scripts:{typecheck:"tsc --noEmit",test:"vitest run"}};
  assert.deepEqual(validateProviderWorkspaces(sample(),()=>manifest,()=>true),[]);
  assert.match(validateProviderWorkspaces(sample(),()=>null,()=>true).join(), /missing provider workspace/);
  assert.match(validateProviderWorkspaces(sample(),()=>({...manifest,scripts:{}}),()=>false).join(), /missing provider script.*missing provider config/s);
  assert.match(validateProviderWorkspaces(sample(),()=>({...manifest,license:"UNLICENSED"}),()=>true).join(), /invalid provider license/);
});

test("qualified tools require a canonical contract and matching evidence", () => {
  const i=sample();
  i.tools[0]={...candidate,status:"qualified",mcpName:"demo_health",evidence:"evidence/demo.md"};
  const exists=p=>valid(p)||p==="evidence/demo.md";
  assert.match(validateInventory(i,actual,exists).join(),/missing\/unsupported qualified contract/);
  i.tools[0].contractVersion="hugr/1";
  assert.deepEqual(validateInventory(i,actual,exists),[]);
  i.tools[0].contractVersion="legacy";
  assert.match(validateInventory(i,actual,exists).join(),/missing\/unsupported qualified contract/);
});

test("CI matrix covers every catalogued provider and the runtime exactly once",()=>{
  const input={schemaVersion:1,tools:[{id:"b/two"},{id:"a/one"},{id:"b/three"}]};
  assert.deepEqual(planWorkspaces(input),["@hugr/mcp-runtime","@hugr/a","@hugr/b"]);
  assert.throws(()=>planWorkspaces({schemaVersion:1,tools:[]}),/invalid inventory/);
  assert.throws(()=>planWorkspaces({schemaVersion:1,tools:[{id:"../bad"}]}),/invalid tool id/);
});


test("offline qualification scope is explicit and cannot be attached to unqualified entries", () => {
  const i=sample();i.tools[0].qualificationScope="offline_snapshot";
  assert.match(validateInventory(i,actual,valid).join(),/invalid qualification scope/);
  i.tools[0]={...candidate,status:"qualified",mcpName:"demo_snapshot",contractVersion:"hugr/1",qualificationScope:"offline_snapshot",evidence:"evidence/demo.md"};
  const exists=p=>valid(p)||p==="evidence/demo.md";
  assert.deepEqual(validateInventory(i,actual,exists),[]);
  i.tools[0].qualificationScope="live";
  assert.match(validateInventory(i,actual,exists).join(),/invalid qualification scope/);
});

test("connected metadata has a distinct lifecycle, evidence and global name", () => {
  const i = sample();
  const offline = { ...candidate, status:"qualified", mcpName:"demo_snapshot", contractVersion:"hugr/1",
    qualificationScope:"offline_snapshot", evidence:"evidence/offline.md" };
  const connected = { status:"candidate", mcpName:"demo_read", contractVersion:"hugr/1",
    qualificationScope:"provider_read_only", evidence:"evidence/read.md" };
  const errors = patch => {
    i.tools[0] = { ...offline, connected:{ ...connected, ...patch } };
    return validateInventory(i, actual, p => valid(p) || ["evidence/read.md","evidence/offline.md"].includes(p));
  };
  assert.deepEqual(errors({}), []);
  assert.deepEqual(errors({status:"qualified"}), []);
  for (const patch of [
    {mcpName:offline.mcpName}, {evidence:offline.evidence}, {evidence:"evidence/missing.md"},
    {status:"pending"}, {qualificationScope:"offline_snapshot"}, {contractVersion:"legacy"},
    {extra:true}, {mcpName:"x".repeat(129)},
  ]) assert.ok(errors(patch).length > 0);
});
