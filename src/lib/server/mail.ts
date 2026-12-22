import type { NextRequest } from "next/server";
import { ApiError } from "./http";
import { configuredOrigin, originFromRequest } from "./origin";

export type EmailMode = "resend" | "inline";

export function getEmailMode(): EmailMode {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "resend";
  if (process.env.EMAIL_DELIVERY === "inline" || process.env.NODE_ENV !== "production") return "inline";
  throw new ApiError(
    503,
    "Email delivery is not configured. Ask the site owner to set up email delivery.",
    "EMAIL_NOT_CONFIGURED",
  );
}

/** Public origin for links in email. Production requires APP_URL; development may use the request host. */
export function getAppOrigin(req: NextRequest): string {
  const origin = configuredOrigin() ?? originFromRequest(req) ?? req.nextUrl.origin;
  return origin.replace(/\/+$/, "");
}

async function sendWithResend(to: string, subject: string, text: string, html: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("Resend is not configured");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
  });
  if (!response.ok) throw new Error("Email provider rejected the message");
}

export async function sendVerificationEmail(
  req: NextRequest,
  to: string,
  name: string,
  verifyUrl: string,
): Promise<{ mode: EmailMode }> {
  const mode = getEmailMode();
  if (mode === "inline") return { mode };
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(verifyUrl);
  try {
    await sendWithResend(
      to,
      "Verify your Secure Keep account",
      `Hi ${name},\n\nConfirm your email to finish setting up Secure Keep:\n${verifyUrl}\n\nThis link expires in 24 hours. If you did not create this account, ignore this email.`,
      `<div style="font-family:ui-sans-serif,system-ui,sans-serif;color:#17211d;line-height:1.6;max-width:520px">
        <h1 style="font-size:22px;margin:0 0 12px">Confirm your email</h1>
        <p>Hi ${safeName},</p>
        <p>Confirm your email to finish setting up your family vault.</p>
        <p style="margin:24px 0"><a href="${safeUrl}" style="background:#163f34;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">Verify my email</a></p>
        <p style="color:#64716b;font-size:13px">This link expires in 24 hours. If the button does not work, paste this address into your browser:<br>${safeUrl}</p>
        <p style="color:#64716b;font-size:13px">If you did not create this account, ignore this email.</p>
      </div>`,
    );
    return { mode };
  } catch (error) {
    console.error("[mail] verification delivery failed", error instanceof Error ? error.name : "UnknownError");
    throw new ApiError(502, "We could not send the verification email. Please try again shortly.", "MAIL_FAILED");
  }
}

export async function sendFamilyInviteEmail(
  to: string,
  inviterName: string,
  familyName: string,
  inviteUrl: string,
): Promise<boolean> {
  let mode: EmailMode;
  try {
    mode = getEmailMode();
  } catch {
    return false;
  }
  if (mode === "inline") return false;
  try {
    await sendWithResend(
      to,
      `${inviterName} invited you to ${familyName} on Secure Keep`,
      `${inviterName} invited you to join ${familyName} on Secure Keep.\n\nOpen this link after you sign in or create your account:\n${inviteUrl}\n\nThis invitation expires in 7 days.`,
      `<div style="font-family:ui-sans-serif,system-ui,sans-serif;color:#17211d;line-height:1.6;max-width:520px">
        <h1 style="font-size:22px;margin:0 0 12px">Join ${escapeHtml(familyName)} on Secure Keep</h1>
        <p>${escapeHtml(inviterName)} invited you to the family group. After you join, you can share selected credentials with each other. Your own vault stays private.</p>
        <p style="margin:24px 0"><a href="${escapeHtml(inviteUrl)}" style="background:#163f34;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">Open invitation</a></p>
        <p style="color:#64716b;font-size:13px">This invitation expires in 7 days.</p>
      </div>`,
    );
    return true;
  } catch (error) {
    console.error("[mail] invite delivery failed", error instanceof Error ? error.name : "UnknownError");
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
