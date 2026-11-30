-- ============================================================================
-- PHIMHAY — Migration 0001: Auth, Hồ sơ, Đồng bộ Cá nhân, Bộ sưu tập & Đánh giá
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor (Idempotent)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. BẢNG HỒ SƠ NGƯỜI DÙNG (1-1 với auth.users)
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

-- ----------------------------------------------------------------------------
-- 2. BẢNG TÙY CHỌN TRÌNH PHÁT & LỊCH SỬ TÌM KIẾM
-- ----------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  auto_next boolean not null default true,
  lights_off boolean not null default false,
  preferred_lang text check (
    preferred_lang is null or preferred_lang in ('vietsub', 'thuyet-minh', 'long-tieng')
  ),
  recent_searches text[] not null default '{}',
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

drop policy if exists "user_preferences_own_all" on public.user_preferences;
create policy "user_preferences_own_all"
  on public.user_preferences for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 3. BẢNG TIẾN ĐỘ XEM PHIM (Không giới hạn số lượng trên đám mây)
-- ----------------------------------------------------------------------------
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

create index if not exists idx_watch_progress_user_updated
  on public.watch_progress (user_id, updated_at desc);

alter table public.watch_progress enable row level security;

drop policy if exists "watch_progress_own_all" on public.watch_progress;
create policy "watch_progress_own_all"
  on public.watch_progress for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 4. BẢNG PHIM ĐÃ LƯU & THEO DÕI TẬP MỚI
-- ----------------------------------------------------------------------------
create table if not exists public.saved_movies (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  movie_snapshot jsonb not null default '{}'::jsonb,
  last_known_episode text,
  added_at timestamptz not null default now(),
  primary key (user_id, slug)
);

create index if not exists idx_saved_movies_user_added
  on public.saved_movies (user_id, added_at desc);

alter table public.saved_movies enable row level security;

drop policy if exists "saved_movies_own_all" on public.saved_movies;
create policy "saved_movies_own_all"
  on public.saved_movies for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 5. BẢNG LƯỢT YÊU THÍCH PHIM
-- ----------------------------------------------------------------------------
create table if not exists public.movie_likes (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null,
  liked boolean not null default true,
  movie_snapshot jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, slug)
);

create index if not exists idx_movie_likes_user_updated
  on public.movie_likes (user_id, updated_at desc);

alter table public.movie_likes enable row level security;

drop policy if exists "movie_likes_own_all" on public.movie_likes;
create policy "movie_likes_own_all"
  on public.movie_likes for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ----------------------------------------------------------------------------
-- 6. BẢNG BỘ SƯU TẬP CÁ NHÂN (PLAYLISTS) & PHIM TRONG BỘ SƯU TẬP
-- ----------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_collections_user_updated
  on public.collections (user_id, updated_at desc);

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

create index if not exists idx_collection_items_added
  on public.collection_items (collection_id, added_at desc);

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

-- ----------------------------------------------------------------------------
-- 7. BẢNG ĐÁNH GIÁ SAO (1-10) & BÌNH LUẬN PHIM / TẬP PHIM (CÓ CỜ SPOILER)
-- ----------------------------------------------------------------------------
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

create index if not exists idx_movie_reviews_slug_created
  on public.movie_reviews (movie_slug, created_at desc);

create index if not exists idx_movie_reviews_user_created
  on public.movie_reviews (user_id, created_at desc);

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
-- 8. TRIGGER TỰ TẠO PROFILE & PREFERENCES KHI ĐĂNG KÝ MỚI
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_display_name text;
  v_avatar_url text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'thanh-vien'), '@', 1)
  );

  v_avatar_url := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, left(v_display_name, 60), v_avatar_url)
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 9. HÀM RPC THỐNG KÊ ĐIỂM CỘNG ĐỒNG & TỰ XÓA TÀI KHOẢN CHÍNH CHỦ
-- ----------------------------------------------------------------------------
create or replace function public.get_movie_rating_stats(p_slug text)
returns table (
  average_rating numeric(4, 1),
  rating_count bigint,
  review_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(round(avg(r.rating)::numeric, 1), 0.0) as average_rating,
    count(r.rating) as rating_count,
    count(*) as review_count
  from public.movie_reviews r
  where r.movie_slug = p_slug;
$$;

-- Cho phép người dùng đang đăng nhập tự xóa vĩnh viễn tài khoản của chính mình
-- mà không cần lộ SUPABASE_SECRET_KEY trên máy chủ web.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Chưa xác thực người dùng';
  end if;

  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ----------------------------------------------------------------------------
-- 10. STORAGE BUCKET AVATARS & RLS CHO ẢNH ĐẠI DIỆN
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
