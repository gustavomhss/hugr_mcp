// Post hoc control. Keep the direct author's MCP implementation, schemas,
// deduplication and business logic. Swap just the HTTP paging loop for
// the preview's identical reader, without loading the rest of HuGR.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'

const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
export function control(dir) {
  mkdirSync(dir)
  const src = read('submissions/direct/fleet.mjs')
  const sdk = read('sdk/index.mjs')
  const reader = sdk.slice(sdk.indexOf('function reader('),sdk.indexOf('export async function serve'))
  writeFileSync(join(dir,'pages.mjs'),'export '+reader.trimEnd()+'\n')
  const replacement = `async function readStream({ base, token }, stream, itemSchema, signal) {
  const page = z.strictObject({
    items: z.array(itemSchema),
    next: z.string().min(1).nullable(),
  })
  const rows = await reader(AbortSignal.any([signal, AbortSignal.timeout(2500)]))({
    origin: base, path: stream, headers: { Authorization: \`Bearer \${token}\` },
    page, maxPages: 3, retry: [429, 503],
  })
  const records = new Map()
  for (const item of rows) {
    const previous = records.get(item.id)
    if (previous && Object.keys(item).some(key => item[key] !== previous[key])) {
      throw new Error('Conflicting records')
    }
    records.set(item.id, item)
  }
  return records
}

`
  const text = "import { reader } from './pages.mjs'\n"+src.slice(0,src.indexOf('async function getPage'))+
    replacement+src.slice(src.indexOf('function backlog('))
  writeFileSync(join(dir,'fleet.mjs'),text)
  writeFileSync(join(dir,'small.mjs'),read('submissions/direct/small.mjs'))
}
