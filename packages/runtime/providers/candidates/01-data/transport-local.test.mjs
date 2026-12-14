// Native Node HTTPS/fetch qualification, entirely on loopback with synthetic records.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:https';
import {execFile,execFileSync} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {rows} from './fixtures.mjs';

const exec=promisify(execFile);
const child=`import {fixture} from ${JSON.stringify(new URL('./fixtures.mjs',import.meta.url).href)};
import {collectProvider} from ${JSON.stringify(new URL('./adapters.mjs',import.meta.url).href)};
const [provider,endpoint]=process.argv.slice(1);
const f=fixture(provider);f.s.endpoint=endpoint;delete f.s.fetchImpl;
try{const a=await collectProvider(provider,f.o,f.io);console.log(JSON.stringify({delta:a.comparison.countDelta,coverage:a.observations.after.coverage}));}
catch(e){console.log(JSON.stringify({code:e.code}));}`;

test('native HTTPS REST/GraphQL pagination, TLS, redirect refusal and HTTP failures',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'hugr-data-https-'));
  let server;
  try{
    const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore',timeout:15000});
    const calls=[];
    server=createServer({key:readFileSync(key),cert:readFileSync(cert)},async(req,res)=>{
      const url=new URL(req.url,'https://127.0.0.1');
      const path=url.pathname;calls.push({path,method:req.method});
      const send=(status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value));};
      if(path==='/redirect'){res.writeHead(302,{location:'/forbidden'});res.end();return;}
      if(path==='/forbidden'){send(500,{error:'redirect followed'});return;}
      if(path==='/rate'){send(429,{error:'fixture upstream details'});return;}
      if(path==='/denied'){send(403,{error:'fixture upstream details'});return;}
      if(path==='/rest'){
        assert.equal(req.method,'GET');assert.equal(url.searchParams.get('scope'),'shop');
        assert.deepEqual(url.searchParams.getAll('cohorts'),['fast','slow']);
        assert.equal(url.searchParams.get('start'),'0');assert.equal(url.searchParams.get('end'),'120');
        const cursor=url.searchParams.get('cursor');assert.ok(cursor===null||cursor==='page2');
        send(200,cursor?{rows:rows.slice(2),nextCursor:null}:{rows:rows.slice(0,2),nextCursor:'page2'});return;
      }
      if(path==='/graphql'){
        assert.equal(req.method,'POST');const chunks=[];let bytes=0;
        for await(const chunk of req){bytes+=chunk.length;assert.ok(bytes<8192);chunks.push(chunk);}
        const body=JSON.parse(Buffer.concat(chunks));assert.match(body.query,/^query CohortEvidence\(/);
        const {after,...variables}=body.variables;
        assert.deepEqual(variables,{scope:'shop',start:0,end:120,cohorts:['fast','slow'],first:64});
        assert.ok(after===null||after==='page2');
        send(200,{data:{cohortEvidence:after?{rows:rows.slice(2),nextCursor:null}:{rows:rows.slice(0,2),nextCursor:'page2'}}});return;
      }
      send(404,{});
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const origin='https://127.0.0.1:'+server.address().port;
    async function invoke(provider,path,trust=true){
      const env={PATH:process.env.PATH??'',LANG:'C.UTF-8',...(trust?{NODE_EXTRA_CA_CERTS:cert}:{})};
      const {stdout}=await exec(process.execPath,['--input-type=module','-e',child,provider,origin+path],{env,timeout:15000,maxBuffer:65536});
      return JSON.parse(stdout);
    }
    await t.test('REST actual fetch through TLS and two pages',async()=>{
      assert.deepEqual(await invoke('rest','/rest'),{delta:-34,coverage:'complete'});
      assert.equal(calls.filter(x=>x.path==='/rest').length,2);
    });
    await t.test('GraphQL actual fetch through TLS and two pages',async()=>{
      assert.deepEqual(await invoke('graphql','/graphql'),{delta:-34,coverage:'complete'});
      assert.equal(calls.filter(x=>x.path==='/graphql').length,2);
    });
    await t.test('redirect never followed',async()=>{
      assert.deepEqual(await invoke('rest','/redirect'),{code:'upstream_failed'});
      assert.equal(calls.filter(x=>x.path==='/forbidden').length,0);
    });
    await t.test('untrusted certificate refused',async()=>{
      const count=calls.length;assert.deepEqual(await invoke('rest','/rest',false),{code:'upstream_failed'});
      assert.equal(calls.length,count);
    });
    await t.test('403 and 429 are classified without upstream bodies',async()=>{
      assert.deepEqual(await invoke('rest','/denied'),{code:'access_denied'});
      assert.deepEqual(await invoke('graphql','/rate'),{code:'rate_limited'});
    });
  }finally{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}rmSync(dir,{recursive:true,force:true});}
});
