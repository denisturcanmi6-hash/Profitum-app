-- Profitum row-level security for the anon key in index.html.
--
-- This file is NOT applied by GitHub Pages. After the Supabase project is
-- restored, review it and run it in the Supabase SQL editor.
--
-- The Mini App talks to Postgres with the anon key only. Without these
-- rules, anyone who can open the page can read and change rows.
--
-- After this script:
--   * anon and authenticated may read tasks and insert a task
--     (that is how the public marketplace posts a job today)
--   * anon and authenticated may not update or delete tasks, so the
--     in-app "make VIP" and "delete" actions fail closed
--   * anon and authenticated may not read or write profiles, so phone
--     numbers are not public and a visitor cannot overwrite someone else's
--     telegram_id
--
-- Granting VIP or deleting a task needs a server path that checks the
-- Telegram user and uses the service role (an Edge Function is the usual
-- place). Do not put the service role key in index.html.
--
-- Public insert is still open to spam. A stricter next step is to insert
-- tasks only from that Edge Function after it verifies Telegram initData.

alter table public.tasks enable row level security;

drop policy if exists tasks_select_public on public.tasks;
create policy tasks_select_public
    on public.tasks
    for select
    to anon, authenticated
    using (true);

drop policy if exists tasks_insert_public on public.tasks;
create policy tasks_insert_public
    on public.tasks
    for insert
    to anon, authenticated
    with check (true);

revoke update, delete on table public.tasks from anon, authenticated;
grant select, insert on table public.tasks to anon, authenticated;

-- profiles may be missing on a fresh project. Skip it rather than aborting
-- the task policies above.
do $$
begin
    if to_regclass('public.profiles') is not null then
        execute 'alter table public.profiles enable row level security';
        execute 'revoke all on table public.profiles from anon, authenticated';
    end if;
end $$;
