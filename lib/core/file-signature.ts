// Validasi "magic bytes" gambar. Modul murni (tanpa dependensi) agar mudah diuji.
// Content-Type dan ekstensi dikirim oleh klien sehingga tidak bisa dipercaya sendirian.

export type ImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/avif" | "image/gif";

export const EXT_BY_MIME: Record<ImageMime, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/avif": ["avif"],
  "image/gif": ["gif"],
};

/** Jumlah byte awal yang cukup untuk semua signature di bawah. */
export const SIGNATURE_BYTES = 16;

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Deteksi tipe gambar dari byte awal; null bila tidak dikenali. */
export function detectImageMime(b: Uint8Array): ImageMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return "image/gif";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(b, 8, 12))) return "image/avif";
  return null;
}

/** True bila isi file benar-benar sesuai Content-Type yang diklaim. */
export function matchesDeclaredMime(bytes: Uint8Array, declared: string): boolean {
  return detectImageMime(bytes) === declared;
}

export function extensionMatchesMime(ext: string, mime: string): boolean {
  return (EXT_BY_MIME[mime as ImageMime] ?? []).includes(ext.toLowerCase());
}

/** Path objek hasil `sign`: media/<uid>/<uuid>.<ext> — tanpa traversal atau segmen tambahan. */
export function isValidMediaObjectPath(path: string, uid: string): boolean {
  const re = /^media\/([^/]+)\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|avif|gif)$/;
  const m = re.exec(path);
  return Boolean(m) && m![1] === uid;
}
