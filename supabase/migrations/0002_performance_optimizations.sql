-- ============================================================================
-- PHIMHAY — Migration 0002: Tối ưu hóa truy vấn cộng đồng 1-RTT & Chỉ mục phủ
-- HƯỚNG DẪN: Trong Supabase SQL Editor, nhấn Ctrl+A -> Delete xóa trắng ô soạn thảo
-- rồi dán toàn bộ nội dung tệp này vào và bấm Run (không bôi đen một phần).
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. ĐẢM BẢO BẢNG NỀN & RLS ĐẦY ĐỦ (An toàn 100% dù chạy trước hay sau 0001)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  favorite_genres text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_public" on public.profiles;
create policy "profiles_select_public"
  on public.profiles for select
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create table if not exists public.watch_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  episode_index integer not null check (episode_index >= 0),
  name text not null default '',
  origin_name text,
  thumb_url text,
  poster_url text,
  episode_name text,
  server_index integer,
  position_seconds real not null default 0 check (position_seconds >= 0),
  duration_seconds real check (duration_seconds is null or duration_seconds >= 0),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, slug, episode_index)
);

alter table public.watch_progress enable row level security;

drop policy if exists "watch_progress_own_all" on public.watch_progress;
create policy "watch_progress_own_all"
  on public.watch_progress for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.collections enable row level security;

drop policy if exists "collections_select_own_or_public" on public.collections;
create policy "collections_select_own_or_public"
  on public.collections for select
  using (is_public = true or (select auth.uid()) = user_id);

drop policy if exists "collections_insert_own" on public.collections;
create policy "collections_insert_own"
  on public.collections for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "collections_update_own" on public.collections;
create policy "collections_update_own"
  on public.collections for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "collections_delete_own" on public.collections;
create policy "collections_delete_own"
  on public.collections for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.collection_items (
  collection_id uuid not null references public.collections(id) on delete cascade,
  slug text not null,
  movie_snapshot jsonb not null default '{}'::jsonb,
  note text check (note is null or char_length(note) <= 240),
  added_at timestamptz not null default now(),
  primary key (collection_id, slug)
);

alter table public.collection_items enable row level security;

drop policy if exists "collection_items_select_visible" on public.collection_items;
create policy "collection_items_select_visible"
  on public.collection_items for select
  using (
    exists (
      select 1
      from public.collections c
      where c.id = collection_items.collection_id
        and (c.is_public = true or c.user_id = (select auth.uid()))
    )
  );

drop policy if exists "collection_items_write_owner" on public.collection_items;
create policy "collection_items_write_owner"
  on public.collection_items for all
  to authenticated
  using (
    exists (
      select 1
      from public.collections c
      where c.id = collection_items.collection_id
        and c.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.collections c
      where c.id = collection_items.collection_id
        and c.user_id = (select auth.uid())
    )
  );

create table if not exists public.movie_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  movie_slug text not null,
  movie_name text not null default '',
  episode_label text check (episode_label is null or char_length(episode_label) <= 40),
  rating smallint check (rating is null or (rating >= 1 and rating <= 10)),
  content text not null check (char_length(trim(content)) between 2 and 1500),
  is_spoiler boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.movie_reviews enable row level security;

drop policy if exists "movie_reviews_select_public" on public.movie_reviews;
create policy "movie_reviews_select_public"
  on public.movie_reviews for select
  using (true);

drop policy if exists "movie_reviews_insert_own" on public.movie_reviews;
create policy "movie_reviews_insert_own"
  on public.movie_reviews for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "movie_reviews_update_own" on public.movie_reviews;
create policy "movie_reviews_update_own"
  on public.movie_reviews for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "movie_reviews_delete_own" on public.movie_reviews;
create policy "movie_reviews_delete_own"
  on public.movie_reviews for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 1. CHỈ MỤC TỐI ƯU HIỆU NĂNG (KHÔNG TRÙNG LẶP VỚI 0001)
-- ----------------------------------------------------------------------------
create index if not exists idx_collection_items_added
  on public.collection_items (collection_id, added_at desc);

create index if not exists idx_movie_reviews_slug_created
  on public.movie_reviews (movie_slug, created_at desc);

create index if not exists idx_movie_reviews_slug_rating
  on public.movie_reviews (movie_slug, rating)
  where rating is not null and rating > 0;

create index if not exists idx_watch_progress_user_slug
  on public.watch_progress (user_id, slug);

-- ----------------------------------------------------------------------------
-- 2. HÀM RPC 1-RTT GỘP THỐNG KÊ ĐIỂM SỐ + BÌNH LUẬN + HỒ SƠ TÁC GIẢ
-- ----------------------------------------------------------------------------
create or replace function public.get_movie_reviews_bundle(
  p_movie_slug text,
  p_limit integer default 60
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with stats_cte as (
    select
      coalesce(round(avg(rating) filter (where rating is not null and rating > 0)::numeric, 1), 0)::float8 as average_rating,
      count(*) filter (where rating is not null and rating > 0)::int as rating_count,
      count(*)::int as review_count
    from public.movie_reviews
    where movie_slug = p_movie_slug
  ),
  recent_reviews as (
    select
      r.id,
      r.user_id,
      r.movie_slug,
      r.movie_name,
      r.episode_label,
      r.rating,
      r.content,
      r.is_spoiler,
      r.created_at,
      r.updated_at,
      jsonb_build_object(
        'display_name', coalesce(nullif(trim(p.display_name), ''), 'Thành viên PHIMHAY'),
        'avatar_url', p.avatar_url
      ) as author
    from public.movie_reviews r
    left join public.profiles p on p.id = r.user_id
    where r.movie_slug = p_movie_slug
    order by r.created_at desc
    limit greatest(1, least(p_limit, 100))
  )
  select jsonb_build_object(
    'stats', (select row_to_json(stats_cte) from stats_cte),
    'reviews', coalesce((select jsonb_agg(row_to_json(recent_reviews)) from recent_reviews), '[]'::jsonb)
  );
$$;

grant execute on function public.get_movie_reviews_bundle(text, integer) to anon, authenticated;
