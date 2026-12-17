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
  email_2: string | null;
  city: string | null;
  country: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
};

export type EditableContact = Omit<ProposalContact, "website"> & {
  mobile_phone: string | null;
};

function validId(id: number) {
  return Number.isSafeInteger(id) && id > 0;
}

export async function proposalContactAction(eventId: number, proposalId: number, edit = false): Promise<ProposalContact | EditableContact | null> {
  const profile = await requireProfile();
  if (profile.role !== "authorizer" || !validId(eventId) || !validId(proposalId)) return null;

  const supabase = await createSupabaseServerClient();
  const args = { p_event_id: eventId, p_proposal_id: proposalId };
  const [fields, site] = await Promise.all([
    supabase.rpc("my_proposal_edit_fields", args).maybeSingle<EditableContact>(),
    edit ? null : supabase.rpc("my_proposal_contact", args).select("website")
      .maybeSingle<Pick<ProposalContact, "website">>(),
  ]);
  if (fields.error) throw fields.error;
  if (site?.error) throw site.error;
  if (edit || !fields.data) return fields.data;
  const { honorific_title, first_name, last_name, institutional_role, institution,
    city, country, email, email_2, phone } = fields.data;
  return { honorific_title, first_name, last_name, institutional_role, institution,
    city, country, email, email_2, phone, website: site?.data?.website ?? null };
}

export async function decideInvitationProposalAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState & { stale?: boolean }> {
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
    const note = String(formData.get("decisionNote") ?? "").trim() || null;
    const { error } = formData.has(`parts-${ids[0]}`)
      ? await supabase.rpc("review_proposal_parts", {
          p_event_id: eventId,
          p_choices: Object.fromEntries(ids.map(id => [id, JSON.parse(String(formData.get(`parts-${id}`)))])),
          p_note: note,
        })
      : await supabase.rpc("review_invitation_proposals", {
          p_event_id: eventId,
          p_approved: approved,
          p_excluded: excluded,
          p_note: note,
        });
    if (error?.message === "STALE_PROPOSALS" || error?.code === "40P01" ||
        (error?.code === "23505" && error.message.includes("invitation_proposals_first_decision"))) {
      revalidatePath("/dashboard/proposals");
      revalidatePath(`/dashboard/proposals/${eventId}`);
      return { status: "error", stale: true, message: "La lista è cambiata. Nessuna scelta salvata. Ricontrolla i nominativi rimasti prima di salvare." };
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

export async function editProposalContactAction(
  eventId: number, proposalId: number, original: EditableContact, formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireProfile();
  if (profile.role !== "authorizer" || !validId(eventId) || !validId(proposalId)) {
    return { status: "error", message: "Scheda non disponibile." };
  }
  const field = (name: string) => String(formData.get(name) ?? "").trim() || null;
  const values: EditableContact = {
    honorific_title: field("honorificTitle"),
    first_name: field("firstName") ?? "",
    last_name: field("lastName") ?? "",
    institutional_role: field("institutionalRole"),
    institution: field("institution"),
    email_2: field("email2")?.toLowerCase() ?? null,
    city: field("city"),
    country: field("country"),
    email: field("email")?.toLowerCase() ?? null,
    phone: field("phone"),
    mobile_phone: field("mobilePhone"),
  };
  if (!values.first_name && !values.last_name && !values.institution) {
    return { status: "error", message: "Inserisci almeno nome, cognome o istituzione." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("edit_my_proposal_contact", {
    p_event_id: eventId, p_proposal_id: proposalId, p_original: original, p_values: values,
  });
  if (error) {
    return { status: "error", message: error.message === "CONTACT_CHANGED"
      ? "La scheda è stata modificata. Chiudila e riaprila per vedere i dati aggiornati."
      : "Impossibile salvare la scheda. Verifica i dati e l’assegnazione." };
  }
  revalidatePath("/dashboard/contacts");
  revalidatePath(`/dashboard/events/${eventId}`);
  revalidatePath(`/dashboard/proposals/${eventId}`);
  return { status: "success", message: "Contatto aggiornato correttamente." };
}
