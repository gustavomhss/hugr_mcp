import { examples } from "./aws-records.examples.mjs";

function database(id, lag) {
  const e = examples[id];
  const {databases:[{stableSince,...target}],start,asOf,...config} = e.options;
  const first = {
    ...e,options:{...config,...lag,trackConfiguration:true,databases:[target],
      stability:[{id:target.id,stableSince}]},
    async mock(call) {
      const r = await e.mock(call);
      if (r.DBInstances && config.exclusiveAllocationTag) {
        r.DBInstances[0].TagList=[{Key:config.exclusiveAllocationTag,Value:target.tagValue}];
      }
      return r;
    },
  };
  return {first,second:{...first,now:first.now+10}};
}

const rotation = examples["aws-security/secrets_rotation_compliance"];
const {arn,item,startsAt} = rotation.options.secrets[0];
const first = {
  ...rotation,options:{...rotation.options,trackRotations:true,secrets:[{arn,item}],
    calendar:[{item,cycle:"A",startsAt,dueAt:rotation.now}]},
};
const second = {
  ...first,now:first.now+600,query:{asOf:first.now+600},
  options:{...first.options,calendar:[{item,cycle:"B",startsAt:first.now+1,dueAt:first.now+3600}]},
  async mock(call) {
    return {...await first.mock(call),LastRotatedDate:new Date((first.now+300)*1000).toISOString()};
  },
};
export const histories = {
  "aws-rds/db_cost_optimizer":database("aws-rds/db_cost_optimizer",{lagDays:2}),
  "aws-rds/db_instance_health":database("aws-rds/db_instance_health",{lagMinutes:3}),
  "aws-security/secrets_rotation_compliance":{first,second},
};
