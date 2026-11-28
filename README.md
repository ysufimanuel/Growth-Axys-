# Pillarians Group — Next.js (App Router)

Versi baru website company profile + dashboard admin. Situs vanilla di branch `main` tetap menjadi production sampai versi ini lolos pengujian. Status, audit, dan keputusan: [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## Menjalankan
```bash
cp .env.example .env.local   # isi kredensial (jangan di-commit)
npm install
npm run dev                  # http://localhost:3000
npm run typecheck
npm test                     # tes logika murni (Node >= 22.18, tanpa dependensi)
npm run build
```
Tanpa kredensial Firebase Admin, situs tetap berjalan: daftar proyek/artikel kosong (empty state + `noindex`).

## Media Instagram di CMS
- Admin dapat menempel URL postingan publik, Reel, atau video (`/p/`, `/reel/`, `/tv/`) dari halaman **SEO halaman**.
- CMS memvalidasi URL lalu menyimpan link dan rasio media. Halaman publik menampilkan postingan melalui Instagram embed.
- Caption tidak diambil melalui oEmbed. Tempel caption secara manual pada field **Deskripsi SEO / caption**; untuk uraian panjang gunakan editor konten.
- Tidak diperlukan `INSTAGRAM_OEMBED_TOKEN` untuk alur embed ini. Rasio mengatur container media, sedangkan tampilan internal embed tetap dikendalikan Instagram.

## Struktur singkat
- `app/(public)` halaman publik · `app/admin` login + area terproteksi · `app/api` endpoint server
- `lib/core` logika murni yang diuji (izin, slug, redirect, normalisasi, JSON-LD, cek konten)
- `lib/server` Admin SDK, verifikasi token/role, audit, layanan konten · `lib/data` pembacaan data publik
- `firebase/firestore.rules` rules target (jangan deploy sebelum cutover)

## Superadmin pertama
```bash
FIREBASE_PROJECT_ID=… FIREBASE_CLIENT_EMAIL=… FIREBASE_PRIVATE_KEY="…" npm run bootstrap:superadmin -- email@perusahaan.id
```
