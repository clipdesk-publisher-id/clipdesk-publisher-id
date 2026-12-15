# ClipDesk Publisher ID — paket deploy + langkah portal + naskah demo

Aplikasi demo end-to-end untuk app review TikTok. Node 18+, tanpa dependensi.
Sudah teruji lokal (mode mock): Connect → halaman posting (nickname kreator,
dropdown privasi TANPA default, toggle komentar/duet/stitch mati, disclosure
komersial mati, consent Music Usage) → upload file → status SEND_TO_USER_INBOX.
Mode mock hanya uji lokal; demo video review WAJIB alur sandbox asli.

## Hosting: Render free (tanpa kartu kredit)
Render free web service: 750 jam/bulan, tanpa kartu, tidur setelah 15 menit
idle (bangun ~1 menit — buka situsnya dulu sebelum rekam demo).
Railway/Fly/Koyeb butuh kartu atau trial; Deno Deploy tutup Apr 2027.

Langkah user (±10 menit, sekali saja):
1. Daftar render.com (pakai akun GitHub clipdesk-publisher-id yang sudah ada).
2. New → Web Service → hubungkan repo GitHub baru berisi folder demo-app ini
   (atau upload manual). Plan: Free. Start command: `node server.js`.
3. Environment variables (isi di dashboard Render, JANGAN lewat chat):
   - `BASE_URL` = URL Render yang diberikan, mis. https://clipdesk-publisher-id.onrender.com
   - `TIKTOK_CLIENT_KEY` + `TIKTOK_CLIENT_SECRET` = dari portal TikTok (Credentials)
   - `SESSION_SECRET` = teks acak panjang bebas
4. Deploy, buka BASE_URL, pastikan halaman ClipDesk tampil.
5. Verifikasi URL Render di portal TikTok (URL properties → URL prefix →
   BASE_URL + "/"), file signature baru diunduh lalu ditambahkan ke
   demo-app/public/ dan deploy ulang. (File verifikasi GitHub Pages yang lama
   sudah ikut terbawa di public/, tapi prefix Render butuh file-nya sendiri.)

Catatan: website/privacy/terms di formulir tetap URL GitHub Pages yang sudah
terverifikasi; URL Render adalah Web/Desktop URL + redirect URI aplikasi.

## Langkah portal TikTok (user, di developers.tiktok.com)
1. Buka aplikasi ClipDesk Publisher ID → tab Sandbox (untuk demo) dan
   Production (untuk review): tambahkan produk **Login Kit** dan
   **Content Posting API** di keduanya.
2. Login Kit → Redirect URI persis: `BASE_URL/auth/callback`
   (https, tanpa query). Web/Desktop URL: `BASE_URL/`.
3. Content Posting API → aktifkan Direct Post bila ditawarkan; scope yang
   diminta aplikasi: `user.info.basic`, `video.upload`, `video.publish`.
4. Sandbox → tambah test user: akun @hardclipz_ (maks 10). Demo video
   direkam memakai sandbox + akun test ini.
5. App review: unggah demo video (1–5, maks 50 MB) + penjelasan scope:
   user.info.basic = menampilkan nickname kreator di layar posting;
   video.upload = kirim draft ke inbox; video.publish = Direct Post
   dengan layar persetujuan sesuai Content Sharing Guidelines.

## Naskah rekam demo di HP (60–90 detik, satu rekaman layar utuh)
Sebelum rekam: buka BASE_URL sekali (bangunkan Render), siapkan 1 video
pendek di galeri, login TikTok @hardclipz_ di aplikasi TikTok.
1. (0–10 dtk) Buka BASE_URL di browser HP. Tunjukkan nama ClipDesk
   Publisher ID + link Privacy Policy & Terms di atas. Ketuk Privacy
   sebentar, kembali.
2. (10–30 dtk) Ketuk Connect TikTok → halaman izin TikTok → setujui
   scope → kembali ke aplikasi, tampil "Account connected".
3. (30–55 dtk) Layar posting: tunjukkan nickname kreator, pilih video
   dari galeri (preview tampil), mode "Send to TikTok inbox as draft",
   pilih privacy level manual dari dropdown, toggle interaksi &
   komersial tetap mati, centang consent Music Usage.
4. (55–75 dtk) Ketuk Send to TikTok → halaman status tampil
   SEND_TO_USER_INBOX.
5. (75–90 dtk) Buka aplikasi TikTok → notifikasi inbox → draft video
   tampil → buka draft-nya (tidak perlu benar-benar posting).
Simpan rekaman, unggah di kolom demo video app review.

## Jujur soal peluang
App review bisa lolos bila demo + website meyakinkan, tapi audit Direct
Post publik untuk alat akun sendiri peluangnya rendah (Content Sharing
Guidelines). Jalur draft inbox (video.upload) jalan tanpa audit setelah
scope disetujui. Caption draft tetap diisi manual di aplikasi TikTok.
