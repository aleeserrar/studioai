-- StudioAI: run once in Supabase (SQL editor). Every table and file is private to its owner (row level security).

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  assistant_name text default 'Alee',
  greeting text default '',
  language text default 'darija' check (language in ('darija', 'fr', 'en', 'ar')),
  model text default 'haiku' check (model in ('haiku', 'sonnet', 'opus', 'fable')),
  avatar_path text,
  avatar jsonb default '{}'::jsonb,
  onboarded boolean default false,
  updated_at timestamptz default now()
);
alter table public.profiles enable row level security;
-- every public Claude model (projects created before this list grew get the new check too)
alter table public.profiles drop constraint if exists profiles_model_check;
alter table public.profiles add constraint profiles_model_check check (model in ('haiku', 'sonnet', 'opus', 'fable'));
drop policy if exists "profiles: own row" on public.profiles;
create policy "profiles: own row" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  file text not null,
  score numeric,
  report jsonb not null,
  image_path text,
  created_at timestamptz default now()
);
create index if not exists reports_user_created on public.reports (user_id, created_at desc);
alter table public.reports enable row level security;
drop policy if exists "reports: own rows" on public.reports;
create policy "reports: own rows" on public.reports
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Signed-in users reach the tables through the Data API (rows still filtered by the policies above)
grant select, insert, update, delete on public.profiles, public.reports to authenticated;

-- Private buckets; files live under "<user id>/…"
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 26214400, array['image/png', 'image/svg+xml', 'video/webm', 'video/mp4']),
  ('designs', 'designs', false, 10485760, array['image/png', 'image/jpeg'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "alee files: own folder read" on storage.objects;
drop policy if exists "alee files: own folder write" on storage.objects;
drop policy if exists "alee files: own folder update" on storage.objects;
drop policy if exists "alee files: own folder delete" on storage.objects;
create policy "alee files: own folder read" on storage.objects for select
  using (bucket_id in ('avatars', 'designs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "alee files: own folder write" on storage.objects for insert
  with check (bucket_id in ('avatars', 'designs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "alee files: own folder update" on storage.objects for update
  using (bucket_id in ('avatars', 'designs') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "alee files: own folder delete" on storage.objects for delete
  using (bucket_id in ('avatars', 'designs') and (storage.foldername(name))[1] = auth.uid()::text);

-- "Delete my account": removes the signed-in user (profiles and reports follow by cascade; files are removed by the app first).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where name = 'studioai_key_' || auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Optional: the user's Anthropic API key kept with their account, encrypted at rest in Supabase Vault, so it follows
-- them to every device. Only these two functions touch it, and each one only reaches the signed-in user's own key.
create or replace function public.save_my_api_key(api_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  sid uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  select id into sid from vault.secrets where name = 'studioai_key_' || me;
  if coalesce(api_key, '') = '' then
    delete from vault.secrets where id = sid;
  elsif length(api_key) > 300 or api_key !~ '^sk-ant-[A-Za-z0-9_-]{20,}$' then
    raise exception 'invalid key';
  elsif sid is null then
    perform vault.create_secret(api_key, 'studioai_key_' || me, 'StudioAI: Anthropic API key of one user');
  else
    perform vault.update_secret(sid, api_key);
  end if;
end $$;

create or replace function public.get_my_api_key() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'studioai_key_' || auth.uid();
$$;

revoke all on function public.save_my_api_key(text) from public, anon;
revoke all on function public.get_my_api_key() from public, anon;
grant execute on function public.save_my_api_key(text) to authenticated;
grant execute on function public.get_my_api_key() to authenticated;
