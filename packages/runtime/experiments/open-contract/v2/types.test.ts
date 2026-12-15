import {source,z} from './sdk.js'
const row=z.strictObject({id:z.string(),rev:z.int(),maybe:z.string().optional(),active:z.boolean()})
const claims={coverage:'all'}
source(claims,row,{id:['id'],version:['id','rev']})
// @ts-expect-error no callback-based identities
source(claims,row,r=>[r.id])
// @ts-expect-error not a canonical field
source(claims,row,{id:['typo']})
// @ts-expect-error optional
source(claims,row,{id:['maybe']})
// @ts-expect-error not a string or number
source(claims,row,{id:['active']})
// @ts-expect-error empty tuple
source(claims,row,{id:[]})
