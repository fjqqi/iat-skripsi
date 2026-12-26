-- =============================================================================
-- IAT Skripsi — Supabase Database Schema & Row Level Security (RLS)
-- =============================================================================
-- Run this entire script in the Supabase SQL Editor (Dashboard -> SQL Editor).
-- Safe to re-run: tables, policies, bucket, and seed data use IF NOT EXISTS /
-- DROP POLICY IF EXISTS guards.
-- =============================================================================

-- Enable pgcrypto for gen_random_uuid() (usually already enabled on Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tests (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title             text NOT NULL,
  target_a_label    text NOT NULL DEFAULT 'Jokowi',
  target_b_label    text NOT NULL DEFAULT 'Prabowo',
  attr_a_label      text NOT NULL DEFAULT 'Positif',
  attr_b_label      text NOT NULL DEFAULT 'Negatif',
  consent_text      text NOT NULL DEFAULT '',
  instructions_text text NOT NULL DEFAULT '',
  test_mode         text NOT NULL DEFAULT 'standard'
                      CHECK (test_mode IN ('standard', 'demo')),
  is_active         boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stimuli (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id    uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  category   text NOT NULL
               CHECK (category IN ('target_a', 'target_b', 'attr_a', 'attr_b')),
  type       text NOT NULL
               CHECK (type IN ('text', 'image')),
  content    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.results (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id      uuid NOT NULL REFERENCES public.tests(id) ON DELETE CASCADE,
  demographics jsonb NOT NULL DEFAULT '{}'::jsonb,
  block_order  text NOT NULL
                 CHECK (block_order IN ('congruent_first', 'incongruent_first')),
  d_score      numeric,
  is_valid     boolean NOT NULL DEFAULT true,
  trials       jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Ensure columns exist if tables were previously created with an older schema
ALTER TABLE public.tests
  ADD COLUMN IF NOT EXISTS target_a_label    text NOT NULL DEFAULT 'Jokowi',
  ADD COLUMN IF NOT EXISTS target_b_label    text NOT NULL DEFAULT 'Prabowo',
  ADD COLUMN IF NOT EXISTS attr_a_label      text NOT NULL DEFAULT 'Positif',
  ADD COLUMN IF NOT EXISTS attr_b_label      text NOT NULL DEFAULT 'Negatif',
  ADD COLUMN IF NOT EXISTS consent_text      text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS instructions_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS test_mode         text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS is_active         boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_at        timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at        timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.stimuli
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.results
  ADD COLUMN IF NOT EXISTS demographics jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS d_score      numeric,
  ADD COLUMN IF NOT EXISTS is_valid     boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS trials       jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_at   timestamptz NOT NULL DEFAULT now();

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_stimuli_test_id
  ON public.stimuli(test_id);
CREATE INDEX IF NOT EXISTS idx_stimuli_test_category
  ON public.stimuli(test_id, category);
CREATE INDEX IF NOT EXISTS idx_results_test_id
  ON public.results(test_id);
CREATE INDEX IF NOT EXISTS idx_results_created_at
  ON public.results(created_at DESC);

-- Auto-update updated_at on tests
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tests_updated_at ON public.tests;
CREATE TRIGGER trg_tests_updated_at
  BEFORE UPDATE ON public.tests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------

ALTER TABLE public.tests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stimuli ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;

-- tests: Public SELECT; Authenticated ALL
DROP POLICY IF EXISTS "tests_public_select" ON public.tests;
CREATE POLICY "tests_public_select"
  ON public.tests
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "tests_authenticated_all" ON public.tests;
CREATE POLICY "tests_authenticated_all"
  ON public.tests
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- stimuli: Public SELECT; Authenticated ALL
DROP POLICY IF EXISTS "stimuli_public_select" ON public.stimuli;
CREATE POLICY "stimuli_public_select"
  ON public.stimuli
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "stimuli_authenticated_all" ON public.stimuli;
CREATE POLICY "stimuli_authenticated_all"
  ON public.stimuli
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- results: Public INSERT; Authenticated SELECT & DELETE (for clearing demo/pilot runs)
DROP POLICY IF EXISTS "results_public_insert" ON public.results;
CREATE POLICY "results_public_insert"
  ON public.results
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "results_authenticated_select" ON public.results;
CREATE POLICY "results_authenticated_select"
  ON public.results
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "results_authenticated_delete" ON public.results;
CREATE POLICY "results_authenticated_delete"
  ON public.results
  FOR DELETE
  TO authenticated
  USING (true);

-- -----------------------------------------------------------------------------
-- 3. SUPABASE STORAGE BUCKET: stimuli-images
-- -----------------------------------------------------------------------------
-- Creates the public bucket if it doesn't exist and sets RLS policies so
-- participants can view images and authenticated admins can upload/delete them.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'stimuli-images',
  'stimuli-images',
  true,
  5242880, -- 5 MB max per image
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "stimuli_images_public_read" ON storage.objects;
CREATE POLICY "stimuli_images_public_read"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'stimuli-images');

DROP POLICY IF EXISTS "stimuli_images_auth_insert" ON storage.objects;
CREATE POLICY "stimuli_images_auth_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'stimuli-images');

DROP POLICY IF EXISTS "stimuli_images_auth_update" ON storage.objects;
CREATE POLICY "stimuli_images_auth_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'stimuli-images')
  WITH CHECK (bucket_id = 'stimuli-images');

DROP POLICY IF EXISTS "stimuli_images_auth_delete" ON storage.objects;
CREATE POLICY "stimuli_images_auth_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'stimuli-images');

-- -----------------------------------------------------------------------------
-- 4. SEED DEFAULT TEST & STIMULI (Only if tests table is empty)
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  v_test_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tests) THEN
    INSERT INTO public.tests (
      title,
      target_a_label,
      target_b_label,
      attr_a_label,
      attr_b_label,
      consent_text,
      instructions_text,
      test_mode,
      is_active
    ) VALUES (
      'Implicit Association Test (IAT) — Sikap Implisit Politik',
      'Jokowi',
      'Prabowo',
      'Positif',
      'Negatif',
      E'Anda diundang untuk berpartisipasi dalam penelitian skripsi psikologi mengenai sikap implisit menggunakan metode Implicit Association Test (IAT).\n\n1. Partisipasi bersifat sukarela. Anda dapat menghentikan tes kapan saja sebelum selesai tanpa konsekuensi apa pun.\n2. Tes ini membutuhkan waktu sekitar 5–7 menit. Anda akan diminta mengkategorikan kata atau gambar secepat dan seakurat mungkin.\n3. Kerahasiaan data terjamin. Tidak ada nama, email, atau identitas pribadi yang dikumpulkan. Data demografis bersifat opsional dan hanya digunakan untuk analisis agregat akademik.\n4. Hasil skor yang ditampilkan di akhir tes bersifat indikatif untuk kepentingan penelitian dan bukan merupakan evaluasi klinis ataupun penilaian moral.\n\nDengan mencentang kotak persetujuan di bawah ini, Anda menyatakan telah membaca informasi di atas dan bersedia berpartisipasi secara sukarela.',
      E'Letakkan jari telunjuk kiri Anda pada tombol E (Kiri) dan jari telunjuk kanan pada tombol I (Kanan). Di layar ponsel, Anda dapat langsung mengetuk tombol besar di sisi kiri atau kanan bawah.\n\n• Kategorikan setiap kata atau gambar yang muncul di tengah layar secepat dan seakurat mungkin.\n• Jika jawaban Anda salah, tanda X merah akan muncul. Segera tekan tombol yang benar untuk melanjutkan.\n• Pastikan Anda berada di tempat yang tenang dan fokus hingga seluruh 7 blok selesai.',
      'standard',
      true
    )
    RETURNING id INTO v_test_id;

    INSERT INTO public.stimuli (test_id, category, type, content) VALUES
      -- Target A (default: Jokowi)
      (v_test_id, 'target_a', 'text', 'Joko Widodo'),
      (v_test_id, 'target_a', 'text', 'Jokowi'),
      (v_test_id, 'target_a', 'text', 'Solo'),
      (v_test_id, 'target_a', 'text', 'Wali Kota Solo'),
      (v_test_id, 'target_a', 'text', 'Presiden ke-7'),
      (v_test_id, 'target_a', 'text', 'Kabinet Kerja'),

      -- Target B (default: Prabowo)
      (v_test_id, 'target_b', 'text', 'Prabowo Subianto'),
      (v_test_id, 'target_b', 'text', 'Prabowo'),
      (v_test_id, 'target_b', 'text', 'Hambalang'),
      (v_test_id, 'target_b', 'text', 'Danjen Kopassus'),
      (v_test_id, 'target_b', 'text', 'Presiden ke-8'),
      (v_test_id, 'target_b', 'text', 'Menteri Pertahanan'),

      -- Attribute A (default: Positif)
      (v_test_id, 'attr_a', 'text', 'Bahagia'),
      (v_test_id, 'attr_a', 'text', 'Cemerlang'),
      (v_test_id, 'attr_a', 'text', 'Luar Biasa'),
      (v_test_id, 'attr_a', 'text', 'Damai'),
      (v_test_id, 'attr_a', 'text', 'Jujur'),
      (v_test_id, 'attr_a', 'text', 'Mengagumkan'),

      -- Attribute B (default: Negatif)
      (v_test_id, 'attr_b', 'text', 'Buruk'),
      (v_test_id, 'attr_b', 'text', 'Mengerikan'),
      (v_test_id, 'attr_b', 'text', 'Gagal'),
      (v_test_id, 'attr_b', 'text', 'Benci'),
      (v_test_id, 'attr_b', 'text', 'Menyakitkan'),
      (v_test_id, 'attr_b', 'text', 'Mengecewakan');
  END IF;
END $$;
