// Test-only clock and network stub. The production host has no mock option.
import { histories } from "../providers/stripe.history.examples.mjs";
const offline = process.env.TEST_PHASE === "offline";
const sample = histories["stripe/account_capability_inspector"][offline ? "second" : process.env.TEST_PHASE];
Date.now = () => sample.now * 1000;
globalThis.fetch = async (url, init) => {
  if (offline) throw Error("provider disabled");
  if (url.origin !== "https://api.stripe.com" || init.method !== "GET") throw Error();
  const { body } = await sample.mock({ path: url.pathname });
  return Response.json(body);
};
