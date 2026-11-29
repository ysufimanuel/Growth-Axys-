"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { checkContent } from "../../lib/core/content-checks";
import { buildPayload, FIELDS, toFormValues, validateForm, type ContentType, type FieldDef, type FormValues } from "../../lib/core/content-fields";
import { cleanPastedUrl, isMediaRatio, type MediaConfigItem, type MediaRatio } from "../../lib/core/media";
import { adminFetch } from "./api";
import { ConfirmDialog } from "./ConfirmDialog";
import { GalleryField, MediaUrlField, RatioPicker, type PerMedia } from "./MediaFields";
import { CharCounter, SerpPreview } from "./SeoTools";
import { StatusBadge } from "./StatusBadge";
import { useToast } from "./Toast";

type Status = "draft" | "published" | "archived";
interface Props {
  type: ContentType;
  singular: string;
  /** null = buat baru */
  doc: (Record<string, unknown> & { id: string; publishStatus: Status }) | null;
  caps: { isSuper: boolean; publish: boolean; archive: boolean; restore: boolean; remove: boolean };
}

type Group = FieldDef["group"];
const GROUPS: Record<Group, { tab: string; title: string; intro: string }> = {
  main: { tab: "Isi", title: "Isi utama", intro: "Mulai dari sini: tulis judul dan isi. Bagian lain boleh diisi nanti." },
  detail: { tab: "Detail", title: "Detail pendukung", intro: "Informasi tambahan yang tampil di samping isi utama." },
  media: { tab: "Media", title: "Foto & video", intro: "Tempel link foto, video, YouTube, atau postingan Instagram. Untuk Instagram, hanya foto/videonya yang ditampilkan." },
  geo: { tab: "Kualitas", title: "Penulis & sumber", intro: "Menunjukkan siapa penulis, peninjau, dan sumber data. Ini membangun kepercayaan pembaca dan mesin pencari." },
  seo: { tab: "SEO", title: "Tampil di Google", intro: "Atur judul & deskripsi di hasil pencarian serta gambar saat tautan dibagikan." },
};

const PUBLIC_PREFIX: Record<ContentType, string | null> = { projects: "/proyek", services: "/layanan", articles: "/artikel", certifications: null };
const TIPS_KEY = "adm-editor-tips-dismissed";

const slugPreview = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function Field({ f, value, error, disabled, onChange, extra }: { f: FieldDef; value: string | boolean; error?: string; disabled: boolean; onChange: (v: string | boolean) => void; extra?: ReactNode }) {
  const id = useId();
  const hintId = `${id}-h`;
  const errId = `${id}-e`;
  const describedBy = [f.hint ? hintId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined;
  const common = { id, disabled, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy, "aria-required": f.required || undefined, placeholder: f.placeholder };

  if (f.kind === "checkbox") {
    return (
      <div className={`adm-field${f.span ? " adm-span" : ""}`}>
        <label className="adm-check" htmlFor={id}>
          <input {...common} placeholder={undefined} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> {f.label}
        </label>
        {f.hint ? <span id={hintId} className="adm-hint">{f.hint}</span> : null}
      </div>
    );
  }
  const str = String(value);
  const wide = f.span || f.kind === "textarea" || f.kind === "lines" || f.kind === "sources";
  return (
    <div className={`adm-field${wide ? " adm-span" : ""}`}>
      <label htmlFor={id}>{f.label}{f.required ? <span aria-hidden="true"> *</span> : <span className="adm-opt"> (opsional)</span>}</label>
      {f.kind === "textarea" || f.kind === "lines" || f.kind === "sources" ? (
        <textarea {...common} value={str} rows={f.kind === "textarea" ? (f.max && f.max <= 400 ? 4 : 8) : 5} onChange={(e) => onChange(e.target.value)} />
      ) : f.kind === "select" ? (
        <select {...common} value={str} onChange={(e) => onChange(e.target.value)}>
          <option value="">— pilih —</option>
          {f.options!.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input {...common} type={f.kind === "url" ? "url" : f.kind === "number" ? "text" : f.kind === "date" ? "date" : "text"} inputMode={f.kind === "number" ? "numeric" : undefined} value={str} onChange={(e) => onChange(e.target.value)} />
      )}
      {extra}
      {f.hint ? <span id={hintId} className="adm-hint">{f.hint}</span> : null}
      {error ? <span id={errId} className="adm-field-error" role="alert">{error}</span> : null}
    </div>
  );
}

export function ContentEditor({ type, singular, doc, caps }: Props) {
  const router = useRouter();
  const toast = useToast();
  const initial = useMemo(() => toFormValues(type, doc), [type, doc]);
  const [values, setValues] = useState<FormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: "slug" | Status | "delete" }>(null);
  const [showTips, setShowTips] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);

  const status = doc?.publishStatus ?? "draft";
  const readOnly = status === "archived";
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const fields = FIELDS[type].filter((f) => !f.superOnly || caps.isSuper);
  const groups = (Object.keys(GROUPS) as Group[]).map((g) => ({ g, fields: fields.filter((f) => f.group === g) })).filter((x) => x.fields.length);
  const [active, setActive] = useState<Group>(groups[0]?.g ?? "main");
  const ratio: MediaRatio = isMediaRatio(values["mediaSettings.ratio"]) ? (values["mediaSettings.ratio"] as MediaRatio) : "auto";

  // Pengaturan per media (hanya proyek): disimpan sebagai JSON di form, dikirim sebagai array.
  const perMedia: PerMedia | undefined = useMemo(() => {
    if (!("mediaConfig" in values)) return undefined;
    let config: MediaConfigItem[] = [];
    try { const v = JSON.parse(String(values.mediaConfig || "[]")); if (Array.isArray(v)) config = v; } catch { /* abaikan */ }
    const urls = [cleanPastedUrl(String(values.cover ?? "")), ...String(values.gallery ?? "").split("\n").map(cleanPastedUrl)].filter(Boolean);
    return {
      config,
      urls,
      defaults: { autoplay: values["mediaSettings.autoplay"] === true, muted: values["mediaSettings.muted"] !== false, ratio },
      onChange: (next) => setValues((s) => ({ ...s, mediaConfig: JSON.stringify(next) })),
    };
  }, [values, ratio]);

  // Panduan singkat untuk pengguna baru: tampil sampai ditutup (disimpan per-browser, aman bila storage tidak tersedia).
  useEffect(() => {
    try { setShowTips(localStorage.getItem(TIPS_KEY) !== "1"); } catch { setShowTips(true); }
  }, []);
  const dismissTips = () => { setShowTips(false); try { localStorage.setItem(TIPS_KEY, "1"); } catch { /* abaikan */ } };

  // Peringatan sebelum meninggalkan halaman bila ada perubahan belum disimpan.
  useEffect(() => {
    if (!dirty || readOnly) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, readOnly]);

  const set = (name: string, v: string | boolean) => setValues((s) => ({ ...s, [name]: v }));
  const str = (name: string) => String(values[name] ?? "");

  // Kelengkapan live: memakai aturan yang sama dengan server (checkContent) agar tidak berbeda hasilnya.
  const title = str("title") || str("name");
  const body = str("scope") || str("content");
  const hasMedia = Boolean(str("cover") || str("image"));
  const sourcesCount = str("sources").split("\n").filter((l) => l.trim()).length;
  const checks = useMemo(() => type === "certifications" ? [] : checkContent({
    title,
    body,
    seoTitle: str("seo.title"),
    seoDescription: str("seo.description") || str("summary") || str("excerpt"),
    hasImage: hasMedia,
    imageAlt: str("imageAlt"),
    isArticle: type === "articles",
    sources: sourcesCount,
    reviewed: Boolean(str("reviewerName") && str("reviewedAt")),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [type, values]);
  const TOTAL_CHECKS = type === "articles" ? 6 : 4; // jumlah maksimum saran yang bisa muncul dari checkContent
  const score = Math.max(0, Math.round(((TOTAL_CHECKS - checks.length) / TOTAL_CHECKS) * 100));

  const errorGroups = new Set(groups.filter(({ fields: fs }) => fs.some((f) => errors[f.name])).map((x) => x.g));

  async function save(redirectConfirmed = false) {
    const errs = validateForm(type, values, { isSuper: caps.isSuper });
    setErrors(errs);
    setFormError(null);
    if (Object.keys(errs).length) {
      const first = groups.find(({ fields: fs }) => fs.some((f) => errs[f.name]));
      if (first) {
        setActive(first.g);
        // Fokus ke isian bermasalah pertama setelah tab tampil.
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      }
      setFormError(`Ada ${Object.keys(errs).length} isian yang perlu diperbaiki (ditandai merah).`);
      return;
    }
    const payload = buildPayload(type, values, doc ? initial : null, { isSuper: caps.isSuper });
    if (doc && Object.keys(payload).length === 0) { toast("ok", "Tidak ada perubahan."); return; }
    setBusy(true);
    const res = doc
      ? await adminFetch<{ id?: string; warnings: string[] }>(`/api/admin/content/${type}/${doc.id}`, { method: "PATCH", body: redirectConfirmed ? { ...payload, redirectConfirmed: true } : payload })
      : await adminFetch<{ id?: string; warnings: string[] }>(`/api/admin/content/${type}`, { method: "POST", body: payload });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) {
      if (res.code === "SLUG_CHANGE_NEEDS_CONFIRMATION") return setConfirm({ kind: "slug" });
      setFormError(res.error);
      toast("error", res.error ?? "Gagal menyimpan.");
      return;
    }
    toast("ok", doc ? "Perubahan disimpan." : `${singular[0]!.toUpperCase() + singular.slice(1)} dibuat sebagai draft. Lengkapi lalu terbitkan.`);
    if (!doc) return router.replace(`/admin/content/${type}/${res.data?.id ?? ""}`);
    setWarnings(res.data?.warnings ?? []);
    router.refresh();
  }

  async function changeStatus(to: Status) {
    if (!doc) return;
    setBusy(true);
    const res = await adminFetch<{ warnings: string[] }>(`/api/admin/content/${type}/${doc.id}/status`, { method: "POST", body: { to } });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) { toast("error", res.error ?? "Gagal mengubah status."); return; }
    setWarnings(res.data?.warnings ?? []);
    toast("ok", to === "published" ? "Konten diterbitkan." : to === "archived" ? "Konten diarsipkan." : "Konten dikembalikan ke draft.");
    router.refresh();
  }

  async function remove() {
    if (!doc) return;
    setBusy(true);
    const res = await adminFetch(`/api/admin/content/${type}/${doc.id}`, { method: "DELETE" });
    setBusy(false);
    setConfirm(null);
    if (!res.ok) { toast("error", res.error ?? "Gagal menghapus."); return; }
    toast("ok", "Konten dihapus permanen.");
    router.replace(`/admin/content/${type}`);
  }

  function onSubmit(e: FormEvent) { e.preventDefault(); if (!readOnly) void save(); }
  const closeMenu = () => { if (menuRef.current) menuRef.current.open = false; };

  const prefix = PUBLIC_PREFIX[type];
  const slugForUrl = slugPreview(str("slug")) || slugPreview(title) || "…";

  function renderField(f: FieldDef) {
    const v = values[f.name] ?? "";
    const err = errors[f.name];
    if (f.kind === "mediaconfig") return null; // diedit lewat "Atur tampilan" pada tiap media
    if (f.kind === "media") {
      const fb = f.name === "cover" ? "16 / 10" : f.name === "seo.ogImage" ? "1.91 / 1" : "16 / 9";
      return <MediaUrlField key={f.name} label={f.label} value={String(v)} error={err} hint={f.hint} placeholder={f.placeholder} disabled={readOnly} ratio={f.name === "cover" ? ratio : undefined} perMedia={f.name === "cover" ? perMedia : undefined} fallbackRatio={fb} onChange={(x) => set(f.name, x)} />;
    }
    if (f.kind === "gallery") return <GalleryField key={f.name} label={f.label} value={String(v)} error={err} hint={f.hint} disabled={readOnly} ratio={ratio} perMedia={perMedia} onChange={(x) => set(f.name, x)} />;
    if (f.kind === "ratio") return <RatioPicker key={f.name} label={f.label} value={String(v)} hint={f.hint} disabled={readOnly} onChange={(x) => set(f.name, x)} />;

    let extra: ReactNode = null;
    if (f.name === "seo.title") {
      extra = (
        <span className="adm-fieldmeta">
          <CharCounter length={String(v).trim().length || title.trim().length} ideal={[30, 60]} max={120} />
          {!String(v).trim() && title.trim() && !readOnly ? <button type="button" className="adm-link" onClick={() => set("seo.title", title.trim().slice(0, 60))}>Pakai judul konten</button> : null}
        </span>
      );
    } else if (f.name === "seo.description") {
      const draft = (str("summary") || str("excerpt") || body).replace(/\s+/g, " ").trim().slice(0, 155);
      extra = (
        <span className="adm-fieldmeta">
          <CharCounter length={String(v).trim().length} ideal={[110, 160]} max={300} />
          {!String(v).trim() && draft && !readOnly ? <button type="button" className="adm-link" onClick={() => set("seo.description", draft)}>Buat dari isi konten</button> : null}
        </span>
      );
    } else if (f.name === "slug" && prefix) {
      extra = <span className="adm-urlprev" aria-live="polite">Alamat: <b>{prefix}/{slugForUrl}</b></span>;
    } else if (f.max && (f.kind === "text" || f.kind === "textarea") && f.max <= 400) {
      extra = <span className="adm-fieldmeta"><span className={`adm-counter ${String(v).length > f.max ? "is-bad" : "is-idle"}`}>{String(v).length}/{f.max}</span></span>;
    }
    return <Field key={f.name} f={f} value={v} error={err} disabled={readOnly} extra={extra} onChange={(x) => set(f.name, x)} />;
  }

  return (
    <>
      {readOnly ? <p className="adm-alert adm-alert-warn" role="status">Konten ini diarsipkan dan tidak dapat diubah. {caps.restore ? "Pulihkan ke draft untuk mengedit." : "Hanya Superadmin yang dapat memulihkannya."}</p> : null}
      {formError ? <p className="adm-alert adm-alert-error" role="alert">{formError}</p> : null}
      {warnings.length ? (
        <div className="adm-alert adm-alert-warn" role="status">
          Saran perbaikan kualitas:
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      ) : null}

      {showTips && !readOnly ? (
        <aside className="adm-tips" aria-label="Panduan singkat">
          <div>
            <b>Panduan 4 langkah</b>
            <ol>
              <li>Isi <b>judul</b> dan <b>isi</b> di tab “Isi”.</li>
              <li>Tambahkan <b>foto/video</b> di tab “Media” (link Instagram boleh).</li>
              <li>Cek tab <b>SEO</b> — lihat pratinjau Google.</li>
              <li>Klik <b>Simpan</b>, lalu <b>Terbitkan</b>.</li>
            </ol>
          </div>
          <button type="button" className="adm-btn adm-btn-sm" onClick={dismissTips}>Mengerti</button>
        </aside>
      ) : null}

      {type !== "certifications" ? (
        <details className="adm-health">
          <summary>
            <span className="adm-health-bar" aria-hidden="true"><i style={{ width: `${score}%` }} /></span>
            <span>Kelengkapan <b>{score}%</b>{checks.length ? ` · ${checks.length} saran` : " · siap terbit"}</span>
          </summary>
          {checks.length ? <ul>{checks.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="adm-hint">Semua pemeriksaan dasar terpenuhi.</p>}
        </details>
      ) : null}

      <form className="adm-form" onSubmit={onSubmit} noValidate>
        {groups.length > 1 ? (
          <div className="adm-tabs" role="tablist" aria-label="Bagian formulir">
            {groups.map(({ g }) => (
              <button key={g} type="button" role="tab" id={`tab-${g}`} aria-selected={active === g} aria-controls={`panel-${g}`} className={`adm-tab${active === g ? " is-on" : ""}`} onClick={() => setActive(g)}
                onKeyDown={(e) => {
                  const i = groups.findIndex((x) => x.g === g);
                  const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
                  if (n >= 0 && n < groups.length) { e.preventDefault(); setActive(groups[n]!.g); document.getElementById(`tab-${groups[n]!.g}`)?.focus(); }
                }}>
                {GROUPS[g].tab}{errorGroups.has(g) ? <span className="adm-tab-dot" role="img" aria-label="ada isian bermasalah" /> : null}
              </button>
            ))}
          </div>
        ) : null}

        {groups.map(({ g, fields: fs }) => (
          <fieldset key={g} id={`panel-${g}`} role={groups.length > 1 ? "tabpanel" : undefined} aria-labelledby={groups.length > 1 ? `tab-${g}` : undefined} className="adm-fieldset" disabled={readOnly} hidden={groups.length > 1 && active !== g}>
            <legend>{GROUPS[g].title}</legend>
            <p className="adm-intro">{GROUPS[g].intro}</p>
            {g === "seo" ? <SerpPreview title={str("seo.title") || title} description={str("seo.description") || str("summary") || str("excerpt")} path={prefix ? `${prefix}/${slugForUrl}` : ""} /> : null}
            <div className="adm-formgrid">{fs.map(renderField)}</div>
          </fieldset>
        ))}

        <div className="adm-stickybar">
          <span className="adm-stickybar-status">
            {doc ? <StatusBadge status={status} /> : <span className="adm-hint">Draft baru</span>}
            {dirty && !readOnly ? <span className="adm-unsaved">● Belum disimpan</span> : null}
          </span>
          <span className="adm-actions">
            {doc && status === "draft" && caps.publish ? <button type="button" className="adm-btn adm-btn-sm" disabled={busy || dirty} title={dirty ? "Simpan perubahan dulu" : undefined} onClick={() => setConfirm({ kind: "published" })}>Terbitkan</button> : null}
            {!readOnly ? <button type="submit" className="adm-btn adm-btn-sm adm-btn-primary" disabled={busy || (!!doc && !dirty)}>{busy ? "Menyimpan…" : doc ? "Simpan" : "Buat draft"}</button> : null}
            <details className="adm-menu" ref={menuRef}>
              <summary className="adm-btn adm-btn-sm" aria-label="Aksi lainnya">⋯<span className="adm-menu-label"> Lainnya</span></summary>
              <div className="adm-menu-panel" role="menu">
                <Link role="menuitem" href={`/admin/content/${type}`}>← Kembali ke daftar</Link>
                {doc ? <Link role="menuitem" href={`/admin/content/${type}/${doc.id}/preview`}>Pratinjau data</Link> : null}
                {doc && status === "published" && caps.publish ? <button type="button" role="menuitem" disabled={busy || dirty} onClick={() => { closeMenu(); setConfirm({ kind: "draft" }); }}>Tarik ke draft</button> : null}
                {doc && status !== "archived" && caps.archive ? <button type="button" role="menuitem" disabled={busy || dirty} onClick={() => { closeMenu(); setConfirm({ kind: "archived" }); }}>Arsipkan</button> : null}
                {doc && status === "archived" && caps.restore ? <button type="button" role="menuitem" disabled={busy} onClick={() => { closeMenu(); setConfirm({ kind: "draft" }); }}>Pulihkan ke draft</button> : null}
                {doc && status === "archived" && caps.remove ? <button type="button" role="menuitem" className="is-danger" disabled={busy} onClick={() => { closeMenu(); setConfirm({ kind: "delete" }); }}>Hapus permanen</button> : null}
              </div>
            </details>
          </span>
        </div>
      </form>

      <ConfirmDialog open={confirm?.kind === "slug"} title="Ubah slug konten terbit?" confirmLabel="Ubah & buat redirect" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => void save(true)}>
        <p>URL lama akan dialihkan permanen (308) ke URL baru agar tautan dan peringkat pencarian tidak putus.</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm?.kind === "published"} title="Terbitkan konten?" confirmLabel="Terbitkan" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => void changeStatus("published")}>
        <p>Konten akan tampil di website publik dan masuk sitemap (jika memenuhi syarat indeks).{checks.length ? ` Masih ada ${checks.length} saran kelengkapan — Anda tetap bisa menerbitkan.` : ""}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm?.kind === "draft"} title={status === "archived" ? "Pulihkan ke draft?" : "Tarik ke draft?"} confirmLabel={status === "archived" ? "Pulihkan" : "Tarik ke draft"} busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => void changeStatus("draft")}>
        <p>{status === "archived" ? "Konten dapat diedit lagi dan belum tampil di publik." : "Konten tidak lagi tampil di website publik."}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm?.kind === "archived"} title="Arsipkan konten?" confirmLabel="Arsipkan" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => void changeStatus("archived")}>
        <p>Konten disembunyikan dari website dan tidak dapat diedit. Hanya Superadmin yang dapat memulihkannya.</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirm?.kind === "delete"} danger title="Hapus permanen?" confirmLabel="Hapus permanen" busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => void remove()}>
        <p>Tindakan ini tidak dapat dibatalkan. Salinan terakhir tetap tersimpan di riwayat revisi.</p>
      </ConfirmDialog>
    </>
  );
}
