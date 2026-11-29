"use client";

import { SITE_URL } from "../../lib/site";

type Tone = "ok" | "warn" | "bad" | "idle";

/** Penghitung karakter berwarna: hijau = ideal, kuning = kurang/hampir lewat, merah = melewati batas. */
export function CharCounter({ length, ideal, max }: { length: number; ideal: [number, number]; max: number }) {
  const tone: Tone = length === 0 ? "idle" : length > max ? "bad" : length >= ideal[0] && length <= ideal[1] ? "ok" : "warn";
  const note = length === 0 ? "kosong" : length > max ? "terlalu panjang" : length < ideal[0] ? "agak pendek" : length > ideal[1] ? "mungkin terpotong" : "ideal";
  return (
    <span className={`adm-counter is-${tone}`} aria-live="polite">
      {length}/{ideal[1]} · {note}
    </span>
  );
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Simulasi tampilan hasil pencarian Google agar admin melihat dampak isiannya. */
export function SerpPreview({ title, description, path }: { title: string; description: string; path: string }) {
  const host = SITE_URL.replace(/^https?:\/\//, "");
  const crumbs = path.split("/").filter(Boolean).join(" › ");
  return (
    <figure className="adm-serp" aria-label="Pratinjau hasil pencarian Google">
      <figcaption>Tampilan di Google</figcaption>
      <div className="adm-serp-url">{host}{crumbs ? ` › ${crumbs}` : ""}</div>
      <div className="adm-serp-title">{clip(title || "Judul halaman Anda", 60)}</div>
      <div className="adm-serp-desc">{clip(description || "Deskripsi akan muncul di sini. Tulis 1–2 kalimat yang menjelaskan isi halaman.", 160)}</div>
    </figure>
  );
}
