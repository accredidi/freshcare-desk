-- Phase 3 (WF-1): embedding model gemini-embedding-2 returns 3072 dimensions
-- (supported range 128-3072; 3072 = full quality).
-- pgvector HNSW/IVFFlat indexes on type vector are limited to 2000 dims,
-- so the index is dropped; the knowledge base is tiny and exact search is fast enough.
drop index if exists public.kb_documents_embedding_idx;
alter table public.kb_documents
  alter column embedding type extensions.vector(3072);
