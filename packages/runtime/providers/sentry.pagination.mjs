// Sentry documents the cursor both in the Link target and as a link parameter.
// Rebuild requests locally. The provider URL never selects a host, path or filters.
export function nextCursor(headers,check) {
  const next=(headers.get("link") ?? "").split(/,\s*(?=<)/).filter(l=>/;\s*rel="next"/.test(l));
  check(next.length===1);
  const match=next[0].match(/^<([^<>]+)>;\s*rel="next";\s*results="(true|false)"(?:;\s*cursor="([A-Za-z0-9:._=-]{1,256})")?$/);
  check(match);
  if (match[2]==="false") return null;
  const cursors=new URL(match[1],"https://sentry.io").searchParams.getAll("cursor");
  check(cursors.length<=1 && (!cursors.length || !match[3] || match[3]===cursors[0]));
  const cursor=match[3] ?? cursors[0];
  check(cursor && /^[A-Za-z0-9:._=-]{1,256}$/.test(cursor));
  return cursor;
}
