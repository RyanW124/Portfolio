/**
 * The admin activity log: sign-ins (and failed attempts), sign-outs, résumé uploads and restores,
 * newest first, last 200 kept. In the same Redis store and namespaces as the counters. Server only.
 *
 * Each entry keeps the address (the admin's own, or whoever tried the key), the rough location
 * Vercel reports for it, and a short browser and OS name.
 */
import { headers } from "next/headers";
import { clientKeyFromHeaders } from "./clientIp";
import { currentNamespace, redis, type Namespace } from "./demoRunStore";

export type AdminAction = "sign-in" | "sign-in-failed" | "sign-out" | "resume-upload" | "resume-restore";

export type LogEntry = {
  /** ms since epoch */
  t: number;
  action: AdminAction;
  detail?: string;
  ip: string;
  place?: string;
  device?: string;
};

const KEEP = 200;
const key = (ns: Namespace) => `admin:${ns}:log`;

/** "Chrome on Windows"-style name from a user agent. */
function deviceName(ua: string): string | undefined {
  if (!ua) return undefined;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /curl\//i.test(ua) ? "curl" : "Other browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

function placeName(h: Headers): string | undefined {
  const dec = (s: string | null) => (s ? decodeURIComponent(s) : "");
  const parts = [dec(h.get("x-vercel-ip-city")), h.get("x-vercel-ip-country-region") ?? "", h.get("x-vercel-ip-country") ?? ""].filter(Boolean);
  return parts.length ? parts.join(", ") : undefined;
}

/** Appends an entry for the current request. Never throws: logging must not block an admin action. */
export async function logAdmin(action: AdminAction, detail?: string): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    const h = await headers();
    const entry: LogEntry = {
      t: Date.now(),
      action,
      ...(detail ? { detail } : {}),
      ip: clientKeyFromHeaders(h),
      place: placeName(h),
      device: deviceName(h.get("user-agent") ?? ""),
    };
    const p = r.pipeline();
    p.lpush(key(currentNamespace()), JSON.stringify(entry));
    p.ltrim(key(currentNamespace()), 0, KEEP - 1);
    await p.exec();
  } catch (err) {
    console.error("admin log: failed to write", action, err);
  }
}

export async function readAdminLog(ns: Namespace, limit = 50): Promise<LogEntry[] | null> {
  const r = redis();
  if (!r) return null;
  const raw = await r.lrange<unknown>(key(ns), 0, limit - 1);
  return raw
    .map((x) => {
      try {
        return (typeof x === "string" ? JSON.parse(x) : x) as LogEntry;
      } catch {
        return null;
      }
    })
    .filter((x): x is LogEntry => !!x && typeof x.t === "number");
}
