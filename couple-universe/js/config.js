/**
 * Konfigurasi Supabase (HANYA URL proyek dan anon public key).
 *
 * Cara mendapatkan kredensial:
 * 1. Buka Supabase Dashboard -> pilih proyek Anda.
 * 2. Masuk ke Project Settings -> API.
 * 3. Salin "Project URL" ke SUPABASE_URL dan kunci "anon / public" ke SUPABASE_ANON_KEY.
 *
 * PENTING: Jangan pernah menaruh service_role key di berkas ini atau di kode klien.
 */
export const SUPABASE_URL = 'https://YOUR_PROJECT_ID.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';
