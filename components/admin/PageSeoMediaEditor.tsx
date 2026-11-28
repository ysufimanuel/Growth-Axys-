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
};

const ratios = ["1 / 1", "4 / 5", "3 / 4", "2 / 3", "3 / 2", "9 / 16", "16 / 9", "1.91 / 1", "1 / 2.1", "3 / 1"];

export function PageSeoMediaEditor({ type, id, instagramUrl: initialUrl, mediaRatio: initialRatio, description: initialDescription }: Props) {
  const toast = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [ratio, setRatio] = useState(ratios.includes(initialRatio) ? initialRatio : "4 / 5");
  const [description, setDescription] = useState(initialDescription);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function saveMedia() {
    setBusy(true);
    setError("");
    try {
      const imported = await adminFetch<{ url: string; embedUrl: string }>("/api/admin/instagram/import", {
        method: "POST", body: { url: url.trim() },
      });
      if (!imported.ok || !imported.data) throw new Error(imported.error || "URL Instagram tidak valid.");

      const saved = await adminFetch(`/api/admin/content/${type}/${id}`, {
        method: "PATCH",
        body: {
          instagramUrl: imported.data.url,
          mediaRatio: ratio,
          seo: { description: description.trim() },
        },
      });
      if (!saved.ok) throw new Error(saved.error || "Media dan deskripsi gagal disimpan.");
      setUrl(imported.data.url);
      toast("ok", "Link Instagram, rasio, dan deskripsi SEO berhasil disimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan media Instagram.");
    } finally {
      setBusy(false);
    }
  }

  async function saveDescription() {
    setBusy(true);
    setError("");
    try {
      const saved = await adminFetch(`/api/admin/content/${type}/${id}`, {
        method: "PATCH", body: { seo: { description: description.trim() } },
      });
      if (!saved.ok) throw new Error(saved.error || "Deskripsi gagal disimpan.");
      toast("ok", "Deskripsi SEO berhasil disimpan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan deskripsi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-card" style={{ padding: "1rem", margin: ".5rem 0 1rem" }}>
      <strong>Media Instagram & rasio</strong>
      <p className="adm-hint">Tempel link postingan publik untuk menampilkannya di halaman website. Caption Instagram tidak diambil oleh oEmbed; tempel caption secara manual ke deskripsi SEO di bawah.</p>
      <div className="adm-formgrid">
        <div className="adm-field adm-span">
          <label htmlFor={`ig-${id}`}>URL postingan Instagram</label>
          <input id={`ig-${id}`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.instagram.com/p/..." />
        </div>
        <div className="adm-field">
          <label htmlFor={`ratio-${id}`}>Rasio tampilan media</label>
          <select id={`ratio-${id}`} value={ratio} onChange={(e) => setRatio(e.target.value)}>
            {ratios.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
        <div className="adm-field adm-span">
          <label htmlFor={`ig-description-${id}`}>Deskripsi SEO / caption</label>
          <textarea id={`ig-description-${id}`} rows={4} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tempel caption dari tim sosmed di sini (maks. 300 karakter untuk deskripsi SEO)." />
          <small className="adm-hint">{description.length}/300 karakter. Caption panjang tetap dapat disimpan di uraian konten melalui editor konten.</small>
        </div>
        <div className="adm-actions" style={{ alignItems: "end" }}>
          <button type="button" className="adm-btn" disabled={busy} onClick={() => void saveDescription()}>Simpan deskripsi</button>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy || !url.trim()} onClick={() => void saveMedia()}>{busy ? "Menyimpan…" : "Simpan media & rasio"}</button>
        </div>
      </div>
      {error ? <p className="adm-field-error" role="alert">{error}</p> : null}
    </div>
  );
}
