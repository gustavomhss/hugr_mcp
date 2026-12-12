// Model tags can move. Compare only the exact artifacts admitted for this experiment.
const weights = new Map([
  ["qwen3:4b-instruct", "0edcdef34593eac1aa2be9c7d06c432dcf81945adca5eca2f27662c18f168ba0"],
  ["gemma4:12b", "6114515d63c17436a7c0417d82820ac65ad643e2806c5a3c89cb62846436ed0b"],
  ["ministral-3:14b", "4760c35aeb9d9e9c6174c2492562c0b999e80a222804fd96b1915ab72bbcdcf7"],
]);

export function operatorDigest(model) {
  const digest = weights.get(model);
  if (!digest) throw Error("Unsupported operator model");
  return digest;
}

export function checkOperatorModel({ model, digest, variant }) {
  if (operatorDigest(model) !== digest) throw Error("Operator model digest changed");
  if (model === "qwen3:4b-instruct" && variant?.toLowerCase() !== "instruct") {
    throw Error("Expected Instruct weights");
  }
}

// Post-hoc protocol diagnosis only. Do not parse assistant prose as a command.
export function withMinistralFormat(prompt) {
  const [system, ...rest] = prompt.messages;
  if (system?.role !== "system") throw Error("Missing system instruction");
  const hint = " For native tool calls use [TOOL_CALLS]function_name[ARGS] followed by a JSON object. Include the [TOOL_CALLS] prefix before the function name.";
  return { ...prompt, messages: [{ ...system, content: system.content + hint }, ...rest] };
}
