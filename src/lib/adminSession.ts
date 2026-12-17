/**
 * The admin session for /admin. Server only.
 *
 * Signing in with ADMIN_KEY (a Vercel env var, Production and Preview; .env.local for dev) sets
 * an httpOnly cookie holding an expiry and an HMAC of it keyed by ADMIN_KEY. Nothing is stored
 * server-side: changing ADMIN_KEY signs every session out.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "admin_session";
const SESSION_DAYS = 7;

const adminKey = () => process.env.ADMIN_KEY || null;

const digest = (s: string) => createHash("sha256").update(s).digest();
const sign = (key: string, exp: number) => createHmac("sha256", key).update(`admin:v1:${exp}`).digest("base64url");

/** Whether `given` is the admin key. Compares fixed-length digests, so timing leaks neither length nor content. */
export function keyMatches(given: string): boolean {
  const key = adminKey();
  return !!key && !!given && timingSafeEqual(digest(given), digest(key));
}

function validSession(value: string | undefined): boolean {
  const key = adminKey();
  if (!key || !value) return false;
  const [expStr, mac] = value.split(".");
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !mac) return false;
  return timingSafeEqual(digest(mac), digest(sign(key, exp)));
}

/** Whether this request carries a valid admin session. */
export async function isAdmin(): Promise<boolean> {
  return validSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Starts a session (call only after keyMatches). */
export async function startSession(): Promise<void> {
  const key = adminKey();
  if (!key) return;
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  (await cookies()).set(SESSION_COOKIE, `${exp}.${sign(key, exp)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/admin",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/admin", maxAge: 0 });
}
