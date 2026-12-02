-- Kiln Cloud schema. Apply once to the Supabase project named in config.js.
-- Every name starts with kiln_ so it can share a project with another app.
-- The tables have row level security on and no policies, and the browser
-- roles have no table grants, so everything goes through the functions below.

create extension if not exists pgcrypto with schema extensions;

create table public.kiln_published_apps (
  id          text primary key check (id ~ '^[a-z0-9]{8,32}$'),
  app_id      text not null check (app_id ~ '^[a-z0-9]{8,40}$'),
  title       text not null default '' check (length(title) <= 120),
  html        text not null check (length(html) <= 2000000),
  secret_hash text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.kiln_app_data (
  app_id     text not null check (app_id ~ '^[a-z0-9]{8,40}$'),
  key        text not null check (length(key) between 1 and 200),
  value      jsonb,
  updated_at timestamptz not null default now(),
  primary key (app_id, key),
  check (pg_column_size(value) <= 100000)
);

alter table public.kiln_published_apps enable row level security;
alter table public.kiln_app_data enable row level security;
revoke all on public.kiln_published_apps, public.kiln_app_data from anon, authenticated;

-- Publishing. The first publish of an id stores a hash of the project's
-- secret; later updates and unpublishing must present the same secret.
create function public.kiln_publish_app(p_id text, p_secret text, p_app_id text, p_title text, p_html text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  h text := encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex');
  existing text;
begin
  if length(coalesce(p_secret, '')) < 24 then
    raise exception 'secret too short' using errcode = '22023';
  end if;
  select secret_hash into existing from public.kiln_published_apps where id = p_id;
  if existing is null then
    insert into public.kiln_published_apps (id, app_id, title, html, secret_hash)
    values (p_id, p_app_id, coalesce(p_title, ''), p_html, h);
  elsif existing = h then
    update public.kiln_published_apps
       set app_id = p_app_id, title = coalesce(p_title, ''), html = p_html, updated_at = now()
     where id = p_id;
  else
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

create function public.kiln_unpublish_app(p_id text, p_secret text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.kiln_published_apps
   where id = p_id and secret_hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex');
  return found;
end $$;

create function public.kiln_get_published_app(p_id text)
returns table (title text, html text, app_id text)
language sql stable security definer set search_path = '' as $$
  select title, html, app_id from public.kiln_published_apps where id = p_id;
$$;

-- Key-value data for generated apps. Anyone who has an app's id can read and
-- write its data, which is what a shared public app needs.
create function public.kiln_kv_get(p_app text, p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select value from public.kiln_app_data where app_id = p_app and key = p_key;
$$;

create function public.kiln_kv_set(p_app text, p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.kiln_app_data where app_id = p_app and key = p_key)
     and (select count(*) from public.kiln_app_data where app_id = p_app) >= 5000 then
    raise exception 'this app has reached its limit of 5000 keys' using errcode = '54000';
  end if;
  insert into public.kiln_app_data (app_id, key, value) values (p_app, p_key, p_value)
  on conflict (app_id, key) do update set value = excluded.value, updated_at = now();
end $$;

create function public.kiln_kv_list(p_app text, p_prefix text default '')
returns table (key text, value jsonb)
language sql stable security definer set search_path = '' as $$
  select d.key, d.value from public.kiln_app_data d
   where d.app_id = p_app and left(d.key, length(coalesce(p_prefix, ''))) = coalesce(p_prefix, '')
   order by d.key limit 1000;
$$;

create function public.kiln_kv_delete(p_app text, p_key text)
returns void language sql security definer set search_path = '' as $$
  delete from public.kiln_app_data where app_id = p_app and key = p_key;
$$;

revoke execute on function
  public.kiln_publish_app(text, text, text, text, text), public.kiln_unpublish_app(text, text),
  public.kiln_get_published_app(text), public.kiln_kv_get(text, text), public.kiln_kv_set(text, text, jsonb),
  public.kiln_kv_list(text, text), public.kiln_kv_delete(text, text)
from public;
grant execute on function
  public.kiln_publish_app(text, text, text, text, text), public.kiln_unpublish_app(text, text),
  public.kiln_get_published_app(text), public.kiln_kv_get(text, text), public.kiln_kv_set(text, text, jsonb),
  public.kiln_kv_list(text, text), public.kiln_kv_delete(text, text)
to anon, authenticated;
