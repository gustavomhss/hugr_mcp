import { examples } from "./stripe.examples.mjs";

const id = "stripe/account_capability_inspector";
const original = examples[id];
const options = {
  automatic: true, account: "shop", id: "acct_A",
  capabilities: [{ id: "card_payments", alias: "cards" }],
};
export const histories = {
  [id]: {
    bootstrap: true,
    first: { ...original, options },
    second: {
      ...original, options, now: original.now + 20,
      async mock(call) {
        const result = await original.mock(call);
        result.body.requirements.current_deadline = original.now + 60;
        return result;
      },
    },
  },
};
