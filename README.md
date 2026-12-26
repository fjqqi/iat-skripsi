# Aplikasi Web Implicit Association Test (IAT) — Skripsi Psikologi

Aplikasi web **Implicit Association Test (IAT)** siap produksi berbasis **Next.js (App Router, TypeScript, Tailwind CSS)** dan **Supabase (Auth, Postgres, Storage)** yang dirancang untuk penelitian skripsi psikologi (sikap implisit politik/etnis) dan dapat di-deploy gratis di **Vercel Free Tier**.

## Fitur Utama

- **`/` — Alur Tes Partisipan (Tanpa Login)**
  - Lembar *Informed Consent* (dapat diedit melalui Admin CMS) & formulir demografis anonim opsional (Usia, Jenis Kelamin, Domisili/Wilayah).
  - **Preload seluruh stimulus gambar** sebelum Blok 1 dimulai agar latensi jaringan tidak memengaruhi pengukuran waktu reaksi.
  - **Struktur 7-Blok IAT Standar** dengan **randomized counterbalancing** (`congruent_first` vs `incongruent_first`):
    - Blok 1 (20): Target A vs Target B (latihan)
    - Blok 2 (20): Atribut A vs Atribut B (latihan)
    - Blok 3 (20): Gabungan Latihan
    - Blok 4 (40): Gabungan Tes
    - Blok 5 (40): Latihan Target Terbalik
    - Blok 6 (20): Gabungan Latihan Terbalik
    - Blok 7 (40): Gabungan Tes Terbalik
  - **Pengukuran waktu presisi tinggi:** Menggunakan `performance.now()` yang disinkronkan dengan `requestAnimationFrame` tanpa panggilan API di antara percobaan.
  - **Desktop & Mobile:** Mendukung tombol keyboard `E` (Kiri) / `I` (Kanan) serta tombol sentuh besar di bagian bawah layar ponsel (tanpa *double-tap zoom* maupun seleksi teks).
  - **Built-in Error Penalty:** Jika jawaban salah, tanda **X merah** muncul sementara *timer* tetap berjalan hingga partisipan menekan tombol yang benar. `rt_ms` mencatat total latensi termasuk penalti kesalahan, dengan `error: true`.
  - **Satu kali simpan:** Skor D (Greenwald et al., 2003) dihitung di peramban, lalu satu permintaan `INSERT` dikirim ke tabel `results` Supabase. Di akhir tes tampil interpretasi berbahasa Indonesia lengkap dengan *gauge* visual `-2.0` hingga `+2.0`.

- **`/admin/login` — Login Admin**
  - Autentikasi Supabase (Email + Kata Sandi saja; pendaftaran publik dinonaktifkan).

- **`/admin` — Admin CMS (Route Terproteksi)**
  - Ubah judul penelitian, status aktif, teks *Informed Consent*, instruksi awal, dan label `target_a`, `target_b`, `attr_a`, `attr_b` (contoh default: *Jokowi*, *Prabowo*, *Positif*, *Negatif*).
  - Beralih antara mode **Standard IAT** (20/20/20/40/40/20/40 = 200 percobaan) dan **Quick Demo** (4/4/6/8/6/6/8 = 42 percobaan).
  - Tambah, edit, dan hapus stimulus **kata** atau unggah **gambar** ke Supabase Storage bucket `stimuli-images`.

- **`/admin/results` — Dashboard Hasil & Ekspor (Route Terproteksi)**
  - Kartu ringkasan: Total partisipan, Valid vs Eksklusi (`>10%` di bawah `300 ms`), dan rata-rata D-score (+ standar deviasi pada data valid).
  - Filter berdasarkan validitas dan `block_order`, serta modal audit per percobaan.
  - Ekspor satu klik (UTF-8 BOM, siap dibuka di Excel, SPSS, JASP, atau Jamovi):
    - **Download Summary CSV** (1 baris per partisipan)
    - **Download Raw Trials CSV** (1 baris per percobaan lengkap dengan `rt_ms`, `block`, `stimulus`, `error`)

---

## Algoritma D-Score (Greenwald, Nosek, & Banaji, 2003)

Implementasi berada di [`lib/dscore.ts`](lib/dscore.ts) dan diuji dengan unit test di [`lib/dscore.test.ts`](lib/dscore.test.ts):

1. Hanya menggunakan blok gabungan kritis: `3, 4, 6, 7`.
2. Mengeluarkan percobaan individual dengan `rt_ms > 10000` ms.
3. Menandai `is_valid = false` apabila lebih dari **10%** percobaan kritis memiliki `rt_ms < 300` ms.
4. Menggunakan *built-in error penalty* (sudah tercakup di dalam `rt_ms`).
5. Menghitung:
   - `D1 = (mean(B6) - mean(B3)) / pooled_sd(B3, B6)`
   - `D2 = (mean(B7) - mean(B4)) / pooled_sd(B4, B7)`
   - `D = (D1 + D2) / 2`
   - Membalik tanda (`-D`) apabila `block_order === 'incongruent_first'` sehingga nilai **D positif** selalu menunjuk ke arah preferensi yang konsisten (`Target A + Atribut A` vs `Target B + Atribut A`).
6. Kategori interpretasi (Bahasa Indonesia):
   - `|D| < 0.15` — Hampir tidak ada preferensi otomatis
   - `0.15 <= |D| < 0.35` — Preferensi otomatis lemah (*slight*)
   - `0.35 <= |D| < 0.65` — Preferensi otomatis sedang (*moderate*)
   - `|D| >= 0.65` — Preferensi otomatis kuat (*strong*)

---

## Panduan Setup Supabase

### 1. Jalankan Skema Database & RLS
1. Buka dashboard proyek Supabase Anda → **SQL Editor**.
2. Salin seluruh isi file [`supabase/schema.sql`](supabase/schema.sql) dan jalankan (**Run**).
3. Skrip ini otomatis:
   - Membuat tabel `tests`, `stimuli`, dan `results` beserta indeks.
   - Mengaktifkan **Row Level Security (RLS)**:
     - `tests` & `stimuli`: `SELECT` publik; `ALL` untuk pengguna terautentikasi.
     - `results`: `INSERT` publik; `SELECT` untuk pengguna terautentikasi.
   - Membuat bucket Supabase Storage publik **`stimuli-images`** (batas 5 MB/gambar) beserta kebijakan aksesnya.
   - Mengisi 1 tes default aktif (*Jokowi* vs *Prabowo* / *Positif* vs *Negatif*) beserta 24 stimulus kata awal.

> **Catatan Storage:** Jika bucket `stimuli-images` tidak otomatis dibuat karena pembatasan izin SQL, buat manual di menu **Storage → New Bucket**:
> - Nama: `stimuli-images`
> - **Public bucket**: ON
> - File size limit: `5 MB`
> - Allowed MIME types: `image/jpeg, image/png, image/webp, image/gif`
> Lalu jalankan ulang bagian `-- 3. SUPABASE STORAGE BUCKET` pada `supabase/schema.sql` agar kebijakan aksesnya aktif.

### 2. Nonaktifkan Pendaftaran Publik & Buat Akun Admin
1. Di dashboard Supabase, buka **Authentication → Sign In / Providers → Email** (atau **Authentication → Settings**).
2. Matikan opsi **"Allow new users to sign up"** / **"Enable Sign Ups"** agar publik tidak dapat mendaftar sendiri.
3. Buka **Authentication → Users → Add user → Create new user**.
4. Masukkan email & kata sandi peneliti (centang **Auto Confirm User**). Akun inilah yang digunakan untuk login di `/admin/login`.

---

## Menjalankan Secara Lokal

1. Instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env.local` dan isi kredensial proyek Supabase Anda:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
   ```
   > **Penting:** Gunakan *base URL* proyek **tanpa** akhiran `/rest/v1/` (aplikasi juga menormalisasi otomatis jika terlanjur tertulis).
   > Baik *legacy anon key* maupun *publishable key* (`sb_publishable_...`) didukung.
3. Jalankan unit test D-score:
   ```bash
   npm run test:dscore
   ```
4. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
5. Buka `http://localhost:3000` (tes partisipan) atau `http://localhost:3000/admin` (CMS peneliti).

---

## Deploy ke Vercel Free Tier

1. Push repositori ini ke GitHub (pastikan `.env.local` **tidak** ikut ter-commit — sudah diabaikan oleh `.gitignore`).
2. Buka [Vercel](https://vercel.com), klik **Add New → Project**, lalu pilih repositori ini.
3. Pada bagian **Environment Variables**, tambahkan:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Klik **Deploy**. Vercel akan membangun proyek Next.js dan memberikan URL publik HTTPS siap disebarkan ke partisipan.

> **Catatan Performa Gambar:** `next.config.ts` mengaktifkan `images: { unoptimized: true }` agar kuota Image Optimization Vercel Free Tier tidak terpakai dan tag `<img>` dapat memanfaatkan *cache* hasil preload peramban secara instan.
# iat-skripsi
