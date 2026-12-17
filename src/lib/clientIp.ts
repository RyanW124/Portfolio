import { clientBucket } from "@/lib/animerec/malImport";

/** The caller's IP bucket (IPv4 address or IPv6 /64) as the hosting proxy reports it; Vercel sets both headers itself. */
export function clientKeyFromHeaders(h: Headers): string {
  const real = h.get("x-real-ip")?.trim();
  if (real) return clientBucket(real);
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd ? clientBucket(fwd) : "local";
}
