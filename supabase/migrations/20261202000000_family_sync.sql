-- Family sync for the Advent calendar.
--
-- Apply this file manually as the Supabase project owner, from the SQL editor
-- or with `supabase db push`. The application never runs migrations, creates
-- tables or creates users.
--
-- Scope: one private JSON snapshot per authenticated user. The snapshot only
-- contains per-day configuration (hints, hiding spot, manual unlock) and real
-- mission progress. It never contains the local PIN, camera/audio preferences,
-- album media, karaoke assets or demo/preview progress.

create table if not exists public.family_sync (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

comment on table public.family_sync is
  'One family Advent-calendar snapshot per authenticated user. Config + progress only.';

alter table public.family_sync enable row level security;
alter table public.family_sync force row level security;

-- Only authenticated sessions may read or write a row, and RLS still limits
-- them to their own auth.uid().
revoke all on table public.family_sync from anon;
grant select, insert, update, delete on table public.family_sync to authenticated;

drop policy if exists "family_sync_select_own" on public.family_sync;
create policy "family_sync_select_own"
  on public.family_sync
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "family_sync_insert_own" on public.family_sync;
create policy "family_sync_insert_own"
  on public.family_sync
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "family_sync_update_own" on public.family_sync;
create policy "family_sync_update_own"
  on public.family_sync
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "family_sync_delete_own" on public.family_sync;
create policy "family_sync_delete_own"
  on public.family_sync
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Atomic revision compare-and-set.
--
-- SECURITY INVOKER keeps the caller's RLS context: the function cannot bypass
-- policies. The row is locked with SELECT ... FOR UPDATE, so two devices cannot
-- apply the same expected revision at the same time. A mismatch raises SQLSTATE
-- 40001 (serialization_failure / revision_conflict); the client re-reads,
-- merges again and retries once.
create or replace function public.family_sync_apply(
  expected_revision bigint,
  next_snapshot jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  current_row public.family_sync%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if expected_revision is null or expected_revision < 0 then
    raise exception 'invalid_expected_revision' using errcode = '22023';
  end if;

  if next_snapshot is null or jsonb_typeof(next_snapshot) <> 'object' then
    raise exception 'invalid_snapshot' using errcode = '22023';
  end if;

  select *
    into current_row
    from public.family_sync
   where user_id = auth.uid()
   for update;

  if not found then
    if expected_revision <> 0 then
      raise exception 'revision_conflict' using errcode = '40001';
    end if;

    -- A concurrent first insert loses the primary-key race. The exception
    -- block creates a subtransaction, so the caller sees a normal conflict.
    begin
      insert into public.family_sync (user_id, snapshot, revision, updated_at)
      values (auth.uid(), next_snapshot, 1, now())
      returning * into current_row;
    exception
      when unique_violation then
        raise exception 'revision_conflict' using errcode = '40001';
    end;

    return jsonb_build_object(
      'revision', current_row.revision,
      'snapshot', current_row.snapshot,
      'updated_at', current_row.updated_at
    );
  end if;

  if current_row.revision <> expected_revision then
    raise exception 'revision_conflict' using errcode = '40001';
  end if;

  update public.family_sync
     set snapshot = next_snapshot,
         revision = current_row.revision + 1,
         updated_at = now()
   where user_id = auth.uid()
   returning * into current_row;

  return jsonb_build_object(
    'revision', current_row.revision,
    'snapshot', current_row.snapshot,
    'updated_at', current_row.updated_at
  );
end;
$$;

comment on function public.family_sync_apply(bigint, jsonb) is
  'Atomic revision compare-and-set for one user family sync row. SECURITY INVOKER, RLS enforced.';

revoke all on function public.family_sync_apply(bigint, jsonb) from public;
revoke all on function public.family_sync_apply(bigint, jsonb) from anon;
grant execute on function public.family_sync_apply(bigint, jsonb) to authenticated;
