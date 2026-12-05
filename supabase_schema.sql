-- ============================================================================
-- STATION OS · SUPABASE POSTGRESQL SCHEMA, RLS & ECHTZEIT-SYNCHRONISATION
-- Führen Sie dieses Skript einmalig im Supabase SQL Editor aus.
-- ============================================================================

-- 1. Tabellen erstellen
create table if not exists public.station_config (
  id text primary key,
  station_name text not null default 'Stuttgart Hbf',
  station_code text not null default 'TS',
  platform_count integer not null default 16,
  default_language text not null default 'de',
  operators jsonb not null default '[]'::jsonb,
  train_types jsonb not null default '[]'::jsonb,
  announcement_defaults jsonb not null default '{"chimeEnabled":true,"voicePitch":1.0,"voiceRate":0.96,"defaultVolume":88,"voiceId":"db-heike","gongStyle":"db-3tone","hallReverb":true}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.station_users (
  uid uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null,
  role text not null default 'display' check (role in ('admin', 'staff', 'display')),
  active boolean not null default true,
  terminal_name text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_grants (
  id text primary key,
  email text not null unique,
  role text not null check (role in ('admin', 'staff', 'display')),
  display_name text,
  terminal_name text,
  granted_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.railway_lines (
  id text primary key,
  code text not null,
  name text not null,
  train_type text not null,
  operator text not null,
  color text not null default '#0284C7',
  text_color text not null default '#FFFFFF',
  stops jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trains (
  id text primary key,
  train_number text not null,
  line_id text,
  line_code text,
  line_color text,
  train_type text not null,
  operator text not null,
  origin text not null,
  destination text not null,
  via_stops jsonb not null default '[]'::jsonb,
  direction text not null default 'departure' check (direction in ('departure', 'arrival', 'through')),
  scheduled_platform text not null,
  actual_platform text not null,
  scheduled_departure text not null,
  scheduled_arrival text not null,
  actual_departure text not null,
  actual_arrival text not null,
  delay_minutes integer not null default 0,
  status text not null default 'Pünktlich',
  info_text text,
  coach_sequence text,
  published boolean not null default true,
  last_published_event_id text,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.announcements (
  id text primary key,
  event_id text not null unique,
  train_id text,
  train_number text,
  type text not null,
  title text not null,
  message_text text not null,
  play_gong boolean not null default true,
  priority text not null default 'normal',
  target_display_ids jsonb not null default '["ALL"]'::jsonb,
  volume_override integer,
  created_by text not null,
  created_by_name text,
  published_at timestamptz not null default now()
);

create table if not exists public.display_boards (
  id text primary key,
  name text not null,
  mode text not null default 'both',
  auto_switch_seconds integer not null default 18,
  theme text not null default 'db-classic',
  font_size text not null default 'md',
  platform_filter text default '',
  max_rows integer not null default 10,
  audio_enabled boolean not null default true,
  volume integer not null default 88,
  show_clock boolean not null default true,
  ticker_text text default '',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.ticket_templates (
  id text primary key,
  name text not null,
  paper_format text not null default 'a4',
  width_mm integer not null default 210,
  height_mm integer not null default 148,
  background_color text not null default '#FFFFFF',
  accent_color text not null default '#EC0016',
  elements jsonb not null default '[]'::jsonb,
  is_default boolean not null default false,
  created_by text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.tickets (
  id text primary key,
  ticket_number text not null unique,
  origin text not null,
  destination text not null,
  travel_date text not null,
  departure_time text not null,
  arrival_time text,
  train_number text,
  travel_class text not null default '2. Klasse',
  adults integer not null default 1,
  children integer not null default 0,
  trip_type text not null default 'Einfache Fahrt',
  price_cents integer not null default 0,
  currency text not null default 'EUR',
  train_binding boolean not null default true,
  coach text,
  seat text,
  ticket_type text not null default 'Sparpreis',
  notes text,
  operator_name text,
  template_id text,
  status text not null default 'active' check (status in ('active', 'cancelled', 'refunded')),
  reprint_count integer not null default 0,
  sold_by_uid uuid not null,
  sold_by_name text,
  terminal_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.printers (
  id text primary key,
  name text not null,
  connection_type text not null,
  paper_format text not null default 'a4',
  dpi integer not null default 300,
  quality text not null default 'high',
  is_default boolean not null default false,
  bluetooth_device_name text,
  last_tested_at text,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  category text not null,
  action text not null,
  details text not null,
  actor_uid text not null,
  actor_name text,
  created_at timestamptz not null default now()
);

-- 2. Hilfsfunktionen für RBAC (ohne RLS-Rekursion)
create or replace function public.is_station_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.station_users
    where uid = auth.uid() and role = 'admin' and active = true
  );
$$;

create or replace function public.is_station_staff_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.station_users
    where uid = auth.uid() and role in ('admin', 'staff') and active = true
  );
$$;

-- Automatische Benutzeranlage bei Registrierung (erster Benutzer & Bootstrap-Admin erhalten Admin-Rechte)
create or replace function public.handle_new_station_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text := 'display';
  assigned_terminal text := 'Anzeigeterminal';
  assigned_name text;
  user_count integer;
  grant_rec record;
begin
  select count(*) into user_count from public.station_users;
  assigned_name := coalesce(
    nullif(new.raw_user_meta_data->>'display_name', ''),
    split_part(coalesce(new.email, 'Mitarbeiter'), '@', 1)
  );

  if lower(coalesce(new.email, '')) = 'weinmannlukas541@gmail.com' or user_count = 0 then
    assigned_role := 'admin';
    assigned_terminal := 'Leitstelle Hauptbahnhof';
  else
    select * into grant_rec
    from public.role_grants
    where lower(email) = lower(coalesce(new.email, ''))
    limit 1;

    if found then
      assigned_role := grant_rec.role;
      assigned_terminal := coalesce(nullif(grant_rec.terminal_name, ''), 'Schalter 1');
      if grant_rec.display_name is not null and grant_rec.display_name <> '' then
        assigned_name := grant_rec.display_name;
      end if;
    end if;
  end if;

  insert into public.station_users (uid, email, display_name, role, active, terminal_name)
  values (new.id, coalesce(new.email, ''), assigned_name, assigned_role, true, assigned_terminal)
  on conflict (uid) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_station on auth.users;
create trigger on_auth_user_created_station
  after insert on auth.users
  for each row execute function public.handle_new_station_user();

-- Sichere Profil-Synchronisierung für bestehende Sessions nach Schema-Setup
create or replace function public.sync_my_station_profile()
returns public.station_users
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_uid uuid := auth.uid();
  caller_email text := coalesce(auth.jwt()->>'email', '');
  existing_rec public.station_users;
  user_count integer;
  assigned_role text := 'display';
  assigned_terminal text := 'Anzeigeterminal';
  assigned_name text;
  grant_rec record;
begin
  if caller_uid is null then
    raise exception 'Nicht angemeldet';
  end if;

  select * into existing_rec from public.station_users where uid = caller_uid;
  if found then
    return existing_rec;
  end if;

  select count(*) into user_count from public.station_users;
  assigned_name := split_part(coalesce(nullif(caller_email, ''), 'Mitarbeiter'), '@', 1);

  if lower(caller_email) = 'weinmannlukas541@gmail.com' or user_count = 0 then
    assigned_role := 'admin';
    assigned_terminal := 'Leitstelle Hauptbahnhof';
  else
    select * into grant_rec
    from public.role_grants
    where lower(email) = lower(caller_email)
    limit 1;

    if found then
      assigned_role := grant_rec.role;
      assigned_terminal := coalesce(nullif(grant_rec.terminal_name, ''), 'Schalter 1');
      if grant_rec.display_name is not null and grant_rec.display_name <> '' then
        assigned_name := grant_rec.display_name;
      end if;
    end if;
  end if;

  insert into public.station_users (uid, email, display_name, role, active, terminal_name)
  values (caller_uid, caller_email, assigned_name, assigned_role, true, assigned_terminal)
  on conflict (uid) do nothing;

  select * into existing_rec from public.station_users where uid = caller_uid;
  return existing_rec;
end;
$$;

-- 3. Row Level Security (RLS) aktivieren
alter table public.station_config enable row level security;
alter table public.station_users enable row level security;
alter table public.role_grants enable row level security;
alter table public.railway_lines enable row level security;
alter table public.trains enable row level security;
alter table public.announcements enable row level security;
alter table public.display_boards enable row level security;
alter table public.ticket_templates enable row level security;
alter table public.tickets enable row level security;
alter table public.printers enable row level security;
alter table public.audit_logs enable row level security;

-- Öffentliche Anzeige-Leserechte (für Bahnhofstafeln ohne Login) + Admin-Schreibrechte
drop policy if exists "station_config_read" on public.station_config;
create policy "station_config_read" on public.station_config for select using (true);
drop policy if exists "station_config_admin" on public.station_config;
create policy "station_config_admin" on public.station_config for all using (public.is_station_admin()) with check (public.is_station_admin());

drop policy if exists "railway_lines_read" on public.railway_lines;
create policy "railway_lines_read" on public.railway_lines for select using (active = true or public.is_station_staff_or_admin());
drop policy if exists "railway_lines_admin" on public.railway_lines;
create policy "railway_lines_admin" on public.railway_lines for all using (public.is_station_admin()) with check (public.is_station_admin());

drop policy if exists "trains_read" on public.trains;
create policy "trains_read" on public.trains for select using (published = true or public.is_station_staff_or_admin());
drop policy if exists "trains_admin" on public.trains;
create policy "trains_admin" on public.trains for all using (public.is_station_admin()) with check (public.is_station_admin());

drop policy if exists "announcements_read" on public.announcements;
create policy "announcements_read" on public.announcements for select using (true);
drop policy if exists "announcements_admin" on public.announcements;
create policy "announcements_admin" on public.announcements for all using (public.is_station_admin()) with check (public.is_station_admin());

drop policy if exists "display_boards_read" on public.display_boards;
create policy "display_boards_read" on public.display_boards for select using (active = true or public.is_station_staff_or_admin());
drop policy if exists "display_boards_admin" on public.display_boards;
create policy "display_boards_admin" on public.display_boards for all using (public.is_station_admin()) with check (public.is_station_admin());

-- Benutzer & Rollen
drop policy if exists "station_users_select" on public.station_users;
create policy "station_users_select" on public.station_users for select using (uid = auth.uid() or public.is_station_admin());
drop policy if exists "station_users_insert_self" on public.station_users;
create policy "station_users_insert_self" on public.station_users for insert with check (uid = auth.uid() and (role = 'display' or lower(email) = 'weinmannlukas541@gmail.com'));
drop policy if exists "station_users_admin_write" on public.station_users;
create policy "station_users_admin_write" on public.station_users for update using (public.is_station_admin()) with check (public.is_station_admin());
drop policy if exists "station_users_admin_delete" on public.station_users;
create policy "station_users_admin_delete" on public.station_users for delete using (public.is_station_admin());

drop policy if exists "role_grants_read" on public.role_grants;
create policy "role_grants_read" on public.role_grants for select using (public.is_station_admin() or lower(email) = lower(coalesce(auth.jwt()->>'email', '')));
drop policy if exists "role_grants_admin" on public.role_grants;
create policy "role_grants_admin" on public.role_grants for all using (public.is_station_admin()) with check (public.is_station_admin());

-- Schalter- & Mitarbeiterbereiche (Tickets, Vorlagen, Drucker)
drop policy if exists "ticket_templates_staff_read" on public.ticket_templates;
create policy "ticket_templates_staff_read" on public.ticket_templates for select using (public.is_station_staff_or_admin());
drop policy if exists "ticket_templates_staff_write" on public.ticket_templates;
create policy "ticket_templates_staff_write" on public.ticket_templates for all using (public.is_station_staff_or_admin()) with check (public.is_station_staff_or_admin());

drop policy if exists "printers_staff_read" on public.printers;
create policy "printers_staff_read" on public.printers for select using (public.is_station_staff_or_admin());
drop policy if exists "printers_staff_write" on public.printers;
create policy "printers_staff_write" on public.printers for all using (public.is_station_staff_or_admin()) with check (public.is_station_staff_or_admin());

drop policy if exists "tickets_staff_read" on public.tickets;
create policy "tickets_staff_read" on public.tickets for select using (public.is_station_admin() or (public.is_station_staff_or_admin() and sold_by_uid = auth.uid()));
drop policy if exists "tickets_staff_insert" on public.tickets;
create policy "tickets_staff_insert" on public.tickets for insert with check (public.is_station_staff_or_admin() and sold_by_uid = auth.uid());
drop policy if exists "tickets_staff_update" on public.tickets;
create policy "tickets_staff_update" on public.tickets for update using (public.is_station_admin() or (public.is_station_staff_or_admin() and sold_by_uid = auth.uid()));
drop policy if exists "tickets_admin_delete" on public.tickets;
create policy "tickets_admin_delete" on public.tickets for delete using (public.is_station_admin());

-- Revisionsprotokoll
drop policy if exists "audit_logs_admin_read" on public.audit_logs;
create policy "audit_logs_admin_read" on public.audit_logs for select using (public.is_station_admin());
drop policy if exists "audit_logs_staff_insert" on public.audit_logs;
create policy "audit_logs_staff_insert" on public.audit_logs for insert with check (public.is_station_staff_or_admin());

-- 4. Realtime Publication für sofortige Live-Synchronisation aktivieren
do $$
declare
  t text;
  tables text[] := array[
    'station_config',
    'station_users',
    'role_grants',
    'railway_lines',
    'trains',
    'announcements',
    'display_boards',
    'ticket_templates',
    'tickets',
    'printers',
    'audit_logs'
  ];
begin
  foreach t in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
