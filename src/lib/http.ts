/**
 * Best-effort client IP extraction from proxy headers (Railway/Vercel set
 * `x-forwarded-for`). Never trust this for security decisions — only used
 * here because iCard's IPGPurchase requires a CustomerIP field.
 */
export function getClientIp(request: Request): string | undefined {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim();
  }
  return request.headers.get("x-real-ip") ?? undefined;
}

/**
 * Reads one cookie from the raw `Cookie` request header — not `next/headers`'s
 * `cookies()`, which only works inside Next's own request-scoped rendering
 * (throws "called outside a request scope" when a route handler is invoked
 * directly, as in a unit test). A plain `Request` always carries its cookies
 * in this header regardless of how the handler is invoked.
 */
export function getCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separatorIndex = part.indexOf("=");
    if (separatorIndex === -1) continue;
    const key = part.slice(0, separatorIndex).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(separatorIndex + 1).trim());
    }
  }
  return undefined;
}
