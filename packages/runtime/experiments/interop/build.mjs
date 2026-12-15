import {build} from 'esbuild'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const dest=resolve(process.argv[2])
await build({absWorkingDir:fileURLToPath(new URL('.',import.meta.url)),
  entryPoints:['cli.mjs','bridge.mjs'],bundle:true,platform:'node',format:'esm',target:'node22',
  outdir:dest,outExtension:{'.js':'.mjs'},banner:{js:'import {createRequire as __requireFactory} from "node:module";const require=__requireFactory(import.meta.url);'}})
