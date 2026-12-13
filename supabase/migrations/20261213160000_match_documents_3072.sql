-- Phase 6 (code review): match_documents still declared vector(768) after the
-- column moved to vector(3072). Postgres ignores the size in function arguments,
-- so search worked, but the declaration now matches the column.
-- Privileges are kept by CREATE OR REPLACE (execute stays revoked from anon/authenticated).
create or replace function public.match_documents(query_embedding extensions.vector(3072), match_count int default 5, filter jsonb default '{}')
returns table (id bigint, content text, metadata jsonb, similarity float)
language sql stable set search_path = '' as $$
  select d.id, d.content, d.metadata, 1 - (d.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.kb_documents d
  where d.metadata @> filter
  order by d.embedding operator(extensions.<=>) query_embedding
  limit match_count;
$$;
