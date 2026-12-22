import type { Metadata } from "next";
import { CredentialForm } from "@/components/vault/credential-form";

export const metadata: Metadata = { title: "Add credential" };

export default function NewCredentialPage() {
  return <CredentialForm mode="new" />;
}
