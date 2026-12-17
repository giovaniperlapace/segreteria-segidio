import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ProposalReview, type ProposalRecord } from "./proposal-review";

export const dynamic = "force-dynamic";

export default async function ProposalsPage() {
  const profile = await requireProfile();
  if (profile.role !== "authorizer") {
    return (
      <main className="min-h-screen bg-[#f5f7fb] px-6 py-8">
        <div className="mx-auto max-w-4xl">
          <Link href="/dashboard" className="text-sm font-semibold text-[#d43c2f] hover:underline">← Dashboard</Link>
          <p className="mt-8 rounded-2xl bg-white p-6 text-slate-600">La coda approvazioni è riservata agli autorizzatori.</p>
        </div>
      </main>
    );
  }

  const supabase = await createSupabaseServerClient();
  const proposals = await fetchAllSupabaseRows<ProposalRecord>(() => supabase
    .rpc("my_invitation_proposals")
    .order("status")
    .order("event_starts_at")
    .order("contact_name")
    .order("id"));

  return (
    <main className="min-h-screen bg-[#f5f7fb] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8">
          <Link href="/dashboard" className="text-sm font-semibold text-[#d43c2f] hover:underline">← Dashboard</Link>
          <h1 className="mt-3 text-3xl font-semibold text-[#1b3272]">Proposte di invito</h1>
          <p className="mt-2 text-sm text-slate-600">
            Seleziona uno o più nomi per evento e scegli se approvarli o escluderli.
            Gli altri restano in attesa. Il manager gestisce l’invio degli inviti.
          </p>
        </header>
        <ProposalReview proposals={proposals} />
      </div>
    </main>
  );
}
