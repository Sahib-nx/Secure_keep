import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { Types } from "mongoose";
import { configuredOrigin, originFromRequest } from "./origin";

export class ApiError extends Error {
  status: number;
  code: string;
  headers?: Record<string, string>;

  constructor(status: number, message: string, code = "ERROR", headers?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export function jsonOk<T>(data: T, init?: { status?: number }): NextResponse {
  return NextResponse.json(data, { status: init?.status ?? 200, headers: NO_STORE_HEADERS });
}

/**
 * CSRF check for state-changing requests. The browser must send an Origin that
 * matches the trusted origin. Production requires APP_URL (a missing or invalid
 * value fails with a configuration error). In development APP_URL is optional
 * and the request host is used as a fallback.
 */
export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (!origin) throw new ApiError(403, "Request blocked for your safety.", "CSRF");
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") throw new ApiError(403, "Request blocked for your safety.", "CSRF");

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") throw new Error("bad scheme");
  } catch {
    throw new ApiError(403, "Request blocked for your safety.", "CSRF");
  }

  // Throws a 503 configuration error in production when APP_URL is missing or invalid.
  const allowed = configuredOrigin() ?? originFromRequest(req);
  if (!allowed || originUrl.origin !== allowed) {
    throw new ApiError(403, "Request blocked for your safety.", "CSRF");
  }
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Invalid request body.", "VALIDATION");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError(400, first?.message ?? "Invalid request.", "VALIDATION");
  }
  return parsed.data;
}

export function objectId(value: string, notFoundMessage = "Not found."): Types.ObjectId {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw new ApiError(404, notFoundMessage, "NOT_FOUND");
  return new Types.ObjectId(value);
}

/** Short server-side error summary with any MongoDB URI redacted. */
function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const message = error.message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, "[redacted-uri]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
  return message ? `${error.name}: ${message}` : error.name;
}

type Handler = (req: NextRequest) => Promise<NextResponse> | NextResponse;

/** Wraps a route handler: CSRF check, uniform errors, and no-store responses. */
export async function apiRoute(req: NextRequest, handler: Handler): Promise<NextResponse> {
  try {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) assertSameOrigin(req);
    const res = await handler(req);
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  } catch (error) {
    if (error instanceof ApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status, headers: { ...NO_STORE_HEADERS, ...(error.headers ?? {}) } },
      );
    }
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid request.", code: "VALIDATION" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    // Never log request bodies, credentials, or tokens.
    console.error(`[api] ${req.method} ${req.nextUrl.pathname} failed (${errorSummary(error)})`);
    return NextResponse.json(
      { error: "Something went wrong on our side. Please try again.", code: "INTERNAL" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
