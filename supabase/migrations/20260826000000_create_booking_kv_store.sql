-- Storage used by supabase/functions/server/kv_store.tsx.
-- Existing booking, profile, and configuration rows are left intact.
begin;

create table if not exists public.kv_store_7b35bfe3 (
  key text primary key,
  value jsonb not null
);

-- The Edge Function is the only application entry point for this table.
alter table public.kv_store_7b35bfe3 enable row level security;
revoke all privileges on table public.kv_store_7b35bfe3 from public, anon, authenticated;
grant select, insert, update, delete on table public.kv_store_7b35bfe3 to service_role;

commit;
