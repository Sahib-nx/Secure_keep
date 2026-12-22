"use client";

import * as React from "react";
import { toast } from "sonner";
import { CLIPBOARD_CLEAR_MS } from "@/lib/constants";

async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(area);
  if (!ok) throw new Error("Copy failed");
}

/**
 * Copies text and shows a toast. Sensitive clipboard entries are cleared after a delay
 * when the browser lets us confirm the clipboard still holds our value.
 */
export function useCopy() {
  const timers = React.useRef<Array<ReturnType<typeof setTimeout>>>([]);

  React.useEffect(() => {
    const list = timers.current;
    return () => {
      for (const timer of list) clearTimeout(timer);
    };
  }, []);

  const copy = React.useCallback(async (text: string, label = "Copied", options?: { sensitive?: boolean }) => {
    if (!text) {
      toast.error("Nothing to copy yet.");
      return;
    }
    try {
      await writeClipboard(text);
    } catch {
      toast.error("Could not copy", { description: "Select the text and copy it manually." });
      return;
    }
    toast.success(label, {
      icon: <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success/15 text-success">✓</span>,
      description: options?.sensitive
        ? `The clipboard clears in ${Math.round(CLIPBOARD_CLEAR_MS / 1000)} seconds if it still holds this value.`
        : undefined,
    });
    if (options?.sensitive) {
      const timer = setTimeout(async () => {
        try {
          if (navigator.clipboard && window.isSecureContext) {
            const current = await navigator.clipboard.readText();
            if (current === text) await navigator.clipboard.writeText("");
          }
        } catch {
          // Reading the clipboard can require permission. Skip clearing in that case.
        }
      }, CLIPBOARD_CLEAR_MS);
      timers.current.push(timer);
    }
  }, []);

  return { copy };
}
