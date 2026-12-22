import type { NextRequest } from "next/server";
import { ApiError } from "./http";

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

function configError(reason: string): ApiError {
  // Server-side only. The client gets a generic configuration error.
  console.error(`[config] ${reason}`);
  return new ApiError(503, "Server configuration error.", "CONFIG");
}

/**
 * Parses APP_URL. A missing scheme is added: https for public hosts, http for
 * loopback, so "my-app.vercel.app" or "localhost:3000" also work. A trailing
 * slash or path is ignored because only the origin is kept.
 */
function parseOrigin(raw: string): URL | null {
  let value = raw.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const host = value.split("/")[0].split(":")[0].toLowerCase();
    value = `${isLoopbackHost(host) ? "http" : "https"}://${value}`;
  }
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/**
 * Origin provided by Vercel itself. These system environment variables are set
 * on the server by Vercel (never by the client), so they are safe to trust.
 * Preview deployments have their own hostname; production uses the project's
 * production domain. Returns null outside Vercel.
 */
function vercelOrigin(): string | null {
  if (!process.env.VERCEL) return null;
  const host =
    process.env.VERCEL_ENV === "preview"
      ? process.env.VERCEL_URL
      : (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL);
  const value = host?.trim();
  if (!value || !/^[a-z0-9.-]+(:\d+)?$/i.test(value)) return null;
  return `https://${value}`;
}

/**
 * Returns the explicitly configured public origin (APP_URL), or null in
 * development when it is not set. In production a missing or unsafe APP_URL is
 * a configuration error: we refuse to derive the trusted origin from the
 * request's Host header, which a client or proxy could control. On Vercel the
 * server-provided deployment domain is used as a safe fallback when APP_URL is
 * not set (and for preview deployments, which have their own hostname).
 */
export function configuredOrigin(): string | null {
  if (process.env.VERCEL && process.env.VERCEL_ENV === "preview") {
    const preview = vercelOrigin();
    if (preview) return preview;
  }
  const raw = process.env.APP_URL?.trim();
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      const fallback = vercelOrigin();
      if (fallback) {
        console.warn(`[config] APP_URL is not set. Using the Vercel domain ${fallback}. Set APP_URL to your exact public origin, especially with a custom domain.`);
        return fallback;
      }
      throw configError(
        "APP_URL is not set. Add APP_URL with your public https origin (for example https://your-app.vercel.app) to the environment variables, then redeploy.",
      );
    }
    return null;
  }
  const url = parseOrigin(raw);
  if (!url) {
    throw configError(
      "APP_URL is not a valid URL. Use the full origin, for example https://your-app.vercel.app (no trailing slash or path).",
    );
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw configError("APP_URL must start with https:// (or http:// for localhost).");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:" && !isLoopbackHost(url.hostname)) {
    throw configError(
      `APP_URL uses http://${url.host} in production. Use https:// and the exact address from the browser, for example https://your-app.vercel.app.`,
    );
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
 * Production uses APP_URL (or the Vercel system domain when it is not set).
 * Development may fall back to the request host.
 */
export function publicOrigin(req: NextRequest): string {
  const configured = configuredOrigin();
  if (configured) return configured;
  const fromReq = originFromRequest(req);
  if (!fromReq) throw new ApiError(503, "Server configuration error.", "CONFIG");
  return fromReq;
}
