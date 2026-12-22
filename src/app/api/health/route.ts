import type { NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    return jsonOk({ ok: mongoose.connection.readyState === 1 });
  });
}
