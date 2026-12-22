import type { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { connectDB } from "@/lib/server/db";
import { apiRoute, jsonOk } from "@/lib/server/http";
import { SharedCredential, User, VaultEntry } from "@/lib/server/models";
import type { SharedByMeEntry } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return apiRoute(req, async () => {
    await connectDB();
    const auth = await requireAuth();

    const shares = await SharedCredential.find({ ownerId: auth.userId }).sort({ createdAt: -1 }).lean();
    if (shares.length === 0) return jsonOk({ shared: [] satisfies SharedByMeEntry[] });

    const entryIds = Array.from(new Set(shares.map((s) => s.vaultEntryId)));
    const owned = await VaultEntry.find({ _id: { $in: entryIds }, ownerId: auth.userId })
      .select("_id")
      .lean();
    const ownedSet = new Set(owned.map((e) => e._id));

    const recipientIds = Array.from(new Set(shares.map((s) => String(s.recipientId))));
    const recipients = await User.find({ _id: { $in: recipientIds } })
      .select("name email")
      .lean();
    const recipientMap = new Map(recipients.map((u) => [String(u._id), u]));

    const grouped = new Map<string, SharedByMeEntry>();
    for (const share of shares) {
      if (!ownedSet.has(share.vaultEntryId)) continue;
      const recipient = recipientMap.get(String(share.recipientId));
      if (!recipient) continue;
      const entry = grouped.get(share.vaultEntryId) ?? { entryId: share.vaultEntryId, shares: [] };
      entry.shares.push({
        recipientId: String(recipient._id),
        name: recipient.name,
        email: recipient.email,
        sharedAt: new Date(share.createdAt).toISOString(),
      });
      grouped.set(share.vaultEntryId, entry);
    }

    return jsonOk({ shared: Array.from(grouped.values()) });
  });
}
