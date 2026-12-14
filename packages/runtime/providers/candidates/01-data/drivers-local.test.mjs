// Strict qualification: only newly created disposable Docker databases and loopback services.
// No provider accounts, credential discovery, existing databases or external destinations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomBytes,createPublicKey} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';
import pg from 'pg';
import mysql from 'mysql2/promise';
import parquet from 'parquetjs-lite';
import {MongoClient} from 'mongodb';
import {createClient} from '@clickhouse/client';
import {S3Client} from '@aws-sdk/client-s3';
import {collectProvider} from './adapters.mjs';
import {fixture,rows,csvBytes} from './fixtures.mjs';

assert.equal(process.env.HUGR_DATA_LOCAL_QUALIFY,'1','explicit disposable local qualification required');
const exec=promisify(execFile);
const secret=()=>randomBytes(16).toString('hex');
const db='hugr_fixture',admin='fixture_admin',reader='fixture_reader';
const extra=[{...rows[0],id:'outside_scope',scope:'other'},{...rows[0],id:'outside_time',at:120},
  {...rows[0],id:'outside_cohort',cohort:'other'}];
const all=[...rows,...extra],cols=['id','scope','cohort','at','numerator','denominator'];
const values=r=>cols.map(c=>r[c]);
const ddl='id VARCHAR(96) NOT NULL, scope VARCHAR(96) NOT NULL, cohort VARCHAR(96) NOT NULL, at BIGINT NOT NULL, numerator BIGINT NOT NULL, denominator BIGINT NULL';
async function docker(args,timeout=180000){
  const {stdout}=await exec('docker',args,{timeout,maxBuffer:1024*1024});
  return stdout.trim();
}
async function container(image,port,env,fn,flags=[]){
  let id;
  try{
    id=await docker(['run','--rm','-d','--label','hugr.fixture=01-data','--publish','127.0.0.1::'+port,
      ...flags,...Object.entries(env).flatMap(([k,v])=>['--env',k+'='+v]),image]);
    assert.match(id,/^[a-f0-9]{64}$/);
    const binding=await docker(['port',id,port+'/tcp'],10000);
    const m=/^127\.0\.0\.1:(\d+)$/.exec(binding);
    assert.ok(m,'expected one loopback port');
    const imageId=await docker(['inspect','--format','{{.Image}}',id],10000);
    assert.match(imageId,/^sha256:[a-f0-9]{64}$/);
    console.log('fixture-image '+image+' '+imageId);
    await fn(Number(m[1]),id);
  }finally{if(id&&/^[a-f0-9]{64}$/.test(id))await docker(['rm','-f',id],30000);}
}
async function ready(connect,limit=60){
  let last='unknown';
  for(let i=0;i<limit;i++){
    try{return await connect();}catch(e){
      const code=String(e?.code??'unknown');
      last=/^[A-Za-z0-9_]{1,64}$/.test(code)?code:'unknown';
      if(['PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED','ER_ACCESS_DENIED_ERROR'].includes(last))throw Error('fixture_authentication_failed:'+last);
      await sleep(1000);
    }
  }
  throw Error('disposable_fixture_not_ready:'+last);
}
async function check(p,client,extraSource={}){
  const f=fixture(p);
  Object.assign(f.s,{client,...extraSource});
  const a=await collectProvider(p,f.o,f.io);
  assert.equal(a.rowsRead,4);
  assert.equal(a.comparison.countDelta,-34);
  assert.equal(a.observations.after.coverage,'complete');
  assert.deepEqual(a.gaps,[]);
}

test('PostgreSQL real pg client, selected view, scope and read-only role',{timeout:300000},async()=>{
  const root=secret(),pass=secret();
  await container('postgres:16',5432,{POSTGRES_USER:admin,POSTGRES_PASSWORD:root,POSTGRES_DB:db},async port=>{
    const connect=async(user,password)=>{
      const c=new pg.Client({host:'127.0.0.1',port,database:db,user,password,ssl:false,connectionTimeoutMillis:2000,statement_timeout:10000});
      try{await c.connect();return c;}catch(e){await c.end().catch(()=>{});throw e;}
    };
    const a=await ready(()=>connect(admin,root));let r;
    try{
      await a.query('CREATE TABLE fixture_records ('+ddl+')');
      for(const row of all)await a.query('INSERT INTO fixture_records VALUES ($1,$2,$3,$4,$5,$6)',values(row));
      await a.query('CREATE VIEW hugr_cohort_evidence AS SELECT * FROM fixture_records');
      await a.query("CREATE ROLE "+reader+" LOGIN PASSWORD '"+pass+"'");
      await a.query('GRANT SELECT ON hugr_cohort_evidence TO '+reader);
      r=await connect(reader,pass);
      await check('postgresql',r);
      await assert.rejects(()=>r.query('SELECT * FROM fixture_records'),{code:'42501'});
      await assert.rejects(()=>r.query('INSERT INTO hugr_cohort_evidence VALUES ($1,$2,$3,$4,$5,$6)',values(rows[0])),{code:'42501'});
    }finally{if(r)await r.end();await a.end();}
  });
});

test('MySQL real mysql2 execute, selected view, scope and read-only role',{timeout:300000},async()=>{
  const root=secret(),adminPass=secret(),pass=secret();
  // Use the image's database-scoped initialized admin, not a remotely accessible root.
  await container('mysql:8.4',3306,{MYSQL_ROOT_PASSWORD:root,MYSQL_DATABASE:db,MYSQL_USER:admin,MYSQL_PASSWORD:adminPass},async (port,id)=>{
    // mysql2 >=3.26 refuses unverified RSA key retrieval by default. Obtain the
    // public key through Docker's local control plane, never through the DB socket.
    // Only the freshly created fixture is read; no private key is accessed.
    const serverPublicKey=await ready(async()=>{
      const pem=await docker(['exec',id,'cat','/var/lib/mysql/public_key.pem'],5000);
      const key=createPublicKey(pem);
      assert.equal(key.asymmetricKeyType,'rsa');
      return key;
    },120);
    const connect=(user,password)=>mysql.createConnection({host:'127.0.0.1',port,database:db,user,password,connectTimeout:2000,supportBigNumbers:true,bigNumberStrings:true,serverPublicKey,allowPublicKeyRetrieval:false});
    const a=await ready(()=>connect(admin,adminPass),120);let r;
    try{
      await a.query('CREATE TABLE fixture_records ('+ddl+')');
      for(const row of all)await a.execute('INSERT INTO fixture_records VALUES (?,?,?,?,?,?)',values(row));
      await a.query('CREATE VIEW hugr_cohort_evidence AS SELECT * FROM fixture_records');
      // Root stays inside the newly created container. Fixture-only random credentials.
      const grant="CREATE USER '"+reader+"'@'%' IDENTIFIED BY '"+pass+"'; GRANT SELECT ON "+db+".hugr_cohort_evidence TO '"+reader+"'@'%';";
      try{await docker(['exec','-e','MYSQL_PWD='+root,id,'mysql','--protocol=socket','--user=root','--execute',grant],15000);}
      catch{throw Error('mysql_fixture_grant_failed');}
      r=await connect(reader,pass);
      await r.query('SET SESSION MAX_EXECUTION_TIME=10000');
      await check('mysql',r);
      await assert.rejects(()=>r.query('SELECT * FROM fixture_records'),{code:'ER_TABLEACCESS_DENIED_ERROR'});
      await assert.rejects(()=>r.execute('INSERT INTO hugr_cohort_evidence VALUES (?,?,?,?,?,?)',values(rows[0])),{code:'ER_TABLEACCESS_DENIED_ERROR'});
    }finally{if(r)await r.end();await a.end();}
  });
});

test('MongoDB real driver, scoped collection and read-only role',{timeout:300000},async()=>{
  const root=secret(),pass=secret();
  await container('mongo:7.0',27017,{MONGO_INITDB_ROOT_USERNAME:admin,MONGO_INITDB_ROOT_PASSWORD:root},async port=>{
    const connect=async(user,password,authSource)=>{
      const c=new MongoClient('mongodb://127.0.0.1:'+port,{auth:{username:user,password},authSource,
        serverSelectionTimeoutMS:2000,connectTimeoutMS:2000});
      try{await c.connect();await c.db(authSource).command({ping:1});return c;}catch(e){await c.close();throw e;}
    };
    const a=await ready(()=>connect(admin,root,'admin'));let r;
    try{
      const d=a.db(db);await d.collection('hugr_cohort_evidence').insertMany(all);
      await d.command({createUser:reader,pwd:pass,roles:[{role:'read',db}]});
      r=await connect(reader,pass,db);
      const collection=r.db(db).collection('hugr_cohort_evidence');
      await check('mongodb',r,{collection});
      await assert.rejects(()=>collection.insertOne(rows[0]),{code:13});
    }finally{if(r)await r.close();await a.close();}
  });
});

test('ClickHouse real driver, typed parameters and scoped SELECT grant',{timeout:300000},async()=>{
  const root=secret(),pass=secret();
  await container('clickhouse/clickhouse-server:24.8',8123,{CLICKHOUSE_DB:db,CLICKHOUSE_USER:admin,
    CLICKHOUSE_PASSWORD:root,CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT:'1'},async port=>{
    const connect=(username,password)=>createClient({url:'http://127.0.0.1:'+port,username,password,database:db,request_timeout:10000});
    const a=await ready(async()=>{const c=connect(admin,root);try{const p=await c.ping();if(!p.success)throw Error('not_ready');return c;}catch(e){await c.close();throw e;}});let r;
    try{
      await a.command({query:'CREATE TABLE hugr_cohort_evidence (id String, scope String, cohort String, at UInt64, numerator UInt64, denominator Nullable(UInt64)) ENGINE=MergeTree ORDER BY id'});
      await a.insert({table:'hugr_cohort_evidence',values:all,format:'JSONEachRow'});
      await a.command({query:"CREATE USER "+reader+" IDENTIFIED WITH sha256_password BY '"+pass+"'"});
      await a.command({query:'GRANT SELECT ON '+db+'.hugr_cohort_evidence TO '+reader});
      r=connect(reader,pass);
      await check('clickhouse',r);
      await assert.rejects(()=>r.insert({table:'hugr_cohort_evidence',values:[rows[0]],format:'JSONEachRow'}));
    }finally{if(r)await r.close();await a.close();}
  },['--ulimit','nofile=262144:262144']);
});

test('Parquet actual binary writer and reader, no simulated cursor',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'hugr-parquet-real-'));
  try{
    const path=join(dir,'cohorts.parquet');
    const schema=new parquet.ParquetSchema({id:{type:'UTF8'},scope:{type:'UTF8'},cohort:{type:'UTF8'},
      at:{type:'INT64'},numerator:{type:'INT64'},denominator:{type:'INT64',optional:true}});
    const writer=await parquet.ParquetWriter.openFile(schema,path);
    for(const row of rows)await writer.appendRow(row);await writer.close();
    const f=fixture('parquet');delete f.s.parquetDriver;f.s.bytes=readFileSync(path);
    const a=await collectProvider('parquet',f.o,f.io);
    assert.equal(a.comparison.countDelta,-34);assert.deepEqual(a.gaps,[]);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('S3 actual SDK GetObject over synthetic loopback HTTP, pinned object version',async()=>{
  const bytes=csvBytes(rows),calls=[];
  const server=createServer((req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1');
    calls.push({method:req.method,path:u.pathname,version:u.searchParams.get('versionId')});
    res.writeHead(200,{'content-type':'text/csv','content-length':bytes.length,'x-amz-version-id':'fixture-v1'});
    res.end(bytes);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const c=new S3Client({endpoint:'http://127.0.0.1:'+server.address().port,region:'us-east-1',
    forcePathStyle:true,maxAttempts:1,credentials:{accessKeyId:'fixture-only',secretAccessKey:'fixture-only'}});
  try{
    const f=fixture('s3');delete f.s.GetObjectCommand;f.s.client=c;
    const a=await collectProvider('s3',f.o,f.io);
    assert.equal(a.comparison.countDelta,-34);assert.deepEqual(a.gaps,[]);
    assert.deepEqual(calls,[{method:'GET',path:'/fixture-bucket/cohorts.csv',version:'fixture-v1'}]);
  }finally{c.destroy();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
