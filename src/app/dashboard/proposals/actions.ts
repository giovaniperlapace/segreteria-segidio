"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ArchiveActionState } from "../archive-actions";

export async function decideInvitationProposalAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireProfile();
  if (profile.role !== "authorizer") {
    return { status: "error", message: "Operazione riservata agli autorizzatori." };
  }

  const ids = [...new Set(formData.getAll("proposalId").map(Number))];
  const eventId = Number(formData.get("eventId"));
  const decision = formData.get("decision");
  if (
    !ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    !Number.isSafeInteger(eventId) || eventId <= 0 ||
    (decision !== "approved" && decision !== "excluded")
  ) {
    return { status: "error", message: "Seleziona almeno una proposta e scegli una decisione." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: count, error } = await supabase.rpc("decide_invitation_proposals", {
      p_event_id: eventId,
      p_ids: ids,
      p_decision: decision,
      p_note: String(formData.get("decisionNote") ?? "").trim() || null,
    });
    if (error?.message === "STALE_PROPOSALS") {
      return { status: "error", message: "Selezione non più disponibile. Nessuna modifica salvata. Aggiorna la pagina." };
    }
    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/proposals");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/build`);
    return {
      status: "success",
      message: `${decision === "approved" ? "Proposte approvate" : "Proposte escluse"}: ${count}.`,
    };
  } catch (error) {
    console.error("Proposal decision failed", error);
    return { status: "error", message: "Decisione non salvata. Riprova." };
  }
}
