import Link from "next/link";
import { requirePageActor } from "../../../../lib/server/admin-page";
import { adminDb } from "../../../../lib/server/firebase-admin";
import { CONTENT_TYPES, type ContentType } from "../../../../lib/server/content-schemas";
import { LiquidGlass } from "../../../../components/admin/liquid-glass";

export const dynamic = "force-dynamic";

const labels: Record<ContentType, string> = { projects: "Proyek", services: "Layanan", articles: "Artikel", certifications: "Sertifikasi" };
const prefix: Record<ContentType, string> = { projects: "proyek", services: "layanan", articles: "artikel", certifications: "sertifikasi" };

type Tone = "ok" | "warn";
interface Check { label: string; tone: Tone }

/** Penilaian sederhana & transparan per baris (panjang judul/deskripsi, gambar). Bukan skor peringkat. */
function checksFor(r: { seoTitle: string; description: string; ogImage: string }): Check[] {
  const t = r.seoTitle.trim().length;
  const d = r.description.trim().length;
  return [
    t === 0 ? { label: "Judul: kosong (memakai judul konten)", tone: "warn" } : t > 65 ? { label: `Judul: ${t} karakter, terlalu panjang`, tone: "warn" } : { label: "Judul: baik", tone: "ok" },
    d === 0 ? { label: "Deskripsi: belum diisi", tone: "warn" } : d < 70 ? { label: `Deskripsi: ${d} karakter, terlalu pendek`, tone: "warn" } : d > 160 ? { label: `Deskripsi: ${d} karakter, mungkin terpotong`, tone: "warn" } : { label: "Deskripsi: baik", tone: "ok" },
    r.ogImage ? { label: "Gambar bagikan: ada", tone: "ok" } : { label: "Gambar bagikan: belum ada", tone: "warn" },
  ];
}

export default async function PageSeoPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  await requirePageActor("seo.page");
  const onlyTodo = (await searchParams).filter === "todo";
  const groups = await Promise.all(CONTENT_TYPES.map(async (type) => {
    const snap = await adminDb().collection(type).get();
    const rows = snap.docs.map((doc) => {
      const data = doc.data();
      const seo = (data.seo ?? {}) as Record<string, unknown>;
      const row = { id: doc.id, title: String(data.title ?? data.name ?? doc.id), slug: String(data.slug ?? doc.id), seoTitle: String(seo.title ?? ""), description: String(seo.description ?? ""), ogImage: String(seo.ogImage ?? "") };
      const checks = checksFor(row);
      return { ...row, checks, todo: checks.some((c) => c.tone === "warn") };
    });
    // Yang perlu dilengkapi tampil lebih dulu agar langsung terlihat apa yang harus dikerjakan.
    rows.sort((a, b) => Number(b.todo) - Number(a.todo) || a.title.localeCompare(b.title));
    return { type, rows };
  }));
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const todo = groups.reduce((n, g) => n + g.rows.filter((r) => r.todo).length, 0);
  const shown = groups.map((g) => ({ ...g, rows: onlyTodo ? g.rows.filter((r) => r.todo) : g.rows }));

  return <>
    <div className="adm-pagehead"><div><h1>SEO halaman</h1><p>Periksa judul, deskripsi, dan gambar bagikan setiap halaman. Klik “Perbaiki” untuk membuka editor di tab SEO.</p></div></div>
    <div className="adm-grid adm-grid-kpi">
      <LiquidGlass as="article" className="adm-card adm-stat"><span className="adm-stat-label">Total konten</span><strong className="adm-stat-value">{total}</strong></LiquidGlass>
      <LiquidGlass as="article" className="adm-card adm-stat"><span className="adm-stat-label">Sudah baik</span><strong className="adm-stat-value">{total - todo}</strong></LiquidGlass>
      <LiquidGlass as="article" className="adm-card adm-stat"><span className="adm-stat-label">Perlu diperbaiki</span><strong className="adm-stat-value">{todo}</strong></LiquidGlass>
    </div>
    <div className="adm-seo-filter" role="group" aria-label="Filter">
      <Link className={`adm-btn adm-btn-sm${!onlyTodo ? " adm-btn-primary" : ""}`} href="/admin/seo" aria-current={!onlyTodo ? "true" : undefined}>Semua ({total})</Link>
      <Link className={`adm-btn adm-btn-sm${onlyTodo ? " adm-btn-primary" : ""}`} href="/admin/seo?filter=todo" aria-current={onlyTodo ? "true" : undefined}>Perlu diperbaiki ({todo})</Link>
    </div>
    {shown.map(({ type, rows }) => rows.length === 0 && onlyTodo ? null : <LiquidGlass as="section" className="adm-card adm-seo-group" key={type}>
      <h2>{labels[type]}</h2>
      {rows.length === 0 ? <p className="adm-hint">Belum ada konten.</p> : <ul className="adm-seo-list">{rows.map((row) => (
        <li className="adm-seo-row" key={row.id}>
          <div>
            <strong>{row.title}</strong>
            <small>/{prefix[type]}/{row.slug}</small>
          </div>
          <Link className={`adm-btn adm-btn-sm${row.todo ? " adm-btn-primary" : ""}`} href={`/admin/content/${type}/${row.id}`}>{row.todo ? "Perbaiki" : "Edit"}</Link>
          <div className="adm-seo-chips">{row.checks.map((c) => <span key={c.label} className={`adm-seo-chip is-${c.tone}`}>{c.tone === "ok" ? "✓" : "!"} {c.label}</span>)}</div>
        </li>
      ))}</ul>}
    </LiquidGlass>)}
    {onlyTodo && todo === 0 ? <LiquidGlass as="section" className="adm-card"><div className="adm-empty"><h2>Semua halaman sudah baik 🎉</h2><p>Tidak ada metadata yang perlu diperbaiki.</p></div></LiquidGlass> : null}
    <p className="adm-hint">Dihitung dari dokumen tersimpan saat halaman dimuat. Ini pemeriksaan kelengkapan metadata, bukan laporan peringkat atau indeks Google. Canonical/noindex hanya untuk Superadmin.</p>
  </>;
}
