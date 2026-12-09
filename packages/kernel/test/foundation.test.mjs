import test from "node:test";
import assert from "node:assert/strict";
import { formatCSV, getTokenBudget, enforceTokenBudget, ToolExecutionError, handleError } from "../dist/formatter/index.js";
import { withRetry, CircuitBreaker } from "../dist/http/index.js";
test("CSV preserves quoted field boundaries", () => {
  assert.equal(formatCSV([{name:"a,b",value:'a"b'}], ["name","value"]), 'name,value\n"a,b","a""b"');
});
test("configured and default budgets are bounded", () => {
  assert.equal(getTokenBudget({HUGR_TOKEN_BUDGET:10000}),5000);
  assert.equal(getTokenBudget(),2000);
  assert.match(enforceTokenBudget("a".repeat(1000),100),/truncated/);
});
test("typed errors keep their classification", () => {
  assert.equal(handleError(new ToolExecutionError("invalid_params","invalid","check input")).error,"invalid_params");
});
test("unknown errors use a generic response", () => {
  const r=handleError(new Error("arbitrary internal detail"));
  assert.equal(r.error,"internal"); assert.ok(!r.message.includes("arbitrary internal detail"));
});
test("retry succeeds after a transient failure",async()=>{
  let calls=0;
  const r=await withRetry(async()=>{if(++calls===1)throw new Error("503");return "ok";},{maxRetries:1,baseDelayMs:0,maxDelayMs:0});
  assert.equal(r,"ok"); assert.equal(calls,2);
});
test("invalid input is not retried",async()=>{
  let calls=0;
  await assert.rejects(withRetry(async()=>{calls++;throw new ToolExecutionError("invalid_params","invalid","check input");},{maxRetries:3,baseDelayMs:0}));
  assert.equal(calls,1);
});
test("circuit breaker state is endpoint-scoped",()=>{
  const cb=new CircuitBreaker({threshold:2,resetMs:10000});
  cb.recordFailure("one");cb.recordFailure("one");
  assert.equal(cb.canExecute("one"),false);assert.equal(cb.canExecute("two"),true);
  cb.reset("one");assert.equal(cb.canExecute("one"),true);
});
