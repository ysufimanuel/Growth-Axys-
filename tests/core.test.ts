import { test } from "node:test";
import assert from "node:assert/strict";
import { can, resolveRole, guardAccountChange, canEditRiskySeo } from "../lib/core/permissions.ts";
import type { AccountSummary } from "../lib/core/permissions.ts";
import { slugify, isValidSlug } from "../lib/core/slug.ts";
import { validateRedirect, normalizePath } from "../lib/core/redirects.ts";
import type { RedirectRule } from "../lib/core/redirects.ts";
import { legacyRedirects } from "../lib/core/legacy-redirects.ts";
import { normalizeProject, readPublishStatus, toParagraphs, toMillis, normalizeArticle } from "../lib/core/normalize.ts";
import { checkContent, isThinContent } from "../lib/core/content-checks.ts";
import { resolveMedia, pruneMediaConfig, mediaInfo, parseInstagram, cleanPastedUrl, ratioCss, imageOnly, isMediaRatio, instagramDefaultRatio } from "../lib/core/media.ts";
import { organizationJsonLd, serializeJsonLd } from "../lib/core/jsonld.ts";
import { toFormValues, buildPayload, validateForm } from "../lib/core/content-fields.ts";

// ---------- permissions (spec bagian 7 & 17: uji role minimum) ----------
test("Admin tidak punya izin manajemen akun, role, audit, hapus permanen, SEO global, redirect, restore", () => {
  for (const p of ["users.manage", "roles.change", "audit.view", "content.delete", "seo.global", "redirects.manage", "backup.restore"] as const) {
    assert.equal(can("admin", p), false, p);
    assert.equal(can("superadmin", p), true, p);
  }
});

test("Admin boleh operasi konten harian", () => {
  for (const p of ["dashboard.view", "content.edit", "content.preview", "content.publish", "content.archive", "media.manage", "seo.page"] as const) {
    assert.equal(can("admin", p), true, p);
  }
});

test("role kosong/null tidak punya izin apa pun", () => {
  assert.equal(can(null, "dashboard.view"), false);
  assert.equal(can(undefined, "dashboard.view"), false);
});

test("hanya Superadmin boleh mengubah canonical/noindex", () => {
  assert.equal(canEditRiskySeo("admin"), false);
  assert.equal(canEditRiskySeo("superadmin"), true);
});

test("resolveRole: claim role, legacy admin:true, dan SUPER_ADMIN_UID", () => {
  assert.equal(resolveRole("u1", { role: "admin" }), "admin");
  assert.equal(resolveRole("u1", { role: "superadmin" }), "superadmin");
  assert.equal(resolveRole("u1", { admin: true }), "admin"); // kompatibel dengan versi vanilla
  assert.equal(resolveRole("boss", { admin: true }, "boss"), "superadmin");
  assert.equal(resolveRole("u1", {}), null);
  assert.equal(resolveRole("u1", { role: "owner" }), null); // role tak dikenal ditolak
  assert.equal(resolveRole("u1", undefined, "boss"), null);
});

const accounts: AccountSummary[] = [
  { uid: "s1", role: "superadmin", status: "active" },
  { uid: "a1", role: "admin", status: "active" },
];

test("Superadmin terakhir tidak bisa diturunkan atau dinonaktifkan", () => {
  assert.equal(guardAccountChange(accounts, "s1", { role: "admin" }, "a1").ok, false);
  assert.equal(guardAccountChange(accounts, "s1", { status: "disabled" }, "a1").ok, false);
});

test("Superadmin boleh diturunkan jika masih ada superadmin aktif lain", () => {
  const two: AccountSummary[] = [...accounts, { uid: "s2", role: "superadmin", status: "active" }];
  assert.equal(guardAccountChange(two, "s1", { role: "admin" }, "s2").ok, true);
});

test("tidak bisa mengubah akun sendiri dan akun tak dikenal", () => {
  assert.equal(guardAccountChange(accounts, "a1", { status: "disabled" }, "a1").ok, false);
  assert.equal(guardAccountChange(accounts, "zzz", { status: "disabled" }, "s1").ok, false);
});

// ---------- slug ----------
test("slugify & isValidSlug", () => {
  assert.equal(slugify("Jalan & Infrastruktur"), "jalan-dan-infrastruktur");
  assert.equal(slugify("  Renovasi   Gedung Kantor!! "), "renovasi-gedung-kantor");
  assert.equal(slugify("Café Évolution"), "cafe-evolution");
  assert.equal(isValidSlug("konstruksi-sipil"), true);
  assert.equal(isValidSlug("Konstruksi"), false);
  assert.equal(isValidSlug("a--b"), false);
  assert.equal(isValidSlug("admin"), false); // reserved
  assert.equal(isValidSlug(""), false);
});

// ---------- redirects ----------
const rule = (from: string, to: string): RedirectRule => ({ from, to, statusCode: 308, active: true });

test("normalizePath membuang query dan trailing slash", () => {
  assert.equal(normalizePath("/layanan/mep/?x=1"), "/layanan/mep");
  assert.equal(normalizePath("layanan"), "/layanan");
  assert.equal(normalizePath("/"), "/");
});

test("validateRedirect menolak loop, chain, duplikat, dan redirect ke beranda", () => {
  assert.equal(validateRedirect({ from: "/a", to: "/a/" }, []).ok, false);
  assert.equal(validateRedirect({ from: "/a", to: "/" }, []).ok, false);
  assert.equal(validateRedirect({ from: "/a", to: "/b" }, [rule("/a", "/c")]).ok, false);
  assert.equal(validateRedirect({ from: "/a", to: "/b" }, [rule("/b", "/c")]).ok, false); // chain
  assert.equal(validateRedirect({ from: "/c", to: "/a" }, [rule("/a", "/b"), rule("/b", "/c")]).ok, false); // loop
  assert.equal(validateRedirect({ from: "x", to: "/b" }, []).ok, false);
  assert.equal(validateRedirect({ from: "/a", to: "/b" }, []).ok, true);
});

test("redirect legacy: semua halaman .html lama punya tujuan baru dan tidak ada loop", () => {
  const map = new Map(legacyRedirects.map((r) => [r.source, r.destination]));
  for (const src of ["/about.html", "/services.html", "/projects.html", "/certifications.html", "/contact.html", "/index.html", "/project-detail.html"]) {
    assert.ok(map.has(src), src);
  }
  for (const r of legacyRedirects) {
    assert.equal(r.permanent, true);
    assert.notEqual(r.source, r.destination);
    assert.ok(!map.has(r.destination.replace(/:.*/, "")) || r.destination === "/", `chain: ${r.source} -> ${r.destination}`);
  }
  const detail = legacyRedirects.find((r) => r.source === "/project-detail.html" && r.has);
  assert.equal(detail?.destination, "/proyek/:id");
});

// ---------- normalize (dokumen legacy) ----------
test("normalizeProject memetakan dokumen legacy dari situs vanilla", () => {
  const p = normalizeProject("abc123", {
    name: "Gedung A", location: "Bogor", year: "2025", type: "Gedung", status: "Selesai",
    owner: "PT X", value: "", cover: "https://images.unsplash.com/x.jpg",
    description: "Lingkup A.\n\nLingkup B.", gallery: ["https://a.id/1.jpg", 5, " "],
    mediaSettings: { autoplay: true }, createdAt: { seconds: 10 },
  });
  assert.equal(p.slug, "abc123"); // docId jadi slug -> /project-detail.html?id=abc123 tetap valid
  assert.equal(p.title, "Gedung A");
  assert.equal(p.year, 2025);
  assert.equal(p.category, "Gedung");
  assert.equal(p.progress, "Selesai");
  assert.equal(p.publishStatus, "published"); // legacy sudah publik
  assert.deepEqual(p.gallery, ["https://a.id/1.jpg"]);
  assert.deepEqual(p.mediaSettings, { autoplay: true, muted: true, ratio: "auto" }); // legacy tanpa rasio = otomatis
  assert.equal(p.createdAt, 10000);
});

test("dokumen baru memakai publishStatus; nilai tak dikenal jatuh ke published hanya untuk legacy", () => {
  assert.equal(readPublishStatus({ publishStatus: "draft" }), "draft");
  assert.equal(readPublishStatus({ publishStatus: "archived" }), "archived");
  assert.equal(readPublishStatus({}), "published");
  assert.equal(normalizeProject("x", { title: "T", slug: "t-baru", progress: "Berjalan", publishStatus: "draft" }).progress, "Berjalan");
});

test("artikel: sumber tanpa URL http(s) dibuang", () => {
  const a = normalizeArticle("a", { title: "T", sources: [{ title: "OK", url: "https://x.id" }, { title: "Bad", url: "javascript:alert(1)" }] });
  assert.equal(a.sources.length, 1);
});

test("toParagraphs & toMillis", () => {
  assert.deepEqual(toParagraphs("a\nb\n\nc"), ["a b", "c"]);
  assert.equal(toMillis("2026-01-01T00:00:00Z"), Date.parse("2026-01-01T00:00:00Z"));
  assert.equal(toMillis(null), null);
});

// ---------- checks ----------
test("checkContent memberi peringatan, bukan keputusan", () => {
  const w = checkContent({ title: "Layanan", body: "pendek", hasImage: true, isArticle: true });
  assert.ok(w.some((x) => x.includes("Meta description kosong")));
  assert.ok(w.some((x) => x.includes("tipis")));
  assert.ok(w.some((x) => x.includes("alt text")));
  assert.ok(w.some((x) => x.includes("sumber")));
  assert.ok(w.some((x) => x.includes("reviewer")));
  assert.equal(isThinContent("x".repeat(700)), false);
});

// ---------- media ----------
test("mediaInfo: gambar, YouTube, Drive, dan penolakan non-HTTPS", () => {
  assert.equal(mediaInfo("http://x.id/a.jpg").kind, "invalid");
  assert.equal(mediaInfo("not a url").kind, "invalid");
  assert.equal(mediaInfo("https://images.unsplash.com/photo-1?w=1").kind, "image");
  assert.equal(mediaInfo("https://youtu.be/dQw4w9WgXcQ").kind, "youtube");
  assert.equal(mediaInfo("https://drive.google.com/file/d/ABC/view").kind, "embed");
  assert.equal(mediaInfo("https://x.id/evil.svg").kind, "link"); // SVG tidak dirender sebagai gambar
});

// ---------- json-ld ----------
test("organizationJsonLd membuang properti kosong dan tidak mengarang alamat", () => {
  const j = organizationJsonLd({ name: "PT Pillarians Group", url: "https://x.id", address: null, telephone: "" });
  assert.equal("address" in j, false);
  assert.equal("telephone" in j, false);
  assert.equal(j["@type"], "Organization");
});

test("serializeJsonLd mencegah injeksi </script>", () => {
  const s = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
  assert.equal(s.includes("</script>"), false);
});


// ---------- admin editor legacy compatibility ----------
test("editor proyek membaca field legacy dan mempertahankan media settings", () => {
  const legacy = {
    name: "Gedung Lama",
    year: "2024",
    type: "Infrastruktur",
    status: "Berjalan",
    description: "Lingkup pekerjaan lama",
    mediaSettings: { autoplay: true, muted: false },
    gallery: ["https://example.com/a.jpg"],
  };
  const values = toFormValues("projects", legacy);
  assert.equal(values.title, "Gedung Lama");
  assert.equal(values.year, "2024");
  assert.equal(values.category, "Infrastruktur");
  assert.equal(values.progress, "Berjalan");
  assert.equal(values.scope, "Lingkup pekerjaan lama");
  assert.equal(values["mediaSettings.autoplay"], true);
  assert.equal(values["mediaSettings.muted"], false);
  assert.deepEqual(buildPayload("projects", values, values, { isSuper: true }), {});
});

test("editor proyek mengirim hanya perubahan dan tidak menghapus field legacy", () => {
  const legacy = { name: "Gedung Lama", type: "Gedung", status: "Selesai", description: "Lingkup lama" };
  const initial = toFormValues("projects", legacy);
  const changed = { ...initial, title: "Gedung Baru", "mediaSettings.autoplay": true };
  const payload = buildPayload("projects", changed, initial, { isSuper: true });
  assert.equal(payload.title, "Gedung Baru");
  // Dokumen legacy tanpa mediaSettings tampil muted di situs; mengaktifkan autoplay tidak boleh diam-diam membunyikannya.
  assert.deepEqual(payload.mediaSettings, { autoplay: true, muted: true, ratio: "auto" });
  assert.equal("name" in payload, false);
  assert.equal("description" in payload, false);
});

// ---------- Instagram: hanya media, bukan widget penuh ----------
test("mediaInfo mengenali postingan, Reels, dan tautan dengan username/parameter pelacak", () => {
  const post = mediaInfo("https://www.instagram.com/p/DAbCdEfGhIj/?igsh=abc123&utm_source=ig_web");
  assert.equal(post.kind, "instagram");
  if (post.kind === "instagram") {
    assert.equal(post.igType, "post");
    assert.equal(post.shortcode, "DAbCdEfGhIj");
    assert.equal(post.embedUrl, "https://www.instagram.com/p/DAbCdEfGhIj/embed/"); // tanpa /captioned/ & tanpa parameter pelacak
  }
  const reel = mediaInfo("https://instagram.com/reel/CxYz_12-ab/");
  assert.equal(reel.kind === "instagram" && reel.igType, "reel");
  const reels = mediaInfo("https://www.instagram.com/reels/CxYz_12-ab/");
  assert.equal(reels.kind === "instagram" && reels.igType, "reel");
  const user = mediaInfo("https://www.instagram.com/pillarians/p/DAbCdEfGhIj/");
  assert.equal(user.kind === "instagram" && user.shortcode, "DAbCdEfGhIj");
});

test("tautan Instagram non-media (profil, story) bukan embed", () => {
  assert.equal(mediaInfo("https://www.instagram.com/pillarians/").kind, "link");
  assert.equal(mediaInfo("https://www.instagram.com/stories/pillarians/123/").kind, "link");
  assert.equal(mediaInfo("https://evil.example/p/DAbCdEfGhIj/").kind, "link");
  assert.equal(mediaInfo("https://instagram.com.evil.example/p/DAbCdEfGhIj/").kind, "link"); // host harus persis
  assert.equal(parseInstagram(new URL("https://www.instagram.com/explore/")), null);
});

test("cleanPastedUrl merapikan link Instagram dan membiarkan URL lain", () => {
  assert.equal(cleanPastedUrl("  instagram.com/p/DAbCdEfGhIj/?igsh=zzz "), "https://www.instagram.com/p/DAbCdEfGhIj/");
  assert.equal(cleanPastedUrl("https://www.instagram.com/reel/CxYz_12-ab/?utm_source=x"), "https://www.instagram.com/reel/CxYz_12-ab/");
  assert.equal(cleanPastedUrl("https://images.unsplash.com/photo-1?w=800"), "https://images.unsplash.com/photo-1?w=800");
  assert.equal(cleanPastedUrl("   "), "");
});

test("rasio: auto memakai bawaan konteks, pilihan admin menjadi aspect-ratio CSS", () => {
  assert.equal(ratioCss("auto"), undefined);
  assert.equal(ratioCss(undefined), undefined);
  assert.equal(ratioCss("4:5"), "4 / 5");
  assert.equal(ratioCss("9:16"), "9 / 16");
  assert.equal(instagramDefaultRatio("post"), "1 / 1");
  assert.equal(instagramDefaultRatio("reel"), "9 / 16");
  assert.equal(isMediaRatio("16:9"), true);
  assert.equal(isMediaRatio("7:3"), false);
});

test("imageOnly: OG/JSON-LD tidak boleh berisi link Instagram atau video", () => {
  assert.equal(imageOnly("https://www.instagram.com/p/DAbCdEfGhIj/"), undefined);
  assert.equal(imageOnly("https://youtu.be/dQw4w9WgXcQ"), undefined);
  assert.equal(imageOnly("https://images.unsplash.com/photo-1"), "https://images.unsplash.com/photo-1");
  assert.equal(imageOnly(""), undefined);
});

test("normalizeProject: rasio tersimpan dibaca, nilai asing jatuh ke auto", () => {
  assert.equal(normalizeProject("a", { title: "X", mediaSettings: { ratio: "4:5" } }).mediaSettings.ratio, "4:5");
  assert.equal(normalizeProject("a", { title: "X", mediaSettings: { ratio: "7:3" } }).mediaSettings.ratio, "auto");
});

test("editor: mengubah rasio saja mengirim mediaSettings lengkap; link IG dirapikan saat simpan", () => {
  const initial = toFormValues("projects", { title: "Gedung", mediaSettings: { autoplay: false, muted: true } });
  assert.equal(initial["mediaSettings.ratio"], "auto");
  const payload = buildPayload("projects", { ...initial, "mediaSettings.ratio": "9:16" }, initial, { isSuper: false });
  assert.deepEqual(payload.mediaSettings, { autoplay: false, muted: true, ratio: "9:16" });

  const created = buildPayload("projects", { ...initial, title: "Baru", cover: "instagram.com/reel/CxYz_12-ab/?igsh=1", gallery: "https://www.instagram.com/p/DAbCdEfGhIj/?igsh=2\nhttps://a.id/1.jpg" }, null, { isSuper: false });
  assert.equal(created.cover, "https://www.instagram.com/reel/CxYz_12-ab/");
  assert.deepEqual(created.gallery, ["https://www.instagram.com/p/DAbCdEfGhIj/", "https://a.id/1.jpg"]);
});

test("validateForm: media menerima link Instagram tanpa skema, menolak http dan rasio asing", () => {
  const base = toFormValues("projects", { title: "Gedung" });
  assert.deepEqual(validateForm("projects", { ...base, cover: "instagram.com/p/DAbCdEfGhIj/" }, { isSuper: false }), {});
  assert.ok(validateForm("projects", { ...base, cover: "http://a.id/x.jpg" }, { isSuper: false }).cover);
  assert.ok(validateForm("projects", { ...base, gallery: "https://a.id/1.jpg\nbukan-url" }, { isSuper: false }).gallery);
  assert.ok(validateForm("projects", { ...base, "mediaSettings.ratio": "7:3" }, { isSuper: false })["mediaSettings.ratio"]);
});

// ---------- Pengaturan per media ----------
test("resolveMedia: pengaturan satu media menimpa bawaan, media lain tetap ikut bawaan", () => {
  const defaults = { autoplay: false, muted: true, ratio: "auto" as const };
  const config = [
    { url: "https://youtu.be/dQw4w9WgXcQ", ratio: "16:9" as const, autoplay: true, muted: false },
    { url: "https://www.instagram.com/p/DAbCdEfGhIj/", ratio: "1:1" as const },
  ];
  assert.deepEqual(resolveMedia(defaults, config, "https://youtu.be/dQw4w9WgXcQ"), { ratio: "16 / 9", autoplay: true, muted: false });
  assert.deepEqual(resolveMedia(defaults, config, "https://www.instagram.com/p/DAbCdEfGhIj/"), { ratio: "1 / 1", autoplay: false, muted: true });
  assert.deepEqual(resolveMedia(defaults, config, "https://a.id/x.jpg"), { ratio: undefined, autoplay: false, muted: true });
  assert.equal(resolveMedia({ ...defaults, ratio: "4:3" }, config, "https://a.id/x.jpg").ratio, "4 / 3");
});

test("pruneMediaConfig membuang media yang sudah dihapus dan entri tanpa penyimpangan", () => {
  const out = pruneMediaConfig([
    { url: "https://a.id/1.jpg", ratio: "auto" },
    { url: "https://a.id/2.jpg", ratio: "4:5" },
    { url: "https://a.id/gone.jpg", ratio: "1:1" },
    { url: "https://a.id/2.jpg", ratio: "9:16" },
  ], ["https://a.id/1.jpg", "https://a.id/2.jpg"]);
  assert.deepEqual(out, [{ url: "https://a.id/2.jpg", ratio: "4:5" }]);
});

test("editor: pengaturan per media tersimpan sebagai array dan roundtrip", () => {
  const doc = { title: "X", cover: "https://youtu.be/dQw4w9WgXcQ", gallery: ["https://a.id/1.jpg"], mediaConfig: [{ url: "https://youtu.be/dQw4w9WgXcQ", ratio: "16:9", autoplay: true }] };
  const init = toFormValues("projects", doc);
  assert.deepEqual(JSON.parse(String(init.mediaConfig)), doc.mediaConfig);
  const next = JSON.stringify([...doc.mediaConfig, { url: "https://a.id/1.jpg", ratio: "1:1" }, { url: "https://a.id/dihapus.jpg", ratio: "4:5" }]);
  const payload = buildPayload("projects", { ...init, mediaConfig: next }, init, { isSuper: false });
  assert.deepEqual(payload.mediaConfig, [{ url: "https://youtu.be/dQw4w9WgXcQ", ratio: "16:9", autoplay: true }, { url: "https://a.id/1.jpg", ratio: "1:1" }]);
  assert.equal(normalizeProject("a", { title: "X", ...doc }).mediaConfig[0]!.autoplay, true);
  // create tanpa pengaturan khusus tidak mengirim mediaConfig
  assert.equal("mediaConfig" in buildPayload("projects", { ...toFormValues("projects", null), title: "B" }, null, { isSuper: false }), false);
});
