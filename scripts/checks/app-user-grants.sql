-- app_user'ın her tablodaki ETKİN yetkileri (tablo:yetkiler). CI, schema.sql'in birinci ve ikinci
-- uygulamasından sonra bunu karşılaştırır: fark = sıfır kurulum ile güncellenmiş kurulum farklı davranır.
SELECT c.relname || ':' || COALESCE(
  (SELECT string_agg(p, ',' ORDER BY p)
     FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
    WHERE has_table_privilege('app_user', c.oid, p)), '-')
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind = 'r'
 ORDER BY 1;
