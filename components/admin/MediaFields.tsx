"use client";

import { useId, useState, type ClipboardEvent } from "react";
import { cleanPastedUrl, mediaInfo, mediaKindLabel, MEDIA_RATIOS, pruneMediaConfig, RATIO_LABELS, ratioCss, type MediaConfigItem, type MediaRatio } from "../../lib/core/media";
import { Media } from "../Media";

/** Lencana jenis media + petunjuk singkat; memberi tahu pengguna bahwa link dikenali. */
function KindBadge({ url }: { url: string }) {
  if (!url.trim()) return null;
  const info = mediaInfo(cleanPastedUrl(url));
  const ok = info.kind !== "invalid" && info.kind !== "link";
  return (
    <span className={`adm-mkind${ok ? " is-ok" : " is-warn"}`} role="status">
      {ok ? "✓" : "!"} {mediaKindLabel(info)}
      {info.kind === "instagram" ? " · hanya foto/video yang tampil" : info.kind === "link" ? " · akan tampil sebagai tombol tautan" : ""}
    </span>
  );
}

/** Pratinjau memakai komponen yang sama dengan situs publik, sehingga yang terlihat = yang tampil. */
export function MediaPreview({ url, ratio, fallbackRatio = "16 / 10", alt = "Pratinjau media", compact }: { url: string; ratio?: MediaRatio; fallbackRatio?: string; alt?: string; compact?: boolean }) {
  const clean = cleanPastedUrl(url);
  if (!clean || mediaInfo(clean).kind === "invalid") return null;
  return (
    <div className={`adm-mprev${compact ? " is-compact" : ""}`}>
      <Media url={clean} alt={alt} ratio={ratioCss(ratio)} fallbackRatio={fallbackRatio} sizes="(max-width: 760px) 90vw, 420px" />
    </div>
  );
}

/** Pengaturan per media yang dibagikan editor ke cover dan tiap item galeri. */
export interface PerMedia {
  config: MediaConfigItem[];
  defaults: { autoplay: boolean; muted: boolean; ratio: MediaRatio };
  /** Semua URL media yang sedang dipakai (untuk membersihkan entri yatim). */
  urls: string[];
  onChange: (next: MediaConfigItem[]) => void;
}

/** Rasio efektif satu media: pengaturan khususnya, kalau tidak ada ikut bawaan. */
export const effectiveRatio = (pm: PerMedia | undefined, url: string): MediaRatio | undefined => {
  const c = pm?.config.find((x) => x.url === url)?.ratio;
  return c && c !== "auto" ? c : pm?.defaults.ratio;
};

/** Atur rasio, autoplay, dan mute untuk SATU media. Kosong = ikut pengaturan bawaan proyek. */
export function MediaItemSettings({ url, pm, disabled }: { url: string; pm: PerMedia; disabled: boolean }) {
  const id = useId();
  const clean = cleanPastedUrl(url);
  const info = mediaInfo(clean);
  const cur = pm.config.find((x) => x.url === clean);
  const isVideo = info.kind === "video" || info.kind === "youtube" || (info.kind === "embed" && /vimeo/i.test(info.embedUrl));
  const patch = (p: Partial<MediaConfigItem>) => {
    const rest = pm.config.filter((x) => x.url !== clean);
    pm.onChange(pruneMediaConfig([...rest, { ...(cur ?? { url: clean }), ...p, url: clean }], pm.urls));
  };
  const custom = Boolean(cur);
  if (info.kind === "invalid" || info.kind === "link") return null;
  return (
    <details className="adm-mset">
      <summary>Atur tampilan{custom ? <span className="adm-mset-dot" aria-label="memakai pengaturan khusus"> ●</span> : null}</summary>
      <div className="adm-mset-body">
        <label htmlFor={`${id}-r`}>Rasio media ini <span className="adm-hint">(bawaan: {pm.defaults.ratio === "auto" ? "otomatis" : pm.defaults.ratio})</span></label>
        <select id={`${id}-r`} disabled={disabled} value={cur?.ratio ?? "auto"} onChange={(e) => patch({ ratio: e.target.value as MediaRatio })}>
          <option value="auto">Bawaan</option>
          {MEDIA_RATIOS.filter((r) => r !== "auto").map((r) => <option key={r} value={r}>{r} · {RATIO_LABELS[r]}</option>)}
        </select>
        {info.kind === "instagram" ? <p className="adm-hint">Pilih sesuai bentuk postingan: persegi 1:1, potret 4:5, Reels 9:16. Jika footer Instagram masih terlihat di bawah, pilih rasio yang lebih pendek; jika fotonya terpotong, pilih yang lebih tinggi.</p> : null}
        {isVideo ? (
          <>
            <label className="adm-check"><input type="checkbox" disabled={disabled} checked={cur?.autoplay ?? pm.defaults.autoplay} onChange={(e) => patch({ autoplay: e.target.checked })} /> Autoplay</label>
            <label className="adm-check"><input type="checkbox" disabled={disabled} checked={cur?.muted ?? pm.defaults.muted} onChange={(e) => patch({ muted: e.target.checked })} /> Mute</label>
          </>
        ) : info.kind === "instagram" ? <p className="adm-hint">Autoplay/mute tidak tersedia untuk Instagram (dikontrol Instagram).</p> : null}
        {custom && !disabled ? <button type="button" className="adm-link" onClick={() => pm.onChange(pm.config.filter((x) => x.url !== clean))}>Kembalikan ke bawaan</button> : null}
      </div>
    </details>
  );
}

interface UrlProps {
  perMedia?: PerMedia;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  placeholder?: string;
  disabled: boolean;
  required?: boolean;
  ratio?: MediaRatio;
  fallbackRatio?: string;
  describedBy?: string;
  onChange: (v: string) => void;
}

/** Satu URL media: tempel link apa pun (foto, video, YouTube, Instagram). Link dirapikan otomatis saat ditempel. */
export function MediaUrlField({ label, value, error, hint, placeholder, disabled, required, ratio, fallbackRatio, perMedia, onChange }: UrlProps) {
  const id = useId();
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    const cleaned = cleanPastedUrl(text);
    if (text && cleaned !== text.trim()) {
      e.preventDefault();
      onChange(cleaned);
    }
  };
  return (
    <div className="adm-field adm-span">
      <label htmlFor={id}>{label}{required ? <span aria-hidden="true"> *</span> : null}</label>
      <div className="adm-inputrow">
        <input id={id} type="url" inputMode="url" autoComplete="off" disabled={disabled} value={value} placeholder={placeholder} aria-invalid={error ? true : undefined} aria-describedby={`${id}-h`} onPaste={onPaste} onChange={(e) => onChange(e.target.value)} onBlur={() => { const c = cleanPastedUrl(value); if (c !== value) onChange(c); }} />
        {value && !disabled ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => onChange("")}>Hapus</button> : null}
      </div>
      <KindBadge url={value} />
      <MediaPreview url={value} ratio={perMedia ? effectiveRatio(perMedia, cleanPastedUrl(value)) : ratio} fallbackRatio={fallbackRatio} />
      {perMedia && value.trim() ? <MediaItemSettings url={value} pm={perMedia} disabled={disabled} /> : null}
      {hint ? <span id={`${id}-h`} className="adm-hint">{hint}</span> : <span id={`${id}-h`} />}
      {error ? <span className="adm-field-error" role="alert">{error}</span> : null}
    </div>
  );
}

interface GalleryProps {
  perMedia?: PerMedia;
  label: string;
  value: string; // satu URL per baris (format penyimpanan tidak berubah)
  error?: string;
  hint?: string;
  disabled: boolean;
  ratio?: MediaRatio;
  onChange: (v: string) => void;
}

const toRows = (v: string) => v.split("\n").map((l) => l.trim()).filter(Boolean);

/** Galeri: daftar media dengan pratinjau, tambah satu per satu atau tempel banyak link sekaligus. */
export function GalleryField({ label, value, error, hint, disabled, ratio, perMedia, onChange }: GalleryProps) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const rows = toRows(value);
  const commit = (next: string[]) => onChange(next.join("\n"));

  function add(raw: string) {
    const items = raw.trim().split(/\s+/).map(cleanPastedUrl).filter(Boolean);
    if (!items.length) return;
    commit([...rows, ...items]);
    setDraft("");
  }
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    commit(next);
  };

  return (
    <div className="adm-field adm-span">
      <span className="adm-label" id={`${id}-l`}>{label} <span className="adm-count">{rows.length}/40</span></span>
      {rows.length ? (
        <ul className="adm-gallery" aria-labelledby={`${id}-l`}>
          {rows.map((url, i) => (
            <li key={`${url}-${i}`} className="adm-gallery-item">
              <MediaPreview url={url} ratio={perMedia ? effectiveRatio(perMedia, url) : ratio} fallbackRatio="4 / 3" alt={`Media ${i + 1}`} compact />
              <div className="adm-gallery-meta">
                <span className="adm-mkind is-ok" title={url}>#{i + 1} {mediaKindLabel(mediaInfo(url))}</span>
                {!disabled ? (
                  <span className="adm-gallery-actions">
                    <button type="button" className="adm-iconbtn" aria-label={`Geser media ${i + 1} ke depan`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" className="adm-iconbtn" aria-label={`Geser media ${i + 1} ke belakang`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" className="adm-iconbtn" aria-label={`Hapus media ${i + 1}`} onClick={() => commit(rows.filter((_, k) => k !== i))}>✕</button>
                  </span>
                ) : null}
              </div>
              {perMedia ? <MediaItemSettings url={url} pm={perMedia} disabled={disabled} /> : null}
            </li>
          ))}
        </ul>
      ) : <p className="adm-hint">Belum ada media. Tempel link di bawah.</p>}
      {!disabled ? (
        <div className="adm-inputrow">
          <input type="url" inputMode="url" aria-label="Tambah link media" placeholder="Tempel link foto, video, atau Instagram" value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/\s/.test(t.trim())) { e.preventDefault(); add(t); } }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(draft); } }} />
          <button type="button" className="adm-btn adm-btn-sm adm-btn-primary" disabled={!draft.trim()} onClick={() => add(draft)}>+ Tambah</button>
        </div>
      ) : null}
      {hint ? <span className="adm-hint">{hint}</span> : null}
      {error ? <span className="adm-field-error" role="alert">{error}</span> : null}
    </div>
  );
}

const RATIO_SHAPE: Record<MediaRatio, [number, number]> = {
  auto: [4, 3], "1:1": [1, 1], "4:5": [4, 5], "3:4": [3, 4], "4:3": [4, 3], "3:2": [3, 2], "16:10": [16, 10], "16:9": [16, 9], "9:16": [9, 16],
};

/** Pilihan rasio bergambar. Kontrol radio asli: dapat dipakai dengan keyboard & pembaca layar. */
export function RatioPicker({ label, value, hint, disabled, onChange }: { label: string; value: string; hint?: string; disabled: boolean; onChange: (v: string) => void }) {
  const name = useId();
  return (
    <fieldset className="adm-ratio adm-span" disabled={disabled}>
      <legend>{label}</legend>
      <div className="adm-ratio-grid">
        {MEDIA_RATIOS.map((r) => {
          const [w, h] = RATIO_SHAPE[r];
          const k = 26 / Math.max(w, h);
          return (
            <label key={r} className={`adm-ratio-opt${value === r ? " is-on" : ""}`}>
              <input type="radio" name={name} value={r} checked={value === r} onChange={() => onChange(r)} />
              <span className="adm-ratio-shape" aria-hidden="true"><i style={{ width: w * k, height: h * k, borderStyle: r === "auto" ? "dashed" : "solid" }} /></span>
              <b>{r === "auto" ? "Auto" : r}</b>
              <small>{RATIO_LABELS[r]}</small>
            </label>
          );
        })}
      </div>
      {hint ? <span className="adm-hint">{hint}</span> : null}
    </fieldset>
  );
}
