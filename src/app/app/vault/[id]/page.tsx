import type { Metadata } from "next";
import { CredentialForm } from "@/components/vault/credential-form";

export const metadata: Metadata = { title: "Edit credential" };

export default async function EditCredentialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CredentialForm mode="edit" entryId={id} />;
}
