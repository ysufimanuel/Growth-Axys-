// Port dari assets/js/media.js: klasifikasi URL media (gambar, video, embed).
// Modul murni; rendering dilakukan di komponen React.

export type InstagramKind = "post" | "reel";

export type MediaInfo =
  | { kind: "image"; src: string }
  | { kind: "video"; src: string }
  | { kind: "youtube"; embedUrl: string; previewUrl: string }
  | { kind: "instagram"; shortcode: string; igType: InstagramKind; embedUrl: string; href: string }
  | { kind: "embed"; embedUrl: string; label: string }
  | { kind: "link"; href: string; label: string }
  | { kind: "invalid" };

const IMAGE_EXT = /\.(avif|gif|jpe?g|png|webp)(?:$|[?#])/i; // SVG sengaja tidak dianggap gambar tepercaya
const VIDEO_EXT = /\.(mp4|webm|ogg|mov)(?:$|[?#])/i;

/* ---------- Rasio media ---------- */

export const MEDIA_RATIOS = ["auto", "1:1", "4:5", "3:4", "4:3", "3:2", "16:10", "16:9", "9:16"] as const;
export type MediaRatio = (typeof MEDIA_RATIOS)[number];

export const RATIO_LABELS: Record<MediaRatio, string> = {
  auto: "Otomatis",
  "1:1": "Persegi",
  "4:5": "Potret (Instagram)",
  "3:4": "Potret",
  "4:3": "Standar",
  "3:2": "Foto kamera",
  "16:10": "Lebar",
  "16:9": "Video lebar",
  "9:16": "Vertikal (Reels)",
};

export const isMediaRatio = (v: unknown): v is MediaRatio => typeof v === "string" && (MEDIA_RATIOS as readonly string[]).includes(v);

/** "4:5" -> "4 / 5" (nilai CSS aspect-ratio). "auto" -> undefined agar pemanggil memakai bawaan konteks. */
export function ratioCss(ratio: MediaRatio | undefined): string | undefined {
  if (!ratio || ratio === "auto") return undefined;
  return ratio.replace(":", " / ");
}

/** Rasio bawaan Instagram saat pengaturan "Otomatis": postingan 4:5, Reels 9:16. */
export const instagramDefaultRatio = (t: InstagramKind): string => (t === "reel" ? "9 / 16" : "4 / 5");

/* ---------- Instagram ---------- */

const IG_HOSTS = new Set(["instagram.com", "instagr.am"]);
const IG_PATH = /^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,})(?:\/|$)/;

/** Mengenali tautan postingan/Reels Instagram. Tautan profil, story, atau halaman lain -> null. */
export function parseInstagram(url: URL): { shortcode: string; igType: InstagramKind } | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!IG_HOSTS.has(host)) return null;
  const m = url.pathname.match(IG_PATH);
  if (!m) return null;
  return { shortcode: m[2]!, igType: m[1] === "p" ? "post" : "reel" };
}

/**
 * Merapikan teks hasil paste: spasi, skema yang hilang (instagram.com/...), dan parameter pelacak
 * Instagram (?igsh=, utm_*) dibuang. Tautan Instagram disimpan dalam bentuk kanonis.
 */
export function cleanPastedUrl(raw: string): string {
  let s = raw.trim();
  if (!s) return "";
  if (/^(www\.)?(instagram\.com|instagr\.am)\//i.test(s)) s = `https://${s}`;
  try {
    const url = new URL(s);
    const ig = url.protocol === "https:" ? parseInstagram(url) : null;
    if (ig) return `https://www.instagram.com/${ig.igType === "post" ? "p" : "reel"}/${ig.shortcode}/`;
  } catch {
    /* biarkan validasi form yang melaporkan */
  }
  return s;
}

/** Label singkat jenis media untuk lencana di editor. */
export function mediaKindLabel(info: MediaInfo): string {
  switch (info.kind) {
    case "image": return "Foto";
    case "video": return "Video";
    case "youtube": return "YouTube";
    case "instagram": return info.igType === "reel" ? "Instagram Reels" : "Instagram";
    case "embed": return info.label;
    case "link": return "Tautan biasa";
    default: return "Tidak valid";
  }
}

function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? null;
  if (host.endsWith("youtube.com") || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") return url.searchParams.get("v");
    return url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? null;
  }
  return null;
}

export function mediaInfo(rawUrl: string): MediaInfo {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { kind: "invalid" };
  }
  if (url.protocol !== "https:") return { kind: "invalid" };
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  const ig = parseInstagram(url);
  if (ig) {
    const seg = ig.igType === "post" ? "p" : "reel";
    return {
      kind: "instagram",
      shortcode: ig.shortcode,
      igType: ig.igType,
      // Tanpa /captioned/: tidak memuat keterangan; header/footer widget dipangkas oleh komponen Media.
      embedUrl: `https://www.instagram.com/${seg}/${ig.shortcode}/embed/`,
      href: `https://www.instagram.com/${seg}/${ig.shortcode}/`,
    };
  }

  const yt = youtubeId(url);
  if (yt && /^[a-zA-Z0-9_-]{6,}$/.test(yt)) {
    return {
      kind: "youtube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${yt}`,
      previewUrl: `https://img.youtube.com/vi/${yt}/hqdefault.jpg`,
    };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter(Boolean).pop();
    if (id && /^\d+$/.test(id)) return { kind: "embed", embedUrl: `https://player.vimeo.com/video/${id}`, label: "Vimeo video" };
  }
  if (host.endsWith("drive.google.com") || host.endsWith("docs.google.com")) {
    const id = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] ?? url.searchParams.get("id");
    if (id) return { kind: "embed", embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`, label: "Google Drive media" };
  }
  if (host.endsWith("pinterest.com") || host.endsWith("pin.it")) {
    const m = url.pathname.match(/\/pin\/(\d+)/);
    if (m) return { kind: "embed", embedUrl: `https://assets.pinterest.com/ext/embed.html?id=${m[1]}`, label: "Pinterest Pin" };
    return { kind: "link", href: url.href, label: "Pinterest" };
  }
  if (IMAGE_EXT.test(url.pathname + url.search) || host === "images.unsplash.com" || host === "i.pinimg.com" || host.endsWith("images.pexels.com")) {
    return { kind: "image", src: url.href };
  }
  if (VIDEO_EXT.test(url.pathname + url.search)) return { kind: "video", src: url.href };
  return { kind: "link", href: url.href, label: host };
}

/** URL gambar nyata (untuk Open Graph/JSON-LD). Link Instagram/video/tautan lain -> undefined. */
export function imageOnly(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const info = mediaInfo(raw);
  return info.kind === "image" ? info.src : undefined;
}

/** Gambar yang boleh dioptimasi next/image (host terdaftar di next.config). */
export function isOptimizableImageHost(src: string): boolean {
  try {
    return new URL(src).hostname === "images.unsplash.com";
  } catch {
    return false;
  }
}
