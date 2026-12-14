import "server-only";
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { canUseAdminDemo } from "../demo-mode";

const COOKIE = "twa_admin_demo";
let processSecret: string | undefined;
function secret() {
  if (process.env.ADMIN_DEMO_SECRET) return process.env.ADMIN_DEMO_SECRET;
  if (process.env.VERCEL_ENV === "production") return "";
  processSecret ??= randomBytes(32).toString("hex");
  return processSecret;
}
function signature(value: string) { return createHmac("sha256", secret()).update(value).digest("hex"); }
export function signDemoRole(role: "owner" | "staff") {
  const value = `${role}.${Date.now()}`;
  return `${value}.${signature(value)}`;
}
export function verifyDemoToken(token: string | undefined, now = Date.now()): "owner" | "staff" | null {
  if (!token || !secret() || !canUseAdminDemo(process.env)) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !["owner", "staff"].includes(parts[0])) return null;
  const value = `${parts[0]}.${parts[1]}`;
  const timestamp = Number(parts[1]);
  if (!Number.isFinite(timestamp) || now - timestamp > 12 * 60 * 60 * 1000 || timestamp > now + 60_000) return null;
  const expected = Buffer.from(signature(value));
  const received = Buffer.from(parts[2]);
  return expected.length === received.length && timingSafeEqual(expected, received) ? parts[0] as "owner" | "staff" : null;
}
export async function readDemoRole() {
  const jar = await cookies();
  return verifyDemoToken(jar.get(COOKIE)?.value);
}
export async function writeDemoCookie(role: "owner" | "staff") {
  const jar = await cookies();
  jar.set(COOKIE, signDemoRole(role), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: 60 * 60 * 12 });
}
export async function clearDemoCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}
