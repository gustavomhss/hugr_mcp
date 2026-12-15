query({
  cache: from('vercel/build_cache_health').on('project').where('rows[].deltaSeconds','gt',0),
  assets: from('vercel/artifact_storage_audit').on('project')
    .require('complete','eq',true).where('knownGrowth','gt',0).where('netBytes','eq',0)
}, {
  project:'cache.project', stage:'cache.rows[].stage',
  slowerBySeconds:'cache.rows[].deltaSeconds', growthBytes:'assets.knownGrowth'
}, {pageSize:25})
