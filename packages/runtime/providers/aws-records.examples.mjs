const aws = {accountId:"123456789012", region:"us-east-1", now:1700000000};
const start = 1699747200;
const asOf = 1699999800;
const iso = t => new Date(t*1000).toISOString();
const db = {name:"store-db",resourceId:"db-ABCDEFGHIJKLMNOPQRSTUVWXYZ",id:"store",stableSince:start};
async function rds({service,input}) {
  if (service==="rds") return {DBInstances:[{
    DBInstanceIdentifier:db.name,DbiResourceId:db.resourceId,InstanceCreateTime:iso(start-86400),
    DBInstanceArn:`arn:aws:rds:${aws.region}:${aws.accountId}:db:${db.name}`,
    Engine:"postgres",DBInstanceClass:"db.m5.large",StorageType:"gp2",AllocatedStorage:100,
  }]};
  if (service==="cloudwatch") {
    const cpu = input.MetricName==="CPUUtilization";
    return {Label:input.MetricName,Datapoints:Array.from({length:cpu?24:3},(_,i)=>({
      Timestamp:iso(cpu?start+i*3600:asOf-(2-i)*60),Unit:cpu?"Percent":"Bytes",
      Average:cpu?20:(12000-500*i)*1048576,SampleCount:cpu?60:1,
    }))};
  }
  if (service==="ce") return {ResultsByTime:[{
    TimePeriod:{Start:"2023-11-12",End:"2023-11-13"},Estimated:false,
    Total:{UnblendedCost:{Amount:"3.125",Unit:"USD"}},
  }]};
  throw Error("Unexpected service");
}
const arn = "arn:aws:secretsmanager:us-east-1:123456789012:secret:sample-AbCd12";
const roleId = "AROAABCDEFGHIJKLMNOPQ";
const trust = {Version:"2012-10-17",Statement:[{
  Sid:"Service",Effect:"Allow",Action:"sts:AssumeRole",Principal:{Service:"lambda.amazonaws.com"},
}]};
const permissions = {Version:"2012-10-17",Statement:[{
  Sid:"Report",Effect:"Allow",Action:"s3:GetObject",Resource:"arn:aws:s3:::example/report",
}]};
export const examples = {
  "aws-rds/db_cost_optimizer":{
    ...aws,options:{account:"west",start,acceptCostExplorerCharges:true,exclusiveAllocationTag:"Allocation",
      databases:[{...db,tagValue:"Store"}]},query:{start,end:start+86400},mock:rds,
  },
  "aws-rds/db_instance_health":{
    ...aws,options:{account:"west",asOf,databases:[db]},
    query:{asOf,thresholdPercent:10,horizonSeconds:300},mock:rds,
  },
  "aws-security/secrets_rotation_compliance":{
    ...aws,options:{account:"west",singleRotationPerCycle:true,
      secrets:[{item:"key",cycle:"Q",startsAt:start,dueAt:start+86400,arn}]},
    query:{asOf:aws.now},
    async mock(){return {ARN:arn,CreatedDate:iso(start-86400),RotationEnabled:true,LastRotatedDate:iso(start+87000)};},
  },
  "aws-iam/role_permission_blast_radius":{
    ...aws,options:{scopeAlias:"west",roleAlias:"reports",roleName:"SampleRole",roleId,inlinePolicy:"ReportRead",
      approved:{id:"signed",at:start,permissions,trust}},
    query:{roleAlias:"reports",approvedRevision:"signed"},
    async mock({operation}) {
      if (operation==="get-role") return {Role:{
        Path:"/",RoleName:"SampleRole",RoleId:roleId,Arn:"arn:aws:iam::123456789012:role/SampleRole",
        CreateDate:iso(start-86400),AssumeRolePolicyDocument:trust,
      }};
      return {RoleName:"SampleRole",PolicyName:"ReportRead",PolicyDocument:{
        ...permissions,Statement:[{...permissions.Statement[0],Condition:{Bool:{"aws:SecureTransport":"true"}}}],
      }};
    },
  },
};
