-- FreshCare Desk: core schema (Phase 1)
create extension if not exists vector with schema extensions;

-- Одобрени служители (RLS проверява имейла от JWT спрямо тази таблица)
create table public.staff (
  email text primary key check (email = lower(email)),
  full_name text,
  created_at timestamptz not null default now()
);

create table public.deliveries (
  delivery_no text primary key,
  customer_name text not null,
  customer_email text not null,
  box text not null,
  delivery_date date not null,
  amount_eur numeric(8,2) not null check (amount_eur >= 0),
  delivery_status text not null
);

create sequence public.ticket_seq start 1001;

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no text not null unique default ('FB-T-' || nextval('public.ticket_seq')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivery_no text references public.deliveries(delivery_no),
  customer_name text not null,
  customer_email text not null,
  message text not null,
  photo_url text,
  language text,
  department text check (department in ('Quality & missing items','Delivery','Subscription & account','Billing & payments','Other')),
  sentiment text check (sentiment in ('Positive','Neutral','Negative')),
  sentiment_score numeric(4,3) check (sentiment_score between 0 and 1),
  urgency text check (urgency in ('Low','Medium','High')),
  ai_summary text,
  ai_draft_reply text,
  final_reply text,
  compensation_requested boolean not null default false,
  status text not null default 'New' check (status in ('New','Auto-answered','Waiting for approval','Approved & sent','Rejected','Manual review','Closed')),
  status_reason text,
  handled_by text
);
create index tickets_status_idx on public.tickets (status);
create index tickets_created_idx on public.tickets (created_at desc);
create index tickets_delivery_idx on public.tickets (delivery_no);

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger tickets_updated_at before update on public.tickets
  for each row execute function public.set_updated_at();

-- База знания (размерност 768; ако embedding моделът се промени, се сменя във Фаза 3)
create table public.kb_documents (
  id bigserial primary key,
  content text not null,
  metadata jsonb not null default '{}'::jsonb,  -- {section, source}
  embedding extensions.vector(768)
);
create index kb_documents_source_idx on public.kb_documents ((metadata->>'source'));
create index kb_documents_embedding_idx on public.kb_documents using hnsw (embedding extensions.vector_cosine_ops);

-- Формат, който очаква n8n Supabase Vector Store
create or replace function public.match_documents(query_embedding extensions.vector(768), match_count int default 5, filter jsonb default '{}')
returns table (id bigint, content text, metadata jsonb, similarity float)
language sql stable set search_path = '' as $$
  select d.id, d.content, d.metadata, 1 - (d.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.kb_documents d
  where d.metadata @> filter
  order by d.embedding operator(extensions.<=>) query_embedding
  limit match_count;
$$;

create table public.security_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  field text not null,
  original_text text not null,
  reason text not null,
  ticket_id uuid references public.tickets(id) on delete set null
);

create table public.error_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  workflow text not null,
  node text,
  error_message text not null,
  execution_url text
);
