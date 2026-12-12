// Verify the generated archive, then reuse the checkout's complete MCP matrix.
// All provider observations are the existing local fixtures; no provider or model
// API is contacted. This establishes packaging, not operational model utility.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { builtinModules } from "node:module";
import { lstat, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runInstallSmoke } from "../packages/runtime/test/install-smoke.mjs";

const root=fileURLToPath(new URL("..",import.meta.url));
const exec=promisify(execFile);
const args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===2&&args[0]==="--out-dir"&&isAbsolute(args[1])),
  "Usage: node scripts/check-distribution.mjs [--out-dir ABSOLUTE_DIRECTORY]");
const outDir=args.length?resolve(args[1]):join(root,"dist/standalone");
const archiveName="hugr-mcp-0.1.0.tgz";
const expectedFiles=[
  "LICENSE","README.md","THIRD_PARTY_LICENSES.md","bin/hugr-mcp.mjs",
  "catalog/inventory.json","package.json","packages/runtime/src/cli.mjs",
].sort();
const bundlePath="packages/runtime/src/cli.mjs";
const builtinSpecifiers=new Set(builtinModules.flatMap(name=>[name,name.startsWith("node:")?name:"node:"+name]));
const env={...process.env,HUGR_MCP_TEXT_MODE:"json",npm_config_update_notifier:"false"};
delete env.NODE_OPTIONS;
delete env.NODE_PATH;
const sha256=value=>createHash("sha256").update(value).digest("hex");

function containedPath(base,path){
  assert.equal(typeof path,"string","File paths must be strings");
  assert.ok(path.length>0&&!path.includes("\\")&&!isAbsolute(path),"Expected a relative POSIX path: "+path);
  assert.ok(!path.split("/").some(part=>part===""||part==="."||part===".."),"Unsafe path: "+path);
  const full=resolve(base,path);
  assert.ok(full.startsWith(resolve(base)+sep),"Path escapes its root: "+path);
  return full;
}

async function regularBytes(base,path){
  const full=containedPath(base,path);
  const info=await lstat(full);
  assert.ok(info.isFile()&&!info.isSymbolicLink(),"Expected regular file: "+path);
  assert.equal(await realpath(full),full,"Symlinked ancestor: "+path);
  return readFile(full);
}

async function listFiles(base,at=""){
  const files=[];
  for(const entry of await readdir(join(base,at),{withFileTypes:true})){
    const path=at?at+"/"+entry.name:entry.name;
    assert.ok(!entry.isSymbolicLink(),"Archive must not contain symlinks: "+path);
    if(entry.isDirectory())files.push(...await listFiles(base,path));
    else{assert.ok(entry.isFile(),"Archive must contain only regular files: "+path);files.push(path);}
  }
  return files.sort();
}

function npmPackageRoot(input){
  const parts=input.split("/");
  const index=parts.lastIndexOf("node_modules");
  if(index<0)return null;
  const length=parts[index+1]?.startsWith("@")?2:1;
  assert.ok(parts.length>index+length+1,"Invalid bundled dependency path: "+input);
  return parts.slice(0,index+length+1).join("/");
}

async function checkProvenance(receipt,packageRoot){
  assert.equal(receipt.schemaVersion,1);
  assert.equal(receipt.packageName,"hugr-mcp");
  assert.equal(receipt.version,"0.1.0");
  assert.ok(receipt.toolchain&&typeof receipt.toolchain.node==="string"&&typeof receipt.toolchain.npm==="string"&&typeof receipt.toolchain.esbuild==="string","Recorded build toolchain required");
  assert.equal(receipt.toolchain.node.replace(/^v/,""),process.versions.node,"Verify with the same Node toolchain as the build");
  assert.ok(Array.isArray(receipt.sourceInputs)&&receipt.sourceInputs.length>0,"Source provenance required");
  const sourcePaths=new Set();
  for(const input of receipt.sourceInputs){
    assert.ok(!sourcePaths.has(input.path),"Duplicate source input: "+input.path);
    sourcePaths.add(input.path);
    const bytes=await readFile(containedPath(root,input.path));
    assert.equal(bytes.length,input.bytes,input.path+" source bytes");
    assert.equal(sha256(bytes),input.sha256,input.path+" source digest");
  }
  for(const required of ["catalog/inventory.json","LICENSE","pnpm-lock.yaml","scripts/build-standalone.mjs","docs/distribution-package-readme.md"]){
    assert.ok(sourcePaths.has(required),"Missing required provenance: "+required);
  }
  const meta=receipt.metafile;
  assert.ok(meta&&Object.keys(meta.inputs??{}).length>0,"Bundle metafile inputs required");
  assert.deepEqual(Object.keys(meta.outputs??{}),[bundlePath],"Exactly one portable bundle output");
  const output=meta.outputs[bundlePath];
  const bundle=await regularBytes(packageRoot,bundlePath);
  assert.equal(output.bytes,bundle.length,"Metafile must describe the shipped bundle");
  const externals=[];
  for(const item of output.imports??[]){
    assert.equal(item.external,true,"No unresolved local chunks in the standalone bundle");
    assert.ok(builtinSpecifiers.has(item.path),"Only Node builtins may remain external: "+item.path);
    externals.push(item.path);
  }
  assert.deepEqual(receipt.externalImports,[...new Set(externals)].sort(),"External-import receipt parity");
  const packageRoots=new Set();
  for(const input of Object.keys(meta.inputs)){
    containedPath(root,input);
    assert.ok(sourcePaths.has(input),"Bundle input missing provenance: "+input);
    assert.ok(!/(?:^|\/)(?:tests?|__tests__|fixtures|benchmarks)(?:\/|$)/i.test(input),"Test-only input in shipped bundle: "+input);
    assert.ok(!/(?:^|\/)node_modules\/(?:\.pnpm\/)?(?:@aws-sdk(?:[\/+])|tsx(?:@|\/)|typescript(?:@|\/)|vitest(?:@|\/))/.test(input),"Live SDK or development runtime in shipped bundle: "+input);
    const dependencyRoot=npmPackageRoot(input);
    if(dependencyRoot)packageRoots.add(dependencyRoot);
  }
  for(const input of Object.keys(output.inputs??{}))assert.ok(Object.hasOwn(meta.inputs,input),"Unknown output provenance input: "+input);
  const actualPackages=new Map();
  for(const dependencyRoot of packageRoots){
    const manifest=JSON.parse(await readFile(containedPath(root,dependencyRoot+"/package.json"),"utf8"));
    assert.ok(!actualPackages.has(manifest.name),"More than one bundled dependency version: "+manifest.name);
    actualPackages.set(manifest.name,{root:dependencyRoot,manifest});
  }
  assert.ok(Array.isArray(receipt.bundledPackages),"Bundled package license inventory required");
  assert.deepEqual(receipt.bundledPackages.map(p=>p.name).sort(),[...actualPackages.keys()].sort());
  const notices=(await regularBytes(packageRoot,"THIRD_PARTY_LICENSES.md")).toString("utf8");
  for(const pkg of receipt.bundledPackages){
    const actual=actualPackages.get(pkg.name);
    assert.equal(pkg.version,actual.manifest.version,pkg.name+" version");
    assert.equal(pkg.license,actual.manifest.license,pkg.name+" license");
    assert.ok(Array.isArray(pkg.licenseFiles)&&pkg.licenseFiles.length>0,pkg.name+" license text required");
    for(const license of pkg.licenseFiles){
      const bytes=await readFile(containedPath(containedPath(root,actual.root),license.path));
      assert.equal(sha256(bytes),license.sha256,pkg.name+" license digest");
      assert.ok(notices.includes(bytes.toString("utf8").trim()),pkg.name+" complete license text must be shipped");
    }
  }
  return {bundleInputs:Object.keys(meta.inputs).length,bundledPackages:actualPackages.size,externalImports:receipt.externalImports,liveSdkInputs:0,developmentRuntimeInputs:0};
}

const temp=await mkdtemp(join(tmpdir(),"hugr distribution check "));
let stage="archive";
let archiveSha;
try{
  const outInfo=await lstat(outDir);
  assert.ok(outInfo.isDirectory()&&!outInfo.isSymbolicLink(),"Build output must be a real directory");
  await rm(join(outDir,"distribution-receipt.json"),{force:true});
  const archive=await regularBytes(outDir,archiveName);
  archiveSha=sha256(archive);
  const receiptBytes=await regularBytes(outDir,"build-receipt.json");
  const receipt=JSON.parse(receiptBytes);
  assert.deepEqual(receipt.archive,{file:archiveName,sha256:archiveSha,bytes:archive.length});
  const checksumLines=(await regularBytes(outDir,"SHA256SUMS")).toString("utf8").trim().split("\n");
  const checksums=new Map();
  for(const line of checksumLines){
    const match=/^([a-f0-9]{64})  ([A-Za-z0-9._-]+)$/.exec(line);
    assert.ok(match,"Invalid SHA256SUMS entry");
    assert.ok(!checksums.has(match[2]),"Duplicate checksum entry");
    checksums.set(match[2],match[1]);
  }
  assert.deepEqual([...checksums.keys()].sort(),["build-receipt.json",archiveName].sort());
  assert.equal(checksums.get(archiveName),archiveSha);
  assert.equal(checksums.get("build-receipt.json"),sha256(receiptBytes));

  stage="safe-extraction";
  const archiveFile=join(outDir,archiveName);
  const listed=await exec("tar",["-tzf",archiveFile],{env,maxBuffer:4_000_000});
  const verbose=await exec("tar",["-tvzf",archiveFile],{env,maxBuffer:4_000_000});
  assert.equal(listed.stderr,"");assert.equal(verbose.stderr,"");
  const entries=listed.stdout.trim().split("\n");
  assert.equal(new Set(entries).size,entries.length,"Duplicate archive entry");
  const allowedDirectories=new Set(["package"]);
  for(const file of expectedFiles){
    let directory=dirname("package/"+file);
    while(directory!=="."){allowedDirectories.add(directory);directory=dirname(directory);}
  }
  const archiveFiles=[];
  for(const entry of entries){
    assert.match(entry,/^[A-Za-z0-9._/-]+$/,"Portable archive entry names only");
    const directory=entry.endsWith("/");
    const path=directory?entry.slice(0,-1):entry;
    containedPath(temp,path);
    if(directory)assert.ok(allowedDirectories.has(path),"Unexpected archive directory: "+path);
    else{assert.ok(path.startsWith("package/"),"Archive root must be package/");archiveFiles.push(path.slice(8));}
  }
  assert.deepEqual(archiveFiles.sort(),expectedFiles,"Archive file allowlist");
  const metadataLines=verbose.stdout.trim().split("\n");
  assert.equal(metadataLines.length,entries.length,"One metadata record per archive entry");
  for(const line of metadataLines){
    const name=line.trim().split(/\s+/).at(-1);
    assert.ok(entries.includes(name),"Unexpected verbose archive entry");
    const mode=name.endsWith("/")?"drwxr-xr-x":name==="package/bin/hugr-mcp.mjs"?"-rwxr-xr-x":"-rw-r--r--";
    assert.equal(line.slice(0,10),mode,"Only declared regular files/directories and safe archive modes: "+name);
  }
  const extracted=await exec("tar",["-xzf",archiveFile,"--no-same-owner","--same-permissions","-C",temp],{env,maxBuffer:4_000_000});
  assert.equal(extracted.stderr,"");
  const packageRoot=join(temp,"package");
  assert.deepEqual(await listFiles(packageRoot),expectedFiles);
  assert.ok(!packageRoot.startsWith(resolve(root)+sep),"Package must be outside checkout");
  assert.deepEqual(receipt.files.map(item=>item.path).sort(),expectedFiles);
  for(const item of receipt.files){
    const bytes=await regularBytes(packageRoot,item.path);
    assert.equal(item.bytes,bytes.length,item.path+" bytes");
    assert.equal(item.sha256,sha256(bytes),item.path+" digest");
    const expectedMode=item.path==="bin/hugr-mcp.mjs"?0o755:0o644;
    assert.equal(item.mode,expectedMode,item.path+" declared mode");
    assert.equal((await stat(containedPath(packageRoot,item.path))).mode&0o777,expectedMode,item.path+" extracted mode");
  }
  for(const [artifact,source] of [["catalog/inventory.json","catalog/inventory.json"],["LICENSE","LICENSE"],["README.md","docs/distribution-package-readme.md"]]){
    assert.deepEqual(await regularBytes(packageRoot,artifact),await readFile(containedPath(root,source)),artifact+" source parity");
  }
  const manifest=JSON.parse(await regularBytes(packageRoot,"package.json"));
  assert.equal(manifest.name,"hugr-mcp");assert.equal(manifest.version,"0.1.0");
  assert.equal(manifest.private,true);assert.equal(manifest.license,"MIT");assert.equal(manifest.type,"module");
  assert.deepEqual(manifest.engines,{node:">=22.12.0"});
  assert.deepEqual(manifest.bin,{"hugr-mcp":"bin/hugr-mcp.mjs"});
  for(const key of ["dependencies","devDependencies","peerDependencies","optionalDependencies","bundledDependencies","bundleDependencies","scripts"]){
    assert.ok(!Object.hasOwn(manifest,key),"Standalone manifest must omit "+key);
  }
  stage="provenance";
  const provenance=await checkProvenance(receipt,packageRoot);

  stage="reproducible-build";
  const secondDir=join(temp,"second-build");
  await exec(process.execPath,[join(root,"scripts/build-standalone.mjs"),"--out-dir",secondDir],{cwd:root,env,timeout:120_000,maxBuffer:4_000_000});
  const reproduced=await regularBytes(secondDir,archiveName);
  assert.deepEqual(reproduced,archive,"Two independent build directories must produce identical archives");

  stage="mcp-matrix";
  const matrix=await runInstallSmoke({launcher:join(packageRoot,"bin/hugr-mcp.mjs"),distribution:true});
  assert.equal(matrix.qualified,108);assert.equal(matrix.invoked,108);assert.equal(matrix.unscoredInvoked,108);
  assert.equal(matrix.unscoredDistinctionCases,3);assert.equal(matrix.textModes,2);

  stage="offline-npm-install";
  const prefix=join(temp,"npm-install");
  const npmConfig=join(temp,"empty-npmrc");
  await writeFile(npmConfig,"");
  await exec("npm",["install","--ignore-scripts","--no-audit","--no-fund","--offline","--userconfig",npmConfig,"--prefix",prefix,archiveFile],
    {cwd:temp,env:{...env,npm_config_cache:join(temp,"npm-cache")},timeout:120_000,maxBuffer:4_000_000});
  const installed=join(prefix,"node_modules/hugr-mcp");
  assert.deepEqual(await listFiles(installed),expectedFiles,"npm installs the same dependency-free package");
  assert.deepEqual((await readdir(join(prefix,"node_modules"))).filter(name=>!name.startsWith(".")).sort(),["hugr-mcp"]);
  assert.deepEqual(await regularBytes(installed,bundlePath),await regularBytes(packageRoot,bundlePath),"npm preserves the tested bundle");
  const installedBin=join(prefix,"node_modules/.bin/hugr-mcp");
  assert.equal(await realpath(installedBin),join(installed,"bin/hugr-mcp.mjs"),"npm bin wiring");
  const installedCatalog=await exec(process.execPath,[installedBin,"--catalog"],{cwd:temp,env,timeout:15_000,maxBuffer:4_000_000});
  assert.equal(installedCatalog.stderr,"");
  const inventory=JSON.parse(await readFile(join(root,"catalog/inventory.json"),"utf8"));
  const expectedNames=inventory.tools.filter(t=>t.status==="qualified").map(t=>t.mcpName).sort();
  const catalog=JSON.parse(installedCatalog.stdout);
  assert.deepEqual(catalog.qualified.map(t=>t.name).sort(),expectedNames);
  assert.equal(catalog.importedCandidates,0);
  const result={schemaVersion:1,distribution:"PASS",buildReceiptSha256:sha256(receiptBytes),archive:{file:archiveName,sha256:archiveSha,bytes:archive.length},reproducibleArchive:true,archiveFiles:expectedFiles.length,sourceCatalogExact:true,licensesVerified:true,provenance,matrix,offlineNpmInstall:true,npmBinWiring:true,loaderEnvironmentCleared:true};
  await writeFile(join(outDir,"distribution-receipt.json"),JSON.stringify(result,null,2)+"\n");
  console.log("HUGR_DISTRIBUTION "+JSON.stringify(result));
}catch(error){
  console.error("HUGR_DISTRIBUTION_FAIL "+JSON.stringify({stage,archiveSha256:archiveSha??null,message:error instanceof Error?error.message:String(error)}));
  throw error;
}finally{
  await rm(temp,{recursive:true,force:true});
}
