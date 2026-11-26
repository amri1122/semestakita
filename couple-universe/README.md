# Our Little Universe

Ruang privat berdua — dibangun dengan HTML5, CSS3, dan vanilla JavaScript (ES modules).

## Menjalankan Secara Lokal

Karena aplikasi menggunakan ES modules (`<script type="module">`), buka melalui server HTTP lokal (bukan `file://`), misalnya:

```bash
npx serve .
# atau
python -m http.server 8080
```

Lalu buka `http://localhost:8080/index.html`.

## Konfigurasi Supabase

1. Isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` pada `js/config.js` (ambil dari **Project Settings → API**). Jangan pernah menaruh `service_role` key di dalam repositori ini.
2. Jalankan migrasi SQL secara berurutan di Supabase SQL Editor:
   - `supabase/migrations/001_auth_couple.sql`
   - `supabase/migrations/002_dashboard.sql`
   - `supabase/migrations/003_memories_story.sql`
   - `supabase/migrations/004_letters_diary.sql`
   - `supabase/migrations/005_calendar_bucket.sql`
   - `supabase/migrations/006_games_questions.sql` (diikuti `supabase/seed.sql` untuk 30 pertanyaan global dan 20 tantangan harian)
   - `supabase/migrations/007_surprises_soundtrack.sql`
   - `supabase/migrations/008_notifications.sql`
3. Di **Authentication → URL Configuration**, atur **Site URL** dan tambahkan `verify.html` serta `reset.html` ke **Redirect URLs**.

## Pengingat Hari Spesial Terjadwal (Opsional)

Migrasi `008_notifications.sql` menyediakan fungsi `public.dispatch_special_day_reminders()` untuk membuat notifikasi `special_day_soon` maksimal satu kali per acara per hari.
- **Jika `pg_cron` tersedia**: aktifkan ekstensi `pg_cron` di Supabase Dashboard → **Database → Extensions**, lalu jalankan:
  ```sql
  select cron.schedule(
    'daily-special-day-reminders',
    '5 0 * * *',
    $$select public.dispatch_special_day_reminders();$$
  );
  ```
- **Alternatif tanpa `pg_cron`**: buat Supabase Edge Function terjadwal (*Scheduled Trigger* harian) yang memanggil `dispatch_special_day_reminders()` dari sisi server. Jangan menaruh `service_role` key di kode klien.

## Storage Bucket (`memories`)

1. Di Supabase Dashboard → **Storage**, pastikan ada bucket **PRIVATE** bernama `memories` (akses publik nonaktif).
2. Policy akses pada `storage.objects` (otomatis dibuat oleh `003_memories_story.sql`):
   - **SELECT & INSERT**: hanya anggota aktif ruang (`couple_members.left_at is null`) yang prefix foldernya cocok dengan `<couple_space_id>/`.
   - **DELETE**: hanya pengunggah asli (`owner = auth.uid()`) dalam ruang yang sama.
3. Media privat selalu diakses memakai `createSignedUrl(..., 3600)` (masa berlaku 1 jam).

## Batasan Penghapusan EXIF / Metadata

- **JPEG (`image/jpeg`)**: otomatis di-encode ulang melalui `<canvas>` di browser sebelum diunggah sehingga tag EXIF, kamera, dan koordinat GPS terhapus dari berkas tersimpan.
- **HEIC (`image/heic`) & Video (`video/mp4`, `video/quicktime`)**: browser modern belum mendukung re-encode kanvas untuk HEIC maupun transcoding video murni di klien, sehingga metadata EXIF/QuickTime pada HEIC dan video tidak dapat dihapus secara otomatis di browser. Disarankan menghapus metadata lokasi sebelum mengunggah berkas HEIC atau video.
