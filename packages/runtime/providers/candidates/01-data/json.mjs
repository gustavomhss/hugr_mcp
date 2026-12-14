import { need, fail } from "./composer.mjs";
export function parseUniqueJSON(text) {
  try {
    const value = JSON.parse(text);
    // JSON.parse normally keeps the last repeated object member. Detect and
    // reject duplicate members before accepting the parsed representation.
    const tokens =
      /"(?:\\.|[^"\\])*"|[{}\[\]:,]|true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
    const stack = [];
    let previous = null,
      m;
    while ((m = tokens.exec(text))) {
      const t = m[0];
      if (t === "{") stack.push(new Set());
      else if (t === "[") stack.push(null);
      else if (t === "}" || t === "]") stack.pop();
      else if (t === ":") {
        const set = stack.at(-1),
          key = JSON.parse(previous);
        need(set instanceof Set && !set.has(key), "invalid_response");
        set.add(key);
      }
      previous = t;
    }
    return value;
  } catch {
    fail("invalid_response");
  }
}
