-- =============================================================================
-- FlashGen database schema (Supabase / PostgreSQL 15+)
--
-- Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- It is idempotent: re-running it updates functions/views without losing data.
--
-- Access model:
--   * Users are Supabase Auth users (the built-in `auth.users` table). Each
--     deck belongs to one user; flashcards and study progress belong to a
--     deck, so they are owned through it.
--   * The browser never talks to the database. The FastAPI backend verifies
--     the user's access token and scopes every query to that user's id.
--   * Row Level Security is ENABLED on every table with NO policies, so the
--     public `anon` / `authenticated` keys can read or write nothing. The
--     backend's service-role key bypasses RLS.
--
-- Upgrading from the earlier single-user schema: decks created before
-- `user_id` existed have no owner and are invisible to everyone. Assign them
-- with:  update public.decks set user_id = '<auth user id>' where user_id is null;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table if not exists public.decks (
    id           uuid primary key default gen_random_uuid(),
    user_id      uuid references auth.users (id) on delete cascade,
    title        text not null check (char_length(btrim(title)) between 1 and 120),
    subject      text not null check (char_length(btrim(subject)) between 1 and 60),
    description  text check (description is null or char_length(description) <= 1000),
    -- Generation settings the deck was created with (shown in the UI).
    difficulty   text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
    card_type    text not null default 'mixed' check (card_type in ('qa', 'definitions', 'mixed')),
    -- Maintained automatically by the trg_flashcards_count trigger below.
    total_cards  integer not null default 0 check (total_cards >= 0),
    -- Completed study sessions, incremented by complete_study_session().
    session_count integer not null default 0 check (session_count >= 0),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now()
);

create table if not exists public.flashcards (
    id          uuid primary key default gen_random_uuid(),
    deck_id     uuid not null references public.decks (id) on delete cascade,
    question    text not null check (char_length(btrim(question)) between 1 and 1000),
    answer      text not null check (char_length(btrim(answer)) between 1 and 3000),
    difficulty  text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
    topic       text not null default '' check (char_length(topic) <= 120),
    -- PDF page the card's answer comes from; null for pasted text and TXT files.
    source_page integer check (source_page between 1 and 100000),
    -- Display order inside the deck. Filled automatically when omitted.
    position    integer,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create table if not exists public.study_progress (
    id            uuid primary key default gen_random_uuid(),
    flashcard_id  uuid not null references public.flashcards (id) on delete cascade,
    status        text not null check (status in ('known', 'needs_practice')),
    reviewed_at   timestamptz not null default now()
);

-- Columns added after the first release (no-ops on a fresh database).
alter table public.decks add column if not exists user_id uuid references auth.users (id) on delete cascade;
alter table public.decks add column if not exists session_count integer not null default 0 check (session_count >= 0);
alter table public.flashcards add column if not exists source_page integer check (source_page between 1 and 100000);

-- -----------------------------------------------------------------------------
-- Indexes
-- -----------------------------------------------------------------------------

create index if not exists idx_decks_created_at        on public.decks (created_at desc);
create index if not exists idx_decks_user_created      on public.decks (user_id, created_at desc);
create index if not exists idx_decks_subject           on public.decks (subject);
create index if not exists idx_flashcards_deck_order   on public.flashcards (deck_id, position);
-- Latest review per card is the hot path for progress queries.
create index if not exists idx_progress_card_latest    on public.study_progress (flashcard_id, reviewed_at desc);
create index if not exists idx_progress_reviewed_at    on public.study_progress (reviewed_at desc);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------

-- Keep updated_at current on every update.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists trg_decks_updated_at on public.decks;
create trigger trg_decks_updated_at
    before update on public.decks
    for each row execute function public.set_updated_at();

drop trigger if exists trg_flashcards_updated_at on public.flashcards;
create trigger trg_flashcards_updated_at
    before update on public.flashcards
    for each row execute function public.set_updated_at();

-- Append new cards to the end of their deck when no position is given.
create or replace function public.set_flashcard_position()
returns trigger language plpgsql as $$
begin
    if new.position is null then
        select coalesce(max(position), -1) + 1 into new.position
        from public.flashcards where deck_id = new.deck_id;
    end if;
    return new;
end;
$$;

drop trigger if exists trg_flashcards_position on public.flashcards;
create trigger trg_flashcards_position
    before insert on public.flashcards
    for each row execute function public.set_flashcard_position();

-- Keep decks.total_cards in sync with the flashcards table.
create or replace function public.sync_deck_total_cards()
returns trigger language plpgsql as $$
begin
    if tg_op in ('INSERT', 'UPDATE') then
        update public.decks
           set total_cards = (select count(*) from public.flashcards where deck_id = new.deck_id)
         where id = new.deck_id;
    end if;
    if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.deck_id <> new.deck_id) then
        update public.decks
           set total_cards = (select count(*) from public.flashcards where deck_id = old.deck_id)
         where id = old.deck_id;
    end if;
    return null;
end;
$$;

drop trigger if exists trg_flashcards_count on public.flashcards;
create trigger trg_flashcards_count
    after insert or delete or update of deck_id on public.flashcards
    for each row execute function public.sync_deck_total_cards();

-- -----------------------------------------------------------------------------
-- Views
-- -----------------------------------------------------------------------------

-- deck_summaries selects d.*, so it is rebuilt whenever decks gains a column.
drop view if exists public.deck_summaries;

-- The most recent study status of every reviewed card.
create or replace view public.latest_card_status
with (security_invoker = true) as
select distinct on (sp.flashcard_id)
       sp.flashcard_id,
       f.deck_id,
       sp.status,
       sp.reviewed_at
  from public.study_progress sp
  join public.flashcards f on f.id = sp.flashcard_id
 order by sp.flashcard_id, sp.reviewed_at desc;

-- Decks with their study progress, used by the deck list and dashboard.
create or replace view public.deck_summaries
with (security_invoker = true) as
select d.*,
       coalesce(s.known_count, 0)          as known_count,
       coalesce(s.needs_practice_count, 0) as needs_practice_count,
       coalesce(r.review_count, 0)         as review_count,
       r.last_studied_at
  from public.decks d
  left join (
        select deck_id,
               count(*) filter (where status = 'known')          as known_count,
               count(*) filter (where status = 'needs_practice') as needs_practice_count
          from public.latest_card_status
         group by deck_id
  ) s on s.deck_id = d.id
  left join (
        select f.deck_id,
               count(*)            as review_count,
               max(sp.reviewed_at) as last_studied_at
          from public.study_progress sp
          join public.flashcards f on f.id = sp.flashcard_id
         group by f.deck_id
  ) r on r.deck_id = d.id;

-- -----------------------------------------------------------------------------
-- RPC functions (called by the backend through PostgREST)
-- -----------------------------------------------------------------------------

-- Signatures from the single-user schema, replaced by the user-scoped ones below.
drop function if exists public.create_deck_with_flashcards(jsonb, jsonb);
drop function if exists public.get_progress_summary();

-- Create a deck and its cards in a single transaction.
create or replace function public.create_deck_with_flashcards(p_user_id uuid, p_deck jsonb, p_flashcards jsonb)
returns uuid language plpgsql as $$
declare
    v_deck_id uuid;
begin
    insert into public.decks (user_id, title, subject, description, difficulty, card_type)
    values (
        p_user_id,
        btrim(p_deck ->> 'title'),
        btrim(p_deck ->> 'subject'),
        nullif(btrim(coalesce(p_deck ->> 'description', '')), ''),
        coalesce(p_deck ->> 'difficulty', 'medium'),
        coalesce(p_deck ->> 'card_type', 'mixed')
    )
    returning id into v_deck_id;

    insert into public.flashcards (deck_id, question, answer, difficulty, topic, source_page, position)
    select v_deck_id,
           btrim(card ->> 'question'),
           btrim(card ->> 'answer'),
           coalesce(card ->> 'difficulty', 'medium'),
           coalesce(btrim(card ->> 'topic'), ''),
           (card ->> 'source_page')::integer,
           (ordinality - 1)::integer
      from jsonb_array_elements(coalesce(p_flashcards, '[]'::jsonb)) with ordinality as t(card, ordinality);

    return v_deck_id;
end;
$$;

-- Replace a deck's cards with an edited list, in one transaction.
-- Cards with the id of an existing card in this deck are updated (keeping
-- their study progress); cards without one are added; cards left out are
-- deleted. List order becomes the display order. Raises P0002 if the deck
-- does not exist or belongs to someone else.
create or replace function public.replace_deck_flashcards(p_user_id uuid, p_deck_id uuid, p_flashcards jsonb)
returns void language plpgsql as $$
begin
    perform 1 from public.decks where id = p_deck_id and user_id = p_user_id for update;
    if not found then
        raise exception 'deck not found' using errcode = 'P0002';
    end if;

    delete from public.flashcards f
     where f.deck_id = p_deck_id
       and not exists (
           select 1 from jsonb_array_elements(p_flashcards) card
            where nullif(card ->> 'id', '')::uuid = f.id
       );

    update public.flashcards f
       set question   = btrim(c.card ->> 'question'),
           answer     = btrim(c.card ->> 'answer'),
           difficulty = coalesce(c.card ->> 'difficulty', 'medium'),
           topic      = coalesce(btrim(c.card ->> 'topic'), ''),
           source_page = (c.card ->> 'source_page')::integer,
           position   = (c.ordinality - 1)::integer
      from jsonb_array_elements(p_flashcards) with ordinality as c(card, ordinality)
     where f.deck_id = p_deck_id
       and f.id = nullif(c.card ->> 'id', '')::uuid;

    insert into public.flashcards (deck_id, question, answer, difficulty, topic, source_page, position)
    select p_deck_id,
           btrim(c.card ->> 'question'),
           btrim(c.card ->> 'answer'),
           coalesce(c.card ->> 'difficulty', 'medium'),
           coalesce(btrim(c.card ->> 'topic'), ''),
           (c.card ->> 'source_page')::integer,
           (c.ordinality - 1)::integer
      from jsonb_array_elements(p_flashcards) with ordinality as c(card, ordinality)
     where not exists (
           select 1 from public.flashcards f
            where f.deck_id = p_deck_id and f.id = nullif(c.card ->> 'id', '')::uuid
     );

    update public.decks set updated_at = now() where id = p_deck_id;
end;
$$;

-- Forget a deck's study history (its cards stay).
create or replace function public.reset_deck_progress(p_user_id uuid, p_deck_id uuid)
returns void language plpgsql as $$
begin
    perform 1 from public.decks where id = p_deck_id and user_id = p_user_id;
    if not found then
        raise exception 'deck not found' using errcode = 'P0002';
    end if;
    delete from public.study_progress sp
     using public.flashcards f
     where f.id = sp.flashcard_id and f.deck_id = p_deck_id;
end;
$$;

-- Count a finished study session; returns the new total.
create or replace function public.complete_study_session(p_user_id uuid, p_deck_id uuid)
returns integer language plpgsql as $$
declare
    v_count integer;
begin
    update public.decks
       set session_count = session_count + 1
     where id = p_deck_id and user_id = p_user_id
     returning session_count into v_count;
    if not found then
        raise exception 'deck not found' using errcode = 'P0002';
    end if;
    return v_count;
end;
$$;

-- Dashboard statistics for one user in one round trip.
create or replace function public.get_progress_summary(p_user_id uuid)
returns jsonb language sql stable as $$
    with my_decks as (select id from public.decks where user_id = p_user_id),
         my_cards as (select f.id from public.flashcards f join my_decks d on d.id = f.deck_id),
         my_latest as (select l.* from public.latest_card_status l join my_decks d on d.id = l.deck_id)
    select jsonb_build_object(
        'total_decks',      (select count(*) from my_decks),
        'total_flashcards', (select count(*) from my_cards),
        'total_reviews',    (select count(*) from public.study_progress sp join my_cards c on c.id = sp.flashcard_id),
        'cards_reviewed',   (select count(*) from my_latest),
        'known',            (select count(*) from my_latest where status = 'known'),
        'needs_practice',   (select count(*) from my_latest where status = 'needs_practice')
    );
$$;

-- -----------------------------------------------------------------------------
-- Security: only the service role (backend) may touch data.
-- -----------------------------------------------------------------------------

alter table public.decks          enable row level security;
alter table public.flashcards     enable row level security;
alter table public.study_progress enable row level security;

revoke all on public.latest_card_status, public.deck_summaries from anon, authenticated;

do $$
declare
    fn text;
begin
    foreach fn in array array[
        'public.create_deck_with_flashcards(uuid, jsonb, jsonb)',
        'public.replace_deck_flashcards(uuid, uuid, jsonb)',
        'public.reset_deck_progress(uuid, uuid)',
        'public.complete_study_session(uuid, uuid)',
        'public.get_progress_summary(uuid)'
    ] loop
        execute format('revoke execute on function %s from public, anon, authenticated', fn);
        execute format('grant execute on function %s to service_role', fn);
    end loop;
end;
$$;

-- Ask PostgREST to pick up the new schema immediately.
notify pgrst, 'reload schema';
