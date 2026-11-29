# Admin Security Hardening

## Implemented in this branch

- Admin session cookies expire after 8 hours instead of 5 days and use `SameSite=Strict`, `HttpOnly`, and `Secure` in production.
- Logout (`DELETE /api/auth/session`) now requires the same-origin proof and `X-Admin-Request: 1` header.
- Admin HTML responses receive private/no-store cache headers and a no-referrer policy.
- Enforce baseline CSP directives for anti-framing, object embeds, base URL, and form submission. The broader application CSP remains Report-Only to avoid breaking Firebase and approved media embeds before browser testing.
- Media completion checks the file signature (magic bytes) against the declared MIME type and extension, in addition to size and Storage metadata.
- Cookie parsing handles malformed percent-encoding without throwing.
- CSRF regression tests cover logout and malformed cookies.

## Audit follow-up (fixes added after review)

- Fixed regression: `AccountSettings` (ganti password) memanggil logout tanpa `X-Admin-Request`, sehingga ditolak 403 dan cookie tetap hidup. Header sekarang dikirim.
- Logout kini mencabut refresh token (`revokeRefreshTokens`) sehingga cookie yang sempat tercuri langsung tidak valid, bukan menunggu 8 jam.
- `POST /api/auth/session` (login) kini wajib same-origin + header kustom (cegah login-CSRF).
- Cookie produksi memakai prefix `__Host-` (Secure, Path=/, tanpa Domain). Semua sesi lama otomatis keluar saat rilis ini.
- Upload media: batas 10 MB dipaksa di GCS lewat `x-goog-content-length-range`; `complete` memvalidasi pola path, mengunci generation objek, menyalin ke `library/<uid>/...` dan menghapus objek upload (menutup celah file ditimpa lewat signed URL 10 menit setelah divalidasi).
- Bug lama diperbaiki: `MediaLibrary` men-stringify body dua kali sehingga server membaca `action` kosong.
- Tujuan redirect dibatasi ke path internal atau https (menolak `//host` dan skema lain).
- `firebase/storage.rules` (tolak semua akses klien) ditambahkan; deploy dengan `firebase deploy --only storage`.

- Checklist konfigurasi Vercel/Firebase (env, rate limit, CORS bucket, MFA): lihat `docs/VERCEL_SETUP.md`.

## Existing controls confirmed during review

- Firebase ID tokens/session cookies are verified server-side with revocation checks.
- Role and status are loaded from Firebase Admin SDK data; UI visibility is not treated as authorization.
- Protected pages and API handlers re-check permissions.
- Cookie-authenticated write requests require same-origin evidence and the custom request header.
- Firestore rules default-deny client writes and keep admin collections private.

## Production controls still required

1. Configure Firebase Authentication email-enumeration protection and a strong password policy. Require MFA for every admin account in Firebase Authentication before granting production admin access.
2. Configure Vercel Firewall rate limits for `/admin/login`, `/api/auth/session`, and sensitive `/api/admin/*` routes. The current in-memory limiter is per serverless instance and is only a secondary guard, not a distributed limit.
3. Keep Firebase Admin service-account credentials in Vercel encrypted environment variables only. Never use `NEXT_PUBLIC_` for private credentials; rotate credentials if they were ever committed or exposed.
4. Test the enforced CSP and media upload in a Vercel Preview before production. The full CSP intentionally remains Report-Only until Firebase Auth, Next.js runtime scripts, and media embeds are verified.
5. Deploy Firestore rules only during the planned site cutover. The existing comments explain why the legacy production site would be broken by the stricter target rules.
6. Review admin accounts and remove unused accounts; keep the number of Superadmins small.

## Scope and limitations

These changes improve browser/session and upload validation. They do not replace MFA, centralized rate limiting, routine dependency updates, backups, monitoring, or an independent penetration test. Firebase Admin SDK bypasses Firestore Security Rules by design, so every server API must continue enforcing authentication and authorization.
