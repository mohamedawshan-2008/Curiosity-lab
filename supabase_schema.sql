-- Curiosity Lab v1.3.0 community platform schema.
-- Run once in Supabase SQL Editor. The application uses the service-role key
-- only on the server; never put it in client-side code or public repositories.

create extension if not exists pgcrypto;

create table if not exists public.community_submissions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author_name text not null,
  description text not null,
  category text not null default 'Other',
  source_url text,
  licence_status text not null,
  external_url text,
  file_path text,
  uploader_email text not null,
  status text not null default 'pending' check (status in ('pending','published','rejected','unpublished')),
  owner_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.community_ratings (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.community_submissions(id) on delete cascade,
  voter_token text not null,
  rating integer not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  unique (submission_id, voter_token)
);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.community_submissions(id) on delete cascade,
  comment_text text not null,
  display_name text not null,
  commenter_email text not null,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.site_feedback (
  id uuid primary key default gen_random_uuid(),
  rating integer not null check (rating between 1 and 5),
  topic text not null,
  message text not null,
  contact_email text,
  status text not null default 'new' check (status in ('new','reviewed')),
  created_at timestamptz not null default now()
);

-- Lock tables down. All reads/writes are performed by the trusted Streamlit
-- server using the Supabase service-role key. No anon/authenticated table policy
-- is intentionally granted here.
alter table public.community_submissions enable row level security;
alter table public.community_ratings enable row level security;
alter table public.community_comments enable row level security;
alter table public.site_feedback enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('community-submissions', 'community-submissions', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;


-- Persistent owner-managed Curiosity Lab content.
-- The server accesses this table using the Supabase service-role key only.
CREATE TABLE IF NOT EXISTS public.app_content (
    content_key TEXT PRIMARY KEY,
    content_value JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_content FROM anon;
REVOKE ALL ON TABLE public.app_content FROM authenticated;

-- Private storage for owner-uploaded anatomy illustrations and study files.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('owner-assets', 'owner-assets', false, 52428800)
ON CONFLICT (id) DO UPDATE
SET public = false, file_size_limit = 52428800;
