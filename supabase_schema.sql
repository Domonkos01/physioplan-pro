-- =============================================================================
-- PhysioPlan Pro – Supabase / PostgreSQL schema
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- The script is idempotent (safe to re-run).
--
-- Data isolation: every row belongs to the signed-in Supabase Auth user (user_id).
-- Row Level Security only lets a user see and modify their own rows. Primary keys are
-- (user_id, id) because ids are generated on the client (offline-first) and the built-in
-- exercise ids (e.g. "exercise-1") are identical for every user.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Helper: server-maintained updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles: therapist name/contact used as default on plans and handouts
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id           uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  therapist_name    text not null default '' check (char_length(therapist_name) <= 20000),
  therapist_contact text not null default '' check (char_length(therapist_contact) <= 20000),
  updated_at        timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- patients: demographics, anamnesis, red flags and assessment
-- -----------------------------------------------------------------------------
create table if not exists public.patients (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 100),
  name        text not null check (char_length(btrim(name)) between 1 and 500),
  birth_date  date,
  occupation  text not null default '',
  email       text not null default '',
  phone       text not null default '',
  diagnosis   text not null default '',
  body_area   text not null check (body_area in ('Váll', 'Nyak', 'Lumbális gerinc', 'Csípő', 'Térd', 'Boka')),
  pain        smallint not null check (pain between 1 and 10),
  history     text not null default '',
  -- { caudaEquina, feverNightPain, trauma, neurological, weightLoss } booleans
  red_flags   jsonb not null check (jsonb_typeof(red_flags) = 'object'),
  -- { activeROM, passiveROM, muscleStrength (0-5), clinicalTests, contraindicatedMovements[] }
  assessment  jsonb not null check (jsonb_typeof(assessment) = 'object'),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists patients_user_created_idx on public.patients (user_id, created_at);
create index if not exists patients_user_active_idx on public.patients (user_id) where active;

-- -----------------------------------------------------------------------------
-- exercises: the user's exercise bank (built-in samples + custom exercises)
-- -----------------------------------------------------------------------------
create table if not exists public.exercises (
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id                text not null check (char_length(id) between 1 and 100),
  name              text not null check (char_length(btrim(name)) between 1 and 500),
  body_area         text not null check (body_area in ('Váll', 'Nyak', 'Lumbális gerinc', 'Csípő', 'Térd', 'Boka')),
  type              text not null check (type in ('Mobilizáció', 'Nyújtás', 'Erősítés', 'Stabilizáció', 'Propriocepció')),
  equipment         text not null check (equipment in ('Saját testsúly', 'Gumiszalag', 'Labda', 'Súlyzó')),
  goal              text not null,
  instructions      text not null,
  suggested_sets    smallint not null check (suggested_sets between 1 and 20),
  suggested_reps    smallint not null check (suggested_reps between 1 and 100),
  suggested_hold    smallint not null default 0 check (suggested_hold between 0 and 600),
  progression       text not null default '',
  regression        text not null default '',
  contraindications text not null default '',
  movements         text[] not null default '{}',
  custom            boolean not null default false,
  updated_at        timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists exercises_user_area_idx on public.exercises (user_id, body_area);

-- -----------------------------------------------------------------------------
-- plans: home exercise programmes. `items` holds exercise snapshots + dosage so that
-- later edits of the exercise bank never change an already issued handout.
-- -----------------------------------------------------------------------------
create table if not exists public.plans (
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id                text not null check (char_length(id) between 1 and 100),
  patient_id        text not null,
  title             text not null check (char_length(btrim(title)) between 1 and 500),
  plan_date         date not null,
  therapist_name    text not null default '',
  therapist_contact text not null default '',
  items             jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 100),
  advice            text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, patient_id) references public.patients (user_id, id) on delete cascade
);
create index if not exists plans_user_patient_idx on public.plans (user_id, patient_id);
create index if not exists plans_user_date_idx on public.plans (user_id, plan_date desc);

-- -----------------------------------------------------------------------------
-- notes: structured notes and whiteboards, optionally attached to a patient
-- -----------------------------------------------------------------------------
create table if not exists public.notes (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id         text not null check (char_length(id) between 1 and 100),
  patient_id text,
  note_date  date not null,
  body       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, patient_id) references public.patients (user_id, id) on delete cascade
);
alter table public.notes
  alter column patient_id drop not null,
  drop constraint if exists notes_body_check,
  add constraint notes_body_check check (char_length(body) <= 20000),
  add column if not exists title text not null default '',
  add column if not exists category text not null default 'Szabad jegyzet',
  add column if not exists callout text not null default '',
  add column if not exists checklist jsonb not null default '[]'::jsonb,
  add column if not exists canvas_data jsonb not null default '{"preset":"blank","strokes":[],"stickies":[],"arrows":[]}'::jsonb;
alter table public.notes
  drop constraint if exists notes_category_check,
  add constraint notes_category_check check (category in ('Állapotfelmérés', 'Kezelési jegyzet', 'Kontroll', 'Szabad jegyzet')),
  drop constraint if exists notes_canvas_size_check,
  add constraint notes_canvas_size_check check (pg_column_size(canvas_data) <= 524288),
  drop constraint if exists notes_checklist_array_check,
  add constraint notes_checklist_array_check check (jsonb_typeof(checklist) = 'array');
alter table public.notes
  add column if not exists vas_score integer null,
  add column if not exists rom_note text not null default '';
alter table public.notes
  drop constraint if exists notes_vas_score_check,
  add constraint notes_vas_score_check check (vas_score is null or vas_score between 0 and 10),
  drop constraint if exists notes_rom_note_check,
  add constraint notes_rom_note_check check (char_length(rom_note) <= 500);
create index if not exists notes_user_patient_date_idx on public.notes (user_id, patient_id, note_date desc);

-- -----------------------------------------------------------------------------
-- events: therapy appointments / sessions
-- -----------------------------------------------------------------------------
create table if not exists public.events (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id               text not null check (char_length(id) between 1 and 100),
  patient_id       text,
  event_type       text not null check (event_type in ('Kezelés', 'Felmérés', 'Kontroll', 'Egyéb')),
  title            text not null check (char_length(btrim(title)) between 1 and 500),
  starts_at        timestamptz not null,
  duration_minutes smallint not null default 45 check (duration_minutes between 1 and 1440),
  notes            text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, patient_id) references public.patients (user_id, id) on delete cascade
);
alter table public.events alter column patient_id drop not null;
create index if not exists events_user_starts_idx on public.events (user_id, starts_at);
create index if not exists events_user_patient_idx on public.events (user_id, patient_id);

-- -----------------------------------------------------------------------------
-- updated_at triggers for tables whose timestamp is not managed by the client
-- -----------------------------------------------------------------------------
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists exercises_set_updated_at on public.exercises;
create trigger exercises_set_updated_at before update on public.exercises
  for each row execute function public.set_updated_at();
drop trigger if exists plans_set_updated_at on public.plans;
create trigger plans_set_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Row Level Security: users can only access their own rows
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'patients', 'exercises', 'plans', 'notes', 'events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);

    -- No access at all for anonymous (signed-out) requests.
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    execute format('drop policy if exists "%s_select_own" on public.%I', t, t);
    execute format('create policy "%s_select_own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t, t);

    execute format('drop policy if exists "%s_insert_own" on public.%I', t, t);
    execute format('create policy "%s_insert_own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t, t);

    execute format('drop policy if exists "%s_update_own" on public.%I', t, t);
    execute format('create policy "%s_update_own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t, t);

    execute format('drop policy if exists "%s_delete_own" on public.%I', t, t);
    execute format('create policy "%s_delete_own" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t, t);
  end loop;
end;
$$;

commit;
