// Synthetic projections of the requested fields, using documented Link cursors.
export function page(body,path,next) {
  const target="https://sentry.io"+path+"?cursor=";
  const cursor=next ?? "0:100:0";
  return {body,headers:new Headers({link:
    '<'+target+'0:0:1>; rel="previous"; results="false"; cursor="0:0:1", '+
    '<'+target+cursor+'>; rel="next"; results="'+Boolean(next)+'"; cursor="'+cursor+'"'})};
}

export function table(data) {
  const spans=Object.hasOwn(data[0],"span.duration");
  const fields=Object.fromEntries(Object.keys(data[0]).map(k=>[k,k==="span.duration" ? "duration" :
    k==="timestamp" ? "date" : "string"]));
  const meta={fields,dataScanned:"full",...(spans ? {units:{"span.duration":"millisecond"}} : {})};
  return page({data,meta},"/api/0/organizations/acme/events/");
}
