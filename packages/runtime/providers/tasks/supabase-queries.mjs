// Reviewed, parameterized Management API reads. Each returns a single bounded
// JSON value, including an overflow sentinel. Reject filtered inventories
// rather than treating hidden objects or identities as absent.
export const supabaseQueries = Object.freeze({
  storage: `SELECT pg_catalog.jsonb_build_object(
    'at', pg_catalog.floor(extract(epoch FROM pg_catalog.statement_timestamp())),
    'bucket', b.id,
    'objects', ARRAY(
      SELECT pg_catalog.jsonb_build_object(
        'key', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(o.id::text, 'UTF8')), 'hex'),
        'size', o.metadata->>'size')
      FROM storage.objects o WHERE o.bucket_id = b.id LIMIT 4097
    )
  ) AS observation
  FROM storage.buckets b WHERE b.id = $1::text
    AND NOT pg_catalog.row_security_active('storage.objects'::pg_catalog.regclass)`,
  login: `SELECT pg_catalog.jsonb_build_object(
    'at', pg_catalog.floor(extract(epoch FROM pg_catalog.statement_timestamp())),
    'owner', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(u.id::text, 'UTF8')), 'hex'),
    'lastUs', extract(epoch FROM u.last_sign_in_at) * 1000000,
    'identities', ARRAY(
      SELECT pg_catalog.jsonb_build_object(
        'key', pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(i.id::text, 'UTF8')), 'hex'),
        'lastUs', extract(epoch FROM i.last_sign_in_at) * 1000000)
      FROM auth.identities i WHERE i.user_id = u.id LIMIT 33
    )
  ) AS observation
  FROM auth.users u WHERE u.id = $1::uuid
    AND NOT pg_catalog.row_security_active('auth.identities'::pg_catalog.regclass)`,
});
