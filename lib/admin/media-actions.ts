"use server";
import "server-only";
import { createAdminSessionClient } from "../supabase/admin-session";
import { requireStaff } from "./auth";
import common from "../../messages/admin/common.json";

const MAX_BYTES = 8 * 1024 * 1024;
function validImage(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (mime === "image/webp") return String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (mime === "image/avif") return String.fromCharCode(...bytes.slice(4, 12)).includes("ftyp") && /avif|avis/.test(String.fromCharCode(...bytes.slice(8, 16)));
  return false;
}
export async function uploadAdminImage(formData: FormData): Promise<{ ok: true; path: string; url: string } | { ok: false; error: string }> {
  const identity = await requireStaff();
  if (identity.mode === "demo") return { ok: false, error: common.demoReadOnly };
  const file = formData.get("file");
  const prefix = String(formData.get("prefix") ?? "").replace(/^\/+|\/+$/g, "");
  if (!(file instanceof File) || file.size < 1 || file.size > MAX_BYTES) return { ok: false, error: common.uploadInvalid };
  const segments = prefix.split("/");
  if (!prefix || segments.some((segment) => !/^[a-zA-Z0-9_-]+$/.test(segment)) || (identity.role === "staff" && segments[0] !== "trips")) return { ok: false, error: common.uploadInvalid };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validImage(bytes, file.type)) return { ok: false, error: common.uploadInvalid };
  const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" } as Record<string, string>)[file.type];
  const path = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const client = await createAdminSessionClient();
  const { error } = await client.storage.from("public-media").upload(path, bytes, { contentType: file.type, upsert: false });
  return error ? { ok: false, error: common.uploadFailed } : { ok: true, path, url: client.storage.from("public-media").getPublicUrl(path).data.publicUrl };
}
