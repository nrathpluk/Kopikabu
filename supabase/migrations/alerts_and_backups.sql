-- แจ้งเตือน + สำรองข้อมูลรายวัน  ความลับทั้งหมดฐานข้อมูลสร้างเอง ไม่อยู่ใน repo
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table private.push_sub (
  endpoint text primary key, p256dh text not null, auth text not null, label text, created_at timestamptz not null default now()
);
create table private.alert_cfg (
  id int primary key default 1 check (id = 1),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  vapid jsonb, state jsonb not null default '{}', last_run timestamptz, last_note text, last_test timestamptz
);
insert into private.alert_cfg default values;
alter table private.push_sub enable row level security;
alter table private.alert_cfg enable row level security;

create function private.need_key(p_key text) returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if not exists (select 1 from private.vault v where length(p_key) >= 40 and v.key_hash = pg_catalog.sha256(pg_catalog.convert_to(p_key, 'UTF8'))) then
    raise exception 'bad_key' using errcode = '28000';
  end if;
end $$;

create function private.alerts_fire(p_kind text) returns void language sql security definer set search_path to '' as $$
  select net.http_post(url := 'https://ssrfxqpdkmjvxoebmgzi.supabase.co/functions/v1/alerts',
    body := pg_catalog.jsonb_build_object('secret', c.secret, 'kind', p_kind), timeout_milliseconds := 45000)
  from private.alert_cfg c where p_kind = 'init' or exists (select 1 from private.push_sub);
$$;

-- เรียกจากแอปด้วยคีย์ซิงก์
create function public.push_info(p_key text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  return (select pg_catalog.jsonb_build_object('pub', c.vapid ->> 'pub', 'last_run', c.last_run, 'note', c.last_note,
    'subs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('endpoint', s.endpoint, 'label', s.label)), '[]') from private.push_sub s)) from private.alert_cfg c);
end $$;
create function public.push_save(p_key text, p_sub jsonb, p_label text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  if coalesce(p_sub ->> 'endpoint', '') !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' or length(p_sub ->> 'endpoint') > 1000
     or length(p_sub #>> '{keys,p256dh}') is distinct from 87 or length(p_sub #>> '{keys,auth}') is distinct from 22 then
    raise exception 'bad_sub' using errcode = '22023';
  end if;
  if (select count(*) from private.push_sub) >= 10 and not exists (select 1 from private.push_sub where endpoint = p_sub ->> 'endpoint') then
    delete from private.push_sub where endpoint = (select endpoint from private.push_sub order by created_at limit 1);
  end if;
  insert into private.push_sub (endpoint, p256dh, auth, label) values (p_sub ->> 'endpoint', p_sub #>> '{keys,p256dh}', p_sub #>> '{keys,auth}', left(p_label, 40))
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, label = excluded.label;
end $$;
create function public.push_remove(p_key text, p_endpoint text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  delete from private.push_sub where endpoint = p_endpoint;
end $$;
create function public.push_test(p_key text) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  update private.alert_cfg set last_test = now() where last_test is null or last_test < now() - interval '8 seconds';
  if not found then return false; end if;
  perform private.alerts_fire('test');
  return true;
end $$;
create function public.backup_list(p_key text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  return (select coalesce(pg_catalog.jsonb_agg(x order by x.id desc), '[]') from (
    select b.id, b.saved_at as at, coalesce(pg_catalog.jsonb_array_length(b.data -> 'lots'), 0) as lots, coalesce(pg_catalog.jsonb_array_length(b.data -> 'watch'), 0) as watch
    from private.vault_backup b order by b.id desc limit 30) x);
end $$;
create function public.backup_get(p_key text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.need_key(p_key);
  return (select b.data from private.vault_backup b where b.id = p_id);
end $$;

-- เรียกจาก Edge Function ด้วย secret
create function public.alerts_load(p_secret text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not exists (select 1 from private.alert_cfg where secret = p_secret) then raise exception 'no' using errcode = '28000'; end if;
  return (select pg_catalog.jsonb_build_object('vapid', c.vapid, 'state', c.state,
    'subs', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]') from private.push_sub s),
    'data', (select pg_catalog.jsonb_build_object('lots', v.data -> 'lots', 'watch', v.data -> 'watch', 'targets', v.data -> 'targets', 'settings', v.data -> 'settings') from private.vault v where v.id = 1))
    from private.alert_cfg c);
end $$;
create function public.alerts_save(p_secret text, p_out jsonb) returns void language plpgsql security definer set search_path to '' as $$
begin
  update private.alert_cfg set vapid = coalesce(vapid, p_out -> 'vapid'), state = coalesce(p_out -> 'state', state), last_run = now(), last_note = left(p_out ->> 'note', 200) where secret = p_secret;
  if not found then raise exception 'no' using errcode = '28000'; end if;
  delete from private.push_sub where endpoint in (select pg_catalog.jsonb_array_elements_text(coalesce(p_out -> 'gone', '[]')));
end $$;

-- สำรองวันละครั้งเมื่อเจ้าของแก้อะไรไป เก็บ 90 วัน และอย่างน้อย 10 ชุดล่าสุดเสมอ ชุดที่ทำเองไม่ถูกลบ
create function private.daily_backup() returns void language plpgsql security definer set search_path to '' as $$
begin
  insert into private.vault_backup (reason, data)
    select 'daily', v.data from private.vault v where v.id = 1
      and (v.data ->> 'updatedAt') is distinct from (select b.data ->> 'updatedAt' from private.vault_backup b order by b.id desc limit 1);
  delete from private.vault_backup where reason = 'daily' and saved_at < now() - interval '90 days'
    and id not in (select id from private.vault_backup order by id desc limit 10);
end $$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.push_info(text), public.push_save(text, jsonb, text), public.push_remove(text, text), public.push_test(text), public.backup_list(text), public.backup_get(text, bigint), public.alerts_load(text), public.alerts_save(text, jsonb) from public, authenticated;
grant execute on function public.push_info(text), public.push_save(text, jsonb, text), public.push_remove(text, text), public.push_test(text), public.backup_list(text), public.backup_get(text, bigint), public.alerts_load(text), public.alerts_save(text, jsonb) to anon;

-- เวลา UTC: ตลาด US เปิด 13:30 ถึง 21:00 ครอบทั้งสองฤดู (ฟังก์ชันเช็คเองว่าราคาสดไหม) ปันผล 08:00 เวลาไทย สำรอง 05:10 เวลาไทย
select cron.schedule('kopikabu-levels', '*/5 13-21 * * 1-5', $$select private.alerts_fire('check')$$);
select cron.schedule('kopikabu-dividends', '0 1 * * 2-6', $$select private.alerts_fire('daily')$$);
select cron.schedule('kopikabu-backup', '10 22 * * *', $$select private.daily_backup()$$);
select cron.schedule('kopikabu-cron-log', '20 22 * * 0', $$delete from cron.job_run_details where end_time < now() - interval '14 days'$$);
