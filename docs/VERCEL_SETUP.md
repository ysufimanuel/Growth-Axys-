# Setup Vercel & Firebase untuk Admin (checklist produksi)

Status per audit (project Vercel `growth-axys`): build Preview sehat, tanpa runtime error, secret Firebase bertipe *sensitive*,
Deployment Protection (SSO) aktif. Item di bawah adalah yang MASIH harus dikerjakan. Centang setelah selesai.

## 1. Environment variable (Vercel > Settings > Environment Variables)

| Variable | Status | Catatan |
|---|---|---|
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `SUPER_ADMIN_UID` | Ada | Production + Preview, bertipe sensitive. |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_APP_ID` | Ada | |
| **`FIREBASE_STORAGE_BUCKET`** | **KURANG** | Tanpa ini upload media gagal 503 `STORAGE_NOT_CONFIGURED`. Isi nama bucket persis seperti di Firebase Console > Storage (mis. `growth-axys.firebasestorage.app` atau `growth-axys.appspot.com`). Centang Production + Preview, tipe Sensitive. |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Disarankan | Dipakai `lib/firebase-client.ts`. Isi sama dengan `FIREBASE_PROJECT_ID`. |
| `FIREBASE_DATABASE_ID` | Opsional | Default kode sudah `default`. |
| `NEXT_PUBLIC_SITE_URL` | Opsional | Default `https://pillarians-group.vercel.app`. Isi saat domain resmi ditentukan. |

Setelah menambah variable, lakukan Redeploy (variable hanya terbaca oleh build baru).

## 2. Rate limiting (Vercel > Firewall > Custom Rules)

Limiter di kode hanya per instance serverless. Tambahkan aturan terdistribusi berikut (aksi: Rate Limit, aksi saat terlampaui: Deny, durasi 5 menit, kunci: IP).
Dengan CLI (login `vercel login`, lalu `vercel link` di repo ini):

```bash
vercel firewall rules add "Rate limit session" \
  --condition '{"type":"path","op":"eq","value":"/api/auth/session"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 10 \
  --rate-limit-keys ip --rate-limit-action deny --duration 5m --yes

vercel firewall rules add "Rate limit invitation accept" \
  --condition '{"type":"path","op":"eq","value":"/api/admin/invitations/accept"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 10 \
  --rate-limit-keys ip --rate-limit-action deny --duration 5m --yes

vercel firewall rules add "Rate limit backup" \
  --condition '{"type":"path","op":"pre","value":"/api/admin/backup"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 5 \
  --rate-limit-keys ip --rate-limit-action deny --duration 15m --yes

vercel firewall rules add "Rate limit admin API" \
  --condition '{"type":"path","op":"pre","value":"/api/admin"}' \
  --action rate_limit --rate-limit-window 60 --rate-limit-requests 120 \
  --rate-limit-keys ip --rate-limit-action deny --duration 5m --yes
```

Aktifkan juga Bot Protection (mulai dari mode Log, naikkan ke Challenge setelah dipantau) dan, bila paket mendukung, OWASP managed rules.
Batas jumlah aturan tergantung paket Vercel; prioritaskan dua aturan pertama. Jangan memakai aksi Challenge pada `/api/*`: `fetch` tidak bisa menyelesaikan challenge.
Catatan: koneksi Vercel MCP perlu dihubungkan ulang (izin firewall) bila ingin agar Claude yang menerapkannya.

## 3. Firebase Storage (bucket)

```bash
BUCKET=gs://<nama-bucket>            # sama dengan FIREBASE_STORAGE_BUCKET
firebase deploy --only storage        # firebase/storage.rules: tolak semua akses klien
gcloud storage buckets update $BUCKET --cors-file=firebase/storage-cors.json          # WAJIB: upload PUT dari browser
gcloud storage buckets update $BUCKET --lifecycle-file=firebase/storage-lifecycle.json # hapus sisa upload gagal (media/ > 1 hari)
gcloud storage buckets update $BUCKET --uniform-bucket-level-access --public-access-prevention
```

CORS di `storage-cors.json` hanya mengizinkan domain produksi. Untuk menguji upload di URL Preview, tambahkan origin Preview itu sementara.
Tanpa CORS, upload gagal di browser walau kode benar.

## 4. Firebase Authentication & Google Cloud

1. Authentication > Settings: aktifkan **Email enumeration protection**, kebijakan password kuat, dan **MFA (TOTP)**; wajibkan untuk semua admin.
2. Authentication > Authorized domains: hanya domain produksi + domain Preview yang dipakai; hapus yang tidak perlu.
3. Google Cloud Console > APIs & Services > Credentials: batasi `NEXT_PUBLIC_FIREBASE_API_KEY` ke HTTP referrers (domain produksi/Preview) dan API Identity Toolkit + Token Service saja.
4. Service account (`FIREBASE_CLIENT_EMAIL`): beri role minimum, buat key baru lalu rotasi bila key lama pernah tersimpan di luar Vercel.

## 5. Pengaturan proyek Vercel & GitHub

- Deployment Protection (SSO) sudah aktif untuk Preview: pertahankan.
- Settings > Git: aktifkan Git Fork Protection.
- GitHub: branch protection pada `main` (wajib PR + review), aktifkan Dependabot/secret scanning.
- Setelah merge ke `main`, buka Preview/Production dan jalankan: `curl -I https://<domain>/admin/login` lalu pastikan ada `Cache-Control: private, no-store`, `Content-Security-Policy`, `X-Frame-Options: DENY`, dan cek nilai `Referrer-Policy` (ada dua aturan; pastikan yang menang `no-referrer` untuk /admin).
- Uji manual di Preview: login, ganti password (harus kembali ke login dan cookie terhapus), upload gambar (PNG valid berhasil; file HTML bernama .png ditolak), logout.
