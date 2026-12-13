-- RLS: всичко е заключено; достъп само за одобрени служители. n8n/сървърът ползват service-role (заобикаля RLS).
alter table public.staff enable row level security;
alter table public.deliveries enable row level security;
alter table public.tickets enable row level security;
alter table public.kb_documents enable row level security;
alter table public.security_log enable row level security;
alter table public.error_log enable row level security;

-- служителят може да види само собствения си ред (за проверка в интерфейса)
create policy staff_read_self on public.staff for select to authenticated
  using (email = lower((select auth.jwt() ->> 'email')));

create policy deliveries_staff_read on public.deliveries for select to authenticated
  using (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))));

create policy tickets_staff_read on public.tickets for select to authenticated
  using (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))));

create policy tickets_staff_update on public.tickets for update to authenticated
  using (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))))
  with check (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))));

create policy security_log_staff_read on public.security_log for select to authenticated
  using (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))));

create policy error_log_staff_read on public.error_log for select to authenticated
  using (exists (select 1 from public.staff s where s.email = lower((select auth.jwt() ->> 'email'))));

-- kb_documents: без политики = достъп само през service-role (n8n)

-- Служителите сменят само статуса/отговора, не и съобщението на клиента
revoke update on public.tickets from authenticated;
grant update (status, status_reason, final_reply, handled_by) on public.tickets to authenticated;

-- анонимните нямат нищо
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on function public.match_documents(extensions.vector, int, jsonb) from public, anon, authenticated;

-- Realtime за таблото
alter publication supabase_realtime add table public.tickets;
