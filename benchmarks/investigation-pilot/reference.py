"""Saved raw-data baseline: Python standard library + SQLite, no network or answer key."""
import json, sys, sqlite3, math, resource

def compute(c):
    q, d = c['question'], c['data']
    status, exceptions = 'observed', None
    if 'orders' in d:
        if not all(d['scope']['complete'][k] for k in ('orders','attempts')):
            return dict(decision='withhold_total',status='partial',metrics=dict(failedOnly=None,atRiskMinor=None),exceptions=None)
        db=sqlite3.connect(':memory:')
        db.executescript('create table orders(id primary key, amount); create table attempts(ref primary key, id, state, amount, issuer); create table requests(ref primary key, id, revision);')
        s=d['scope']; db.executemany('insert into orders values(?,?)',[(o['order'],o['amountMinor']) for o in d['orders'] if s['start']<=o['at']<s['end'] and o['currency']==s['currency']]);
        db.executemany('insert into attempts values(?,?,?,?,?)',[(a['ref'],a['order'],a['state'],a['amountMinor'],a['issuer']) for a in d['attempts'] if a['at']<=s['cutoff'] and a['currency']==s['currency']]);
        db.executemany('insert into requests values(?,?,?)',[(r['ref'],r['order'],r['revision']) for r in d['requests'] if s['start']<=r['at']<s['end']]);
        rows=db.execute('''select o.id,o.amount,coalesce(sum(case when a.state='captured' then a.amount else 0 end),0),max(case when a.state='failed' then 1 else 0 end),max(case when a.state='pending' then 1 else 0 end) from orders o left join attempts a on o.id=a.id group by o.id,o.amount order by o.id''').fetchall()
        failed=[r for r in rows if r[3] and not r[2] and not r[4]]; exceptions=[r[0] for r in failed]; failed_ids=set(exceptions); recovered=sum(bool(r[3]) and r[2]>=r[1] for r in rows)
        m=dict(failedOnly=len(failed),recovered=recovered,unresolved=sum(r[2]<r[1] and r[0] not in failed_ids for r in rows),atRiskMinor=sum(r[1] for r in failed))
        decision='follow_up_orders'
        if q=='investigate_deployment_regression':
            revs={}; failed_ids=set(exceptions)
            for oid, rev in db.execute('select id,case when count(distinct revision)=1 and count(revision)=count(*) then min(revision) else null end from requests group by id'):
                if rev is not None: revs[oid]=rev
            counts={v:sum(x==v for x in revs.values()) for v in (s['baseline'],s['candidate'])}; hits={v:sum(revs.get(x)==v for x in failed_ids) for v in counts}
            a,b=s['candidate'],s['baseline']; m.update(candidateFailed=hits[a] if len(revs)==len(rows) else None,baselineFailed=hits[b] if len(revs)==len(rows) else None,excessOrders=None)
            if not s['complete']['requests'] or len(revs)!=len(rows) or not all(counts.values()): decision,status='withhold_revision','partial'
            else:
                m['excessOrders']=max(0,hits[a]-hits[b]*counts[a]/counts[b]); decision='review_candidate' if m['excessOrders']>0 else 'review_issuer'
                # The latter is only warranted in these fixtures by the failed/eligible issuer ratio.
                if decision=='review_issuer':
                    groups=db.execute('select issuer,count(distinct id) from attempts group by issuer').fetchall()
                    rates=[sum(1 for (oid,) in db.execute('select distinct id from attempts where issuer=?',(issuer,)) if oid in failed_ids)/n for issuer,n in groups if n]
                    if len(rates)<2 or max(rates)<=min(rates): decision='withhold_revision'
        db.close()
    elif q=='investigate_revenue_drop':
        a,b=([r for r in d['rows'] if r['period']==p] for p in (0,1)); ca,cb=(sum(r['capturedMinor']>0 for r in v) for v in (a,b));
        m=dict(beforeMinor=sum(r['capturedMinor'] for r in a),afterMinor=sum(r['capturedMinor'] for r in b),beforeStarts=len(a),afterStarts=len(b),beforeCaptured=ca,afterCaptured=cb); decision='review_demand' if ca*len(b)==cb*len(a) else 'review_conversion'
    elif q=='investigate_latency_spike':
        a,b=([r for r in d['rows'] if r['period']==p] for p in (0,1)); p95=lambda vals: sorted(vals)[math.ceil(.95*len(vals))-1]; weighted=[]
        for route in set(r['route'] for r in a):
            old=[r for r in a if r['route']==route]; new=[r['ms'] for r in b if r['route']==route]; weighted.extend((v,len(old)/len(new)) for v in new)
        target=.95*len(a); cum=0
        for v,w in sorted(weighted):
            cum+=w
            if cum+1e-9>=target: adjusted=v; break
        m=dict(beforeP95=p95([r['ms'] for r in a]),afterP95=p95([r['ms'] for r in b]),adjustedP95=adjusted); decision='review_slowdown' if adjusted>m['beforeP95'] else 'mix_shift'
    elif q=='investigate_incident_blast_radius':
        if not d['complete']: m=dict(customers=None,services=None,durationSeconds=None); decision,status='withhold_recovery','partial'
        else:
            active=[r for r in d['rows'] if r['start']<=d['cutoff']<r['end']]; covered={t for r in d['rows'] for t in range(r['start'],min(r['end'],d['cutoff']))}; m=dict(customers=len({r['customer'] for r in active}),services=len({r['service'] for r in active}),durationSeconds=len(covered)); decision='review_current_impact'
    else:
        a,b=(sum(r['minor'] for r in d['rows'] if r['period']==p and r['kind']=='bill') for p in (0,1)); m=dict(beforeMinor=a,afterMinor=b,beforePerOrder=a/d['completed'][0],afterPerOrder=b/d['completed'][1]); decision='growth_explains' if m['beforePerOrder']==m['afterPerOrder'] else 'review_unit_cost'
    return dict(decision=decision,status=status,metrics=m,exceptions=exceptions)

def solve(c):
    r=compute(c); d=c['data']; groups=[d[k] for k in ('orders','attempts','requests')] if 'orders' in d else [d['rows']]
    refs=[]
    for group in groups:
        # Retain witnesses for each observable side; never send the raw population.
        if group: refs.extend([group[0]['ref'],group[-1]['ref']])
    r['refs']=list(dict.fromkeys(refs)); r['gaps']=[]
    if r['decision']=='withhold_revision': r['gaps'].append('missing_revision' if any(x['revision'] is None for x in d['requests']) else 'no_candidate_traffic')
    if r['decision']=='withhold_total': r['gaps'].append('incomplete_attempts')
    if r['decision']=='withhold_recovery': r['gaps'].append('incomplete_history')
    return r

if __name__=='__main__':
    result=solve(json.load(sys.stdin)); result['peakRssKiB']=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss; print(json.dumps(result,separators=(',',':')))
