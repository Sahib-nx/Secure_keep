"use client";

import * as React from "react";
import { toast } from "sonner";
import { VAULT_AUTO_LOCK_MS } from "@/lib/constants";
import { apiFetch, ApiClientError } from "@/lib/api";
import { unwrapKeyring, type Keyring } from "@/lib/crypto/keyring";
import { derivePasswordKeys } from "@/lib/crypto/kdf";
import type { AuthResponse, KdfParams, PublicUser } from "@/lib/types";

export type AuthStatus = "loading" | "anonymous" | "locked" | "unlocked";

type AuthContextValue = {
  status: AuthStatus;
  user: PublicUser | null;
  keyring: Keyring | null;
  unlock: (password: string) => Promise<void>;
  establishSession: (data: AuthResponse, kek: CryptoKey) => Promise<void>;
  establishPasskeySession: (data: AuthResponse, nextKeyring: Keyring | null) => void;
  lock: () => void;
  logout: () => Promise<void>;
  setUser: (user: PublicUser) => void;
};

const AuthContext = React.createContext<AuthContextValue | null>(null);

export async function fetchKdfForEmail(email: string): Promise<KdfParams> {
  const data = await apiFetch<{ kdf: KdfParams }>(`/api/auth/kdf?email=${encodeURIComponent(email)}`);
  return data.kdf;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const [user, setUserState] = React.useState<PublicUser | null>(null);
  const [keyring, setKeyring] = React.useState<Keyring | null>(null);
  const userRef = React.useRef<PublicUser | null>(null);
  userRef.current = user;

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<AuthResponse>("/api/auth/me");
        if (cancelled) return;
        setUserState(data.user);
        setKeyring(null);
        setStatus("locked");
      } catch {
        if (cancelled) return;
        setUserState(null);
        setKeyring(null);
        setStatus("anonymous");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setUser = React.useCallback((next: PublicUser) => {
    setUserState(next);
    userRef.current = next;
  }, []);

  const establishSession = React.useCallback(async (data: AuthResponse, kek: CryptoKey) => {
    try {
      const nextKeyring = await unwrapKeyring(kek, data.envelopes);
      setUserState(data.user);
      userRef.current = data.user;
      setKeyring(nextKeyring);
      setStatus("unlocked");
    } catch {
      throw new Error("We could not unlock your encryption keys. Please sign in again.");
    }
  }, []);

  /**
   * Passkey sign-in creates the session on the server. The vault unlocks only if
   * this device held the wrapping key for that passkey. Otherwise the session is
   * active but the vault stays locked until the password is entered.
   */
  const establishPasskeySession = React.useCallback((data: AuthResponse, nextKeyring: Keyring | null) => {
    setUserState(data.user);
    userRef.current = data.user;
    if (nextKeyring) {
      setKeyring(nextKeyring);
      setStatus("unlocked");
    } else {
      setKeyring(null);
      setStatus("locked");
    }
  }, []);

  const unlock = React.useCallback(async (password: string) => {
    const current = userRef.current;
    if (!current) throw new Error("Sign in again to continue.");
    try {
      const kdf = await fetchKdfForEmail(current.email);
      const { kek } = await derivePasswordKeys(password, kdf);
      const data = await apiFetch<AuthResponse>("/api/auth/me");
      let nextKeyring: Keyring;
      try {
        nextKeyring = await unwrapKeyring(kek, data.envelopes);
      } catch {
        throw new Error("That password could not unlock your vault. Try again.");
      }
      setUserState(data.user);
      userRef.current = data.user;
      setKeyring(nextKeyring);
      setStatus("unlocked");
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        setUserState(null);
        setKeyring(null);
        setStatus("anonymous");
        throw new Error("Your session has ended. Please sign in again.");
      }
      throw error;
    }
  }, []);

  const lock = React.useCallback(() => {
    if (!userRef.current) return;
    setKeyring(null);
    setStatus("locked");
  }, []);

  const logout = React.useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear local state even if the request fails. The cookie expires on its own.
    } finally {
      setKeyring(null);
      setUserState(null);
      userRef.current = null;
      setStatus("anonymous");
    }
  }, []);

  // Automatic lock after inactivity. Keys and decrypted data are dropped from memory.
  React.useEffect(() => {
    if (status !== "unlocked") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setKeyring(null);
        setStatus("locked");
        toast.info("Vault locked", { description: "It locked after 15 minutes without activity." });
      }, VAULT_AUTO_LOCK_MS);
    };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "focusin"];
    for (const name of events) window.addEventListener(name, reset, { passive: true });
    reset();
    return () => {
      if (timer) clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, reset);
    };
  }, [status]);

  const value = React.useMemo<AuthContextValue>(
    () => ({ status, user, keyring, unlock, establishSession, establishPasskeySession, lock, logout, setUser }),
    [status, user, keyring, unlock, establishSession, establishPasskeySession, lock, logout, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
