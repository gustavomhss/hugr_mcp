import {z} from 'zod'
import {createHash} from 'node:crypto'

function shape(schema,io) {
  const {$schema,...json}=z.toJSONSchema(schema,{target:'draft-7',io})
  if (json.type!=='object' || json.additionalProperties!==false) throw new Error('strict_object_required')
  return json
}

export function capability({name,version=1,description,input,output,run}) {
  if (!/^[\w.-]{1,128}$/.test(name) || typeof name!=='string' || !Number.isSafeInteger(version) ||
      version<1 || typeof description!=='string' || !description.trim() || typeof run!=='function')
    throw new Error('invalid_capability')
  const descriptor={name,description,inputSchema:shape(input,'input'),outputSchema:shape(output,'output'),
    annotations:{readOnlyHint:true}}
  const fingerprint=createHash('sha256').update(JSON.stringify({version,descriptor})).digest('hex')
  return Object.freeze({
    version, fingerprint, get descriptor(){return structuredClone(descriptor)},
    async invoke(args,{signal}={}) {
      signal?.throwIfAborted()
      const data=await run(input.parse(args),{signal})
      signal?.throwIfAborted()
      return output.parse(data)
    }
  })
}
