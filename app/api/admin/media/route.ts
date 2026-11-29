import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getStorage } from "firebase-admin/storage";
import { FieldValue } from "firebase-admin/firestore";
import { writeAudit } from "../../../../lib/server/audit";
import { requireActor } from "../../../../lib/server/auth";
import { adminDb } from "../../../../lib/server/firebase-admin";
import { handle, HttpError, json, readBody, rateLimit } from "../../../../lib/server/http";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024;
const MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
function matchesImageSignature(bytes: Buffer, contentType: string): boolean {
  if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (contentType === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (contentType === "image/gif") return bytes.subarray(0, 6).toString("ascii") === "GIF87a" || bytes.subarray(0, 6).toString("ascii") === "GIF89a";
  if (contentType === "image/webp") return bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP";
  if (contentType === "image/avif") return bytes.subarray(4, 12).toString("ascii").startsWith("ftypavif") || bytes.subarray(4, 12).toString("ascii").startsWith("ftypavis");
  return false;
}

const EXTENSIONS: Record<string, Set<string>> = {
  "image/jpeg": new Set(["jpg", "jpeg"]),
  "image/png": new Set(["png"]),
  "image/webp": new Set(["webp"]),
  "image/avif": new Set(["avif"]),
  "image/gif": new Set(["gif"]),
};

const bucket = () => {
  const name = process.env.FIREBASE_STORAGE_BUCKET;
  if (!name) throw new HttpError(503, "FIREBASE_STORAGE_BUCKET belum dikonfigurasi.", "STORAGE_NOT_CONFIGURED");
  return getStorage().bucket(name);
};

export const GET = handle(async (req: Request) => {
  await requireActor(req, { permission: "media.manage" });
  const snap = await adminDb().collection("mediaAssets").orderBy("createdAt", "desc").limit(100).get();
  return json({ items: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
});

const signSchema = z.strictObject({
  action: z.literal("sign"),
  fileName: z.string().min(1).max(160),
  contentType: z.string().refine((v) => MIME.has(v), "Format file tidak didukung."),
  size: z.number().int().positive().max(MAX_BYTES),
});
const completeSchema = z.strictObject({
  action: z.literal("complete"),
  objectPath: z.string().min(1).max(500),
  fileName: z.string().min(1).max(160),
  contentType: z.string().refine((v) => MIME.has(v), "Format file tidak didukung."),
  size: z.number().int().positive().max(MAX_BYTES),
});

export const POST = handle(async (req: Request) => {
  const actor = await requireActor(req, { permission: "media.manage" });
  rateLimit(`media:${actor.uid}`, 30, 60_000);
  const raw = await req.clone().json().catch(() => null) as { action?: unknown } | null;
  if (raw?.action === "sign") {
    const input = await readBody(req, signSchema);
    const ext = input.fileName.split(".").pop()?.toLowerCase() ?? "";
    if (!EXTENSIONS[input.contentType]?.has(ext)) throw new HttpError(400, "Ekstensi file tidak sesuai dengan format media.");
    const objectPath = `media/${actor.uid}/${randomUUID()}.${ext}`;
    const file = bucket().file(objectPath);
    const [uploadUrl] = await file.getSignedUrl({
      version: "v4", action: "write", expires: Date.now() + 10 * 60 * 1000,
      contentType: input.contentType,
    });
    return json({ uploadUrl, objectPath });
  }
  if (raw?.action === "complete") {
    const input = await readBody(req, completeSchema);
    if (!input.objectPath.startsWith(`media/${actor.uid}/`)) throw new HttpError(403, "Lokasi file tidak valid.");
    const file = bucket().file(input.objectPath);
    const [exists] = await file.exists();
    if (!exists) throw new HttpError(400, "File belum ditemukan di Storage.");
    const [metadata] = await file.getMetadata();
    if (Number(metadata.size) !== input.size || metadata.contentType !== input.contentType || Number(metadata.size) > MAX_BYTES) {
      await file.delete({ ignoreNotFound: true });
      throw new HttpError(400, "Metadata file tidak cocok. Upload dibatalkan.");
    }
    const [head] = await file.download({ start: 0, end: 15 });
    if (!matchesImageSignature(head, input.contentType)) {
      await file.delete({ ignoreNotFound: true });
      throw new HttpError(400, "Isi file tidak sesuai dengan tipe gambar yang diizinkan.");
    }
    const token = randomUUID();
    await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: token } });
    const url = `https://firebasestorage.googleapis.com/v0/b/${bucket().name}/o/${encodeURIComponent(input.objectPath)}?alt=media&token=${token}`;
    const ref = await adminDb().collection("mediaAssets").add({
      name: input.fileName, contentType: input.contentType, size: input.size,
      objectPath: input.objectPath, url, createdBy: actor.uid, createdAt: FieldValue.serverTimestamp(),
    });
    await writeAudit(actor, "media.uploaded", "mediaAssets", ref.id, input.fileName);
    return json({ id: ref.id, url }, 201);
  }
  throw new HttpError(400, "Aksi media tidak dikenal.");
});
