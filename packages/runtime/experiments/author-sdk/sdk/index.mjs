import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {createLocalServer} from '../../../src/server.ts'

const jsonSchema = schema => {
  const {$schema, ...shape} = z.toJSONSchema(schema, {target: 'draft-7'})
  if (shape.type !== 'object') throw Error('Expected object schema')
  return shape
}

function reader(signal) {
  return async function pages({origin, path, headers, query = {}, cursor = 'cursor',
                               page, maxPages, retry = []}) {
    if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 100)
      throw Error('Invalid page limit')
    const base = new URL(origin)
    const url = new URL(path, base)
    if (base.origin !== url.origin || !['https:', 'http:'].includes(base.protocol))
      throw Error('Invalid destination')
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    const seen = new Set()
    const rows = []
    const get = () => fetch(url, {headers, signal, redirect: 'error'})
    for (let n = 0; n < maxPages; n++) {
      let response = await get()
      if (retry.includes(response.status) && !response.ok) {
        await response.body?.cancel()
        response = await get()
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw Error('Read failed')
      }
      const {items, next} = page.parse(await response.json())
      if (!Array.isArray(items)) throw Error('Invalid page')
      for (const row of items) rows.push(row)
      if (next === null) return rows
      if (typeof next !== 'string' || !next || seen.has(next)) throw Error('Invalid cursor')
      seen.add(next)
      url.searchParams.set(cursor, next)
    }
    throw Error('Incomplete')
  }
}

export async function serve({name, version = '1.0.0', tools, timeoutMs = 10000}) {
  const registry = new Map()
  for (const tool of tools) {
    if (!/^[\w.-]{1,128}$/.test(tool.name) || registry.has(tool.name)) throw Error('Invalid tool name')
    const {input, output, run} = tool
    registry.set(tool.name, {
      descriptor: {
        name: tool.name, description: tool.description, annotations: {readOnlyHint: true},
        inputSchema: jsonSchema(input), outputSchema: jsonSchema(output)
      },
      async invoke(args, signal) {
        const data = await run(input.parse(args), {signal, pages: reader(signal)})
        const structuredContent = output.parse(data)
        const text = JSON.stringify(structuredContent)
        if (Buffer.byteLength(text) > 20000) throw Error('Result too large')
        return {structuredContent, content: [{type: 'text', text}]}
      }
    })
  }
  const server = createLocalServer(registry, {timeoutMs, serverInfo: {name, version}})
  await server.connect(new StdioServerTransport())
}
