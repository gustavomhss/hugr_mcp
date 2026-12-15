import {z} from 'zod'
import {client} from '@hugr/http'
import {index,mapLimit,sumInt} from '@hugr/data'
import {evidence} from '@hugr/evidence'
import {capability} from '@hugr/contracts'
import {create} from '@hugr/mcp'
const shape=z.strictObject({n:z.int()})
const op=capability({name:'x',description:'test',input:shape,output:shape,
  async run({n},{signal}) {
    const rows=await client({origin:'https://offline.invalid',signal}).pages('/x',{
      parse:x=>({items:[shape.parse(x)],next:null})})
    const values=index(rows,x=>x.n)
    const data=await mapLimit([...values.keys()],2,x=>x+n)
    evidence().add('src','test',data)
    return {n:sumInt(data)}
  }})
create({name:'test',tools:[op]})
// @ts-expect-error wrong input type must fail at compile time
await op.invoke({n:'text'})
