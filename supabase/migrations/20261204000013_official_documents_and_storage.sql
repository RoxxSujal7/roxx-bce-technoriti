-- Official notices, brochures, circulars & rulebooks table + public Supabase Storage bucket

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'official-documents',
  'official-documents',
  true,
  26214400,
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Public can read official-documents bucket'
  ) THEN
    CREATE POLICY "Public can read official-documents bucket"
      ON storage.objects
      FOR SELECT
      TO anon, authenticated
      USING (bucket_id = 'official-documents');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.official_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 160),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1200),
  category TEXT NOT NULL DEFAULT 'Notice'
    CHECK (category IN ('Notice', 'Circular', 'Brochure', 'Rulebook', 'Schedule', 'Result', 'Other')),
  storage_path TEXT,
  file_url TEXT,
  file_name TEXT,
  format_label TEXT,
  mime_type TEXT,
  size_bytes BIGINT CHECK (size_bytes IS NULL OR (size_bytes >= 0 AND size_bytes <= 26214400)),
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploader_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_official_documents_active_list
  ON public.official_documents (is_active, is_pinned DESC, created_at DESC);

ALTER TABLE public.official_documents ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.official_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.official_documents TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.official_documents TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'official_documents'
      AND policyname = 'Public can view active official documents'
  ) THEN
    CREATE POLICY "Public can view active official documents"
      ON public.official_documents
      FOR SELECT
      TO anon, authenticated
      USING (is_active = true);
  END IF;
END
$$;
