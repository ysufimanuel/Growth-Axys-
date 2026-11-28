import { z } from "zod";
import { requireActor } from "../../../../../lib/server/auth";
import { handle, HttpError, json, rateLimit, readBody } from "../../../../../lib/server/http";

export const runtime = "nodejs";

const inputSchema = z.strictObject({ url: z.string().url().max(2048) });

function normalizeInstagramUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "URL Instagram tidak valid.");
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "instagram.com" && host !== "instagr.am") {
    throw new HttpError(400, "Gunakan link instagram.com yang valid.");
  }
  const match = url.pathname.match(/^\/(p|reel|tv)\/([A-Za-z0-9_-]+)\/?$/);
  if (!match) {
    throw new HttpError(400, "Link harus berupa postingan, Reel, atau video Instagram.");
  }
  return "https://www.instagram.com/" + match[1] + "/" + match[2] + "/";
}

/**
 * Validasi dan normalisasi URL saja. Caption/thumbnail tidak diambil dari oEmbed:
 * CMS menampilkan postingan melalui embed resmi dan menyimpan deskripsi yang
 * dimasukkan admin secara manual.
 */
export const POST = handle(async (req: Request) => {
  const actor = await requireActor(req, { permission: "content.edit" });
  rateLimit("instagram-import:" + actor.uid, 15, 60_000);
  const input = await readBody(req, inputSchema);
  const url = normalizeInstagramUrl(input.url);
  return json({ url, embedUrl: url + "embed/" });
});
