"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ArchiveActionState } from "../archive-actions";

export type ProposalContact = {
  honorific_title: string | null;
  first_name: string;
  last_name: string;
  institutional_role: string | null;
  institution: string | null;
  office_name: string | null;
  city: string | null;
  country: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
};

function validId(id: number) {
  return Number.isSafeInteger(id) && id > 0;
}

export async function proposalContactAction(eventId: number, proposalId: number): Promise<ProposalContact | null> {
  const profile = await requireProfile();
  if (profile.role !== "authorizer" || !validId(eventId) || !validId(proposalId)) return null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_proposal_contact", {
    p_event_id: eventId, p_proposal_id: proposalId,
  }).maybeSingle<ProposalContact>();
  if (error) throw error;
  return data;
}

export async function decideInvitationProposalAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireProfile();
  if (profile.role !== "authorizer") {
    return { status: "error", message: "Operazione riservata agli autorizzatori." };
  }

  const eventId = Number(formData.get("eventId"));
  const approved = formData.getAll("approved").map(Number);
  const excluded = formData.getAll("excluded").map(Number);
  const ids = [...approved, ...excluded];
  if (!validId(eventId) || !ids.length || !ids.every(validId) || new Set(ids).size !== ids.length) {
    return { status: "error", message: "Controlla le scelte e riprova." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("review_invitation_proposals", {
      p_event_id: eventId,
      p_approved: approved,
      p_excluded: excluded,
      p_note: String(formData.get("decisionNote") ?? "").trim() || null,
    });
    if (error?.message === "STALE_PROPOSALS") {
      return { status: "error", message: "La lista è cambiata. Nessuna modifica salvata. Aggiorna la pagina." };
    }
    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/proposals");
    revalidatePath(`/dashboard/proposals/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/build`);
    return {
      status: "success",
      message: `Scelte salvate. Da invitare ${approved.length} · Da escludere ${excluded.length}.`,
    };
  } catch (error) {
    console.error("Proposal decision failed", error);
    return { status: "error", message: "Salvataggio non confermato. Aggiorna la pagina prima di riprovare." };
  }
}
