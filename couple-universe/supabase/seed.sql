-- ============================================================================
-- Seed Data: 30 Global Questions (6 categories x 5) & 20 Daily Challenges
-- Run after 006_games_questions.sql
-- ============================================================================

insert into public.question_bank (couple_space_id, category, body)
values
  -- memories (5)
  (null, 'memories', 'Momen pertama kita yang sampai sekarang masih sering kamu ingat apa?'),
  (null, 'memories', 'Foto kita yang paling membuatmu tersenyum saat melihatnya lagi yang mana?'),
  (null, 'memories', 'Perjalanan atau kencan paling sederhana kita yang ternyata paling berkesan?'),
  (null, 'memories', 'Kapan pertama kali kamu merasa benar-benar nyaman menjadi diri sendiri di dekatku?'),
  (null, 'memories', 'Kejadian lucu di antara kita yang rasanya tidak akan pernah membosankan untuk diceritakan ulang?'),

  -- dreams (5)
  (null, 'dreams', 'Satu kota atau tempat tenang yang paling ingin kamu kunjungi berdua suatu hari nanti?'),
  (null, 'dreams', 'Rutinitas pagi seperti apa yang kamu bayangkan jika kita tinggal di satu rumah?'),
  (null, 'dreams', 'Keterampilan atau hobi baru apa yang ingin kamu pelajari bersama?'),
  (null, 'dreams', 'Hal kecil apa yang ingin kita capai bersama sebelum tahun ini berakhir?'),
  (null, 'dreams', 'Bagaimana gambaran akhir pekan ideal menurutmu lima tahun dari sekarang?'),

  -- preferences (5)
  (null, 'preferences', 'Minuman hangat atau dingin apa yang paling bisa memperbaiki suasana hatimu?'),
  (null, 'preferences', 'Lebih suka malam yang tenang di rumah atau jalan santai mencari udara malam?'),
  (null, 'preferences', 'Saat sedang lelah, kamu lebih suka didengarkan saja atau diberi saran?'),
  (null, 'preferences', 'Lagu atau jenis musik apa yang paling cocok diputar saat kita berkendara bersama?'),
  (null, 'preferences', 'Makanan sederhana apa yang selalu bisa membuatmu merasa pulang?'),

  -- appreciation (5)
  (null, 'appreciation', 'Kebiasaan kecil dariku yang diam-diam kamu sukai?'),
  (null, 'appreciation', 'Hal apa yang paling membuatmu merasa disayang olehku akhir-akhir ini?'),
  (null, 'appreciation', 'Terima kasih apa yang belum sempat kamu ucapkan kepadaku minggu ini?'),
  (null, 'appreciation', 'Sifat baikku mana yang menurutmu paling membantu kita saat menghadapi masalah?'),
  (null, 'appreciation', 'Kalimat dariku yang paling menenangkanmu ketika hari terasa berat?'),

  -- fun (5)
  (null, 'fun', 'Jika kita harus membuka kedai kecil bersama, apa nama dan menu andalannya?'),
  (null, 'fun', 'Jika besok kita punya waktu kosong seharian tanpa jadwal, apa yang ingin kamu lakukan?'),
  (null, 'fun', 'Film atau serial apa yang paling cocok menggambarkan dinamika kita berdua?'),
  (null, 'fun', 'Jika boleh bertukar peran selama satu hari, bagian mana dari hariku yang paling membuatmu penasaran?'),
  (null, 'fun', 'Barang paling acak apa yang menurutmu wajib ada di tas kita saat bepergian?'),

  -- reflection (5)
  (null, 'reflection', 'Pelajaran paling berarti apa yang kamu dapat tentang dirimu sendiri selama bersama?'),
  (null, 'reflection', 'Dalam hal apa kita paling banyak bertumbuh dibanding saat pertama kali bersama?'),
  (null, 'reflection', 'Kebiasaan komunikasi kita mana yang ingin terus dijaga ke depannya?'),
  (null, 'reflection', 'Apa hal kecil yang akhir-akhir ini menyita pikiranmu dan ingin kamu bagi denganku?'),
  (null, 'reflection', 'Satu harapan tulusmu untuk hubungan kita di bulan-bulan mendatang?')
on conflict do nothing;

insert into public.challenge_bank (body)
values
  ('Kirimkan satu pesan suara singkat berisi hal yang kamu syukuri tentang pasanganmu hari ini.'),
  ('Pilih satu foto lama kalian berdua lalu ceritakan kembali momen di baliknya.'),
  ('Saling menuliskan tiga hal kecil yang membuat hari ini terasa lebih ringan.'),
  ('Dengarkan satu lagu yang sama hari ini lalu bagikan kesannya.'),
  ('Luangkan 15 menit tanpa layar untuk mengobrol santai atau menelepon.'),
  ('Berikan pujian tulus tentang usaha yang sedang dilakukan pasanganmu minggu ini.'),
  ('Rencanakan satu kencan sederhana berbiaya hemat untuk akhir pekan.'),
  ('Tuliskan satu hal yang membuatmu kagum dari cara pasanganmu menghadapi masalah.'),
  ('Bagikan satu foto langit atau suasana sore dari tempatmu masing-masing.'),
  ('Masak atau pesan makanan favorit satu sama lain hari ini.'),
  ('Tulis satu catatan kecil di Jurnal atau Surat Cinta untuk dibaca pasanganmu.'),
  ('Tanyakan kabar pasanganmu hari ini dan dengarkan sepenuhnya tanpa menyela.'),
  ('Tambahkan satu impian baru ke Daftar Impian yang bisa diwujudkan bulan ini.'),
  ('Ceritakan satu kenangan masa kecil yang belum pernah diketahui pasanganmu.'),
  ('Berikan pelukan hangat lebih lama dari biasanya, atau kirim pesan pengingat rindu jika sedang jauh.'),
  ('Ajak pasanganmu berjalan santai selama 20 menit atau peregangan ringan bersama.'),
  ('Sebutkan satu kebiasaan baik pasanganmu yang menular kepadamu.'),
  ('Ambil satu foto spontan hari ini untuk disimpan di Kenangan.'),
  ('Ucapkan terima kasih atas satu hal rutin yang sering dianggap biasa saja.'),
  ('Tutup hari dengan saling mendoakan hal baik untuk esok pagi.')
on conflict (body) do nothing;
