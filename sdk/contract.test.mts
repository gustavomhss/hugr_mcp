import {from,query,type RowOf} from './index.mjs'
const cache=from('vercel/build_cache_health').on('project')
const assets=from('vercel/artifact_storage_audit').on('project')
const plan=query({cache,assets},{duration:'cache.rows[].deltaSeconds',stage:'cache.rows[].stage',
  state:'assets.rows[].state',size:'assets.netBytes'},{pageSize:2})
type Row=RowOf<typeof plan>
const sample:Row={duration:17,stage:'build',state:'changed',size:null}
cache.metric('stageChange','lt',-8)
assets.require('complete','eq',true)
// @ts-expect-error unknown source
from('unqualified')
// @ts-expect-error metric belongs to another source
assets.metric('stageChange','lt',-8)
// @ts-expect-error key belongs to another source
assets.on('rows[].stage')
// @ts-expect-error boolean cannot be a key
assets.on('complete')
// @ts-expect-error row filters cannot serve as scalar prerequisites
assets.require('rows[].state','eq','changed')
// @ts-expect-error literal outside the published enum
assets.where('rows[].state','eq','renamed')
// @ts-expect-error ordering is numeric
assets.where('project','gt','something')
// @ts-expect-error mismatched literal type
assets.where('netBytes','eq','7')
// @ts-expect-error unknown alias
query({cache,assets},{stage:'build.rows[].stage'},{pageSize:4})
// @ts-expect-error wrong source for projected path
query({cache,assets},{stage:'assets.rows[].stage'},{pageSize:4})
// @ts-expect-error preserve numeric outputs
sample.duration='17'
// @ts-expect-error retain nullability
const size:number=sample.size
// @ts-expect-error enum survives projection
sample.state='changedAgain'
// @ts-expect-error no additional fields
sample.extra=true
// @ts-expect-error nullable strings still have finite domains
from('pagerduty/workflow_finder').where('comparison[].before','eq','success')
