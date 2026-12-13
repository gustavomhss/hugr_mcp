import { examples } from "./aws-records.examples.mjs";

const cost = "aws-rds/db_cost_optimizer";
const storage = "aws-rds/db_instance_health";
const rotation = "aws-security/secrets_rotation_compliance";
const iam = "aws-iam/role_permission_blast_radius";
const db = () => ({
  account:"west", resolveByName:true, stableForWindow:true, databases:[{id:"store",name:"store-db"}],
});
const {id,at,trust} = examples[iam].options.approved;

export const tasks = {
  [cost]:{
    ...examples[cost],
    options:{...db(),mode:"usage_only",lagDays:2},
    question:"Which configurations were flagged and how busy was each database over the day?",
    requires:"Confirm each database identity and configuration stayed stable from the day start through collection.",
    expected:{"instances.0.flags":["gp2"],"instances.0.meanCpuBps":2000,"instances.0.rank":null,
      "instances.0.directMinor":null,billing:"unavailable"},
  },
  [storage]:{
    ...examples[storage],
    options:{...db(),lagMinutes:3},
    question:"At this rate, could free space fall to 10% within five minutes?",
    requires:"Confirm each database identity and configuration stayed stable from the first minute through collection.",
    expected:{"volumes.0.freeMiB":11000,"volumes.0.samples":3,"volumes.0.state":"within",
      "volumes.0.secondsToThreshold":92},
  },
  [rotation]:{
    ...examples[rotation],
    options:{account:"west",resolveByName:true,singleRotationPerCycle:true,
      commonCycle:{cycle:"Q",startsAt:1699747200,dueAt:1699833600},
      secrets:[{item:"primary",name:"sample"},{item:"backup",name:"secondary"}]},
    async mock(request) {
      const r = await examples[rotation].mock(request);
      if (request.input.SecretId==="sample") return {...r,Name:"sample"};
      if (request.input.SecretId==="secondary") return {...r,Name:"secondary",
        ARN:r.ARN.replace("sample-AbCd12","secondary-XyZ456"),LastRotatedDate:"2023-11-12T23:00:00Z"};
      throw Error("Unexpected secret");
    },
    question:"Which of the two secrets rotated after our common deadline?",
    requires:"Supply the shared schedule and verify at most one rotation per secret since it began, for this cycle.",
    expected:{"cycles.0.item":"backup","cycles.0.state":"on_time","cycles.1.item":"primary",
      "cycles.1.state":"late","cycles.1.firstCompletionAt":1699834200},
  },
  [iam]:{
    ...examples[iam],
    options:{scopeAlias:"west",roleAlias:"reports",roleName:"SampleRole",resolveByName:true,
      mode:"trust_only",approved:{id,at,trust}},
    async mock(request) {
      if (request.operation!=="get-role") throw Error("Unexpected IAM read");
      const r = structuredClone(await examples[iam].mock(request));
      r.Role.AssumeRolePolicyDocument.Statement[0].Principal.Service="ec2.amazonaws.com";
      return r;
    },
    question:"Has the trust principal changed since approval?",
    requires:"Supply the approved trust policy with stable statement IDs, revision ID and approval time.",
    expected:{comparison:"matched","trust.state":"changed","trust.changes.0.fields":["scope"],
      "permissions.state":"incomplete"},
  },
};
