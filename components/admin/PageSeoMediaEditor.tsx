"use client";

import { useState } from "react";
import { adminFetch } from "./api";
import { useToast } from "./Toast";

type ContentType = "projects" | "services" | "articles";
type Props = {
  type: ContentType;
  id: string;
  instagramUrl: string;
  mediaRatio: string;
  description: string;
  mediaUrl: string;
};

const ratios = ["1 / 1", "4 / 5", "3 / 4", "2 / 3", "3 / 2", "9 / 16", "16 / 9", "1.91 / 1", "1 / 2.1", "3 / 1"];

export function PageSeoMediaEditor({ type, id, instagramUrl: initialInstagramUrl, mediaRatio: initialRatio, description: initialDescription, mediaUrl: initialMediaUrl }: Props) {
  const toast = useToast();
  const [instagramUrl, setInstagramUrl] = useState(initialInstagramUrl);
  const [mediaUrl, setMediaUrl] = useState(initialMediaUrl);
  const [ratio, setRatio] = useState(ratios.includes(initialRatio) ? initialRatio : "4 / 5");
  const [description, setDescription] = useState(initialDescription);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      let normalizedInstagramUrl = instagramUrl.trim();
      if (normalizedInstagramUrl) {
        const imported = await adminFetch<{ url: string }>("/api/admin/instagram/import", {
          method: "POST", body: { url: normalizedInstagramUrl },
        });
        if (!imported.ok || !imported.data) throw new Error(imported.error || "URL Instagram tidak valid.");
        normalizedInstagramUrl = imported.data.url;
      }
      const mediaField = type === "projects" ? "cover" : "image";
      const body = {
        ...(mediaUrl.trim() ? { [mediaField]: mediaUrl.trim() } : {}),
        ...(normalizedInstagramUrl ? { instagramUrl: normalizedInstagramUrl } : {}),
        mediaRatio: ratio,
        seo: { description: description.trim() },
      };
      const saved = await adminFetch("/api/admin/content/" + type + "/" + id, { method: "PATCH", body });
      if (!saved.ok) throw new Error(saved.error || "Media gagal disimpan.");
      setInstagramUrl(normalizedInstagramUrl);
      toast("ok", "Media foto/video, link sumber Instagram, rasio, dan deskripsi berhasil disimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan media.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-card" style={{ padding: "1rem", margin: ".5rem 0 1rem" }}>
      <strong>Media foto/video & sumber Instagram</strong>
      <p className="adm-hint">Website hanya menampilkan file foto/video. Tempel URL file langsung dari Media Library atau unggah file dari tim sosmed. Link Instagram disimpan sebagai sumber, bukan ditampilkan sebagai iframe.</p>
      <div className="adm-formgrid">
        <div className="adm-field adm-span">
          <label htmlFor={"media-url-" + id}>URL file foto/video</label>
          <input id={"media-url-" + id} type="url" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://.../foto-proyek.jpg" />
          <small className="adm-hint">Gunakan URL file langsung (JPG, PNG, WebP, MP4, atau WebM), bukan URL halaman Instagram.</small>
        </div>
        <div className="adm-field adm-span">
          <label htmlFor={"ig-" + id}>Link sumber postingan Instagram (opsional)</label>
          <input id={"ig-" + id} type="url" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} placeholder="https://www.instagram.com/p/..." />
        </div>
        <div className="adm-field">
          <label htmlFor={"ratio-" + id}>Rasio tampilan media</label>
          <select id={"ratio-" + id} value={ratio} onChange={(e) => setRatio(e.target.value)}>
            {ratios.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
        <div className="adm-field adm-span">
          <label htmlFor={"ig-description-" + id}>Deskripsi SEO / caption</label>
          <textarea id={"ig-description-" + id} rows={4} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tempel caption dari tim sosmed di sini (maks. 300 karakter)." />
          <small className="adm-hint">{description.length}/300 karakter. Uraian proyek lengkap tetap diedit di editor konten.</small>
        </div>
        <div className="adm-actions" style={{ alignItems: "end" }}>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Menyimpan…" : "Simpan media & deskripsi"}</button>
        </div>
      </div>
      {error ? <p className="adm-field-error" role="alert">{error}</p> : null}
    </div>
  );
}
