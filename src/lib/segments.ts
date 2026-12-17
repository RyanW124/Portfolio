/**
 * The ways /admin can split its charts: browser, device type and country, worked out on the
 * server from the request (user agent, and the country Vercel adds from the address). Only these
 * coarse labels are stored with each count; never the user agent or the address itself.
 */
export const DIMS = ["browser", "device", "country"] as const;
export type Dim = (typeof DIMS)[number];
export type Segment = Record<Dim, string>;

export const DIM_LABELS: Record<Dim, string> = { browser: "Browser", device: "Device", country: "Country" };

export const isDim = (d: unknown): d is Dim => typeof d === "string" && (DIMS as readonly string[]).includes(d);

export function browserOf(ua: string): string {
  if (/SamsungBrowser\//.test(ua)) return "Samsung Internet";
  if (/Edg(A|iOS)?\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/Firefox\/|FxiOS\//.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

export function deviceOf(ua: string, mobileHint: string | null): string {
  if (/iPad|Tablet|PlayBook|Silk/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return "Tablet";
  if (mobileHint === "?1" || /Mobi|iPhone|iPod|Android/.test(ua)) return "Mobile";
  return "Desktop";
}

/** Two-letter country code from Vercel's geolocation header, or "Unknown" (local dev, or no header). */
export function countryOf(h: Headers): string {
  const c = h.get("x-vercel-ip-country")?.toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(c) ? c : "Unknown";
}

export function segmentOf(h: Headers): Segment {
  const ua = h.get("user-agent") ?? "";
  return { browser: browserOf(ua), device: deviceOf(ua, h.get("sec-ch-ua-mobile")), country: countryOf(h) };
}

const regionNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

/** A readable name for a segment value (country codes become country names). */
export function segmentLabel(dim: Dim, value: string): string {
  if (dim !== "country" || value === "Unknown") return value;
  try {
    return regionNames?.of(value) ?? value;
  } catch {
    return value;
  }
}
