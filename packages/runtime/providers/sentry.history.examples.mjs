import { examples } from "./sentry.examples.mjs";

const id = "sentry/release_regression_analysis";
const base = examples[id];
const {start,end} = base.options;
const common = {...base.options,carryBaseline:true,issues:[{id:"77",alias:"bug"}]};
export const histories = {
  [id]:{
    first:{
      ...base,
      options:{...common,baseline:{at:start,rows:[{issue:"bug",state:"open"}]},
        transitions:{coverage:"complete",rows:[{id:"change1",issue:"bug",at:end-30,action:"resolved"}]}},
    },
    second:{
      now:base.now+240,
      options:{...common,start:end,end:end+240,release:"v3"},
      query:{...base.query,release:"v3"},
      async mock(call) {
        const result = await base.mock(call);
        if (Array.isArray(result.body)) {
          result.body[0].eventID = "b".repeat(32);
          result.body[0].dateCreated = new Date((end+20)*1000).toISOString();
        }
        return result;
      },
    },
  },
};
