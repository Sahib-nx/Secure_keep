import type { NextRequest } from "next/server";
import { ApiError } from "./http";

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

/**
 * Returns the explicitly configured public origin (APP_URL), or null in
 * development when it is not set. In production a missing or unsafe APP_URL is
 * a configuration error: we refuse to derive the trusted origin from the
 * request's Host header, which a client or proxy could control.
 */
export function configuredOrigin(): string | null {
  const raw = process.env.APP_URL?.trim();
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      throw new ApiError(503, "Server configuration error.", "CONFIG");
    }
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(503, "Server configuration error.", "CONFIG");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ApiError(503, "Server configuration error.", "CONFIG");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && !isLoopbackHost(url.hostname)) {
    throw new ApiError(503, "Server configuration error.", "CONFIG");
  }
  return url.origin;
}

/** Origin from request headers. Only safe as a development fallback. */
export function originFromRequest(req: NextRequest): string | null {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.nextUrl.protocol.replace(/:$/, "");
  if (!host || (proto !== "http" && proto !== "https")) return null;
  try {
    const url = new URL(`${proto}://${host}`);
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Trusted public origin for WebAuthn, CSRF checks and email links.
 * Production always uses APP_URL. Development may fall back to the request host.
 */
export function publicOrigin(req: NextRequest): string {
  const configured = configuredOrigin();
  if (configured) return configured;
  const fromReq = originFromRequest(req);
  if (!fromReq) throw new ApiError(503, "Server configuration error.", "CONFIG");
  return fromReq;
}
