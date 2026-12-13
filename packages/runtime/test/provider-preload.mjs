import { examples } from "../providers/stripe.examples.mjs";
const example = examples["stripe/ops_charge_refund_resolver"];
Date.now = () => example.now * 1000;
globalThis.fetch = async (url, init) => {
  if (url.origin !== "https://api.stripe.com" || init.method !== "GET") throw Error();
  const { body, headers } = await example.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
  return Response.json(body, { headers });
};
