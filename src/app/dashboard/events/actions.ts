"use server";

import { parseEventParts, parsePartResponses, type EventPart } from "@/lib/invitations/event-parts";
import { revalidatePath } from "next/cache";
import { sendTransactionalEmail } from "@/lib/email/postmark";
import { AUTHORIZER_DB_ROLE, requireManager } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { ArchiveActionState } from "../archive-actions";

const EVENT_STATUSES = ["draft", "active", "concluded", "archived"] as const;
const INVITATION_STATUSES = ["draft", "proposed", "selected", "invited", "excluded"] as const;
const RESPONSE_STATUSES = ["no_response", "attending", "declined", "maybe"] as const;
const ATTENDANCE_STATUSES = ["unknown", "attended", "absent"] as const;

export type InvitationContactOption = {
  id: number;
  name: string;
  detail: string;
};

type InvitationContactSearchRow = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  institution: string | null;
  institutional_role: string | null;
  institutional_role_english: string | null;
  institutional_role_invitation: string | null;
  email: string | null;
  email_2: string | null;
};

const INVITATION_CONTACT_SEARCH_FIELDS = [
  "first_name",
  "last_name",
  "institution",
  "institutional_role",
  "institutional_role_english",
  "institutional_role_invitation",
  "email",
  "email_2",
] as const;

const INVITATION_CONTACT_SEARCH_COLUMNS =
  "id,first_name,last_name,institution,institutional_role,institutional_role_english,institutional_role_invitation,email,email_2";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function optionalText(formData: FormData, key: string) {
  return text(formData, key) || null;
}

function numberField(formData: FormData, key: string) {
  const value = Number(text(formData, key));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function nonNegativeNumberField(formData: FormData, key: string) {
  const value = Number(text(formData, key));
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function numberFields(formData: FormData, key: string) {
  return [
    ...new Set(
      formData
        .getAll(key)
        .map(Number)
        .filter((value) => Number.isSafeInteger(value) && value > 0),
    ),
  ];
}

function localDateTimeToIso(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function eventStatus(value: string) {
  return EVENT_STATUSES.includes(value as (typeof EVENT_STATUSES)[number]) ? value : null;
}

function responseStatus(value: string) {
  return RESPONSE_STATUSES.includes(value as (typeof RESPONSE_STATUSES)[number]) ? value : null;
}

function invitationStatus(value: string) {
  return INVITATION_STATUSES.includes(value as (typeof INVITATION_STATUSES)[number]) ? value : null;
}

function attendanceStatus(value: string) {
  return ATTENDANCE_STATUSES.includes(value as (typeof ATTENDANCE_STATUSES)[number]) ? value : null;
}

function friendlyError(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? String(error.message)
        : String(error);

  if (/part[ei]|composito|delegat/i.test(message)) return message;
  if (message.includes("events_title_not_blank")) return "Inserisci un titolo evento.";
  if (message.includes("events_ends_after_starts")) return "La fine deve essere successiva all'inizio.";
  if (message.includes("events_legacy_access_id_unique_idx")) return "Esiste gia' un evento con questo id Access.";
  if (message.includes("event_invitations_event_contact_unique")) return "Questo contatto e' gia' nella lista evento.";
  if (message.includes("row-level security")) return "Non hai i permessi necessari per questa operazione.";

  console.error("Event operation failed", error);
  return "Operazione non riuscita. Controlla i dati e riprova.";
}

function normalizedSearchValue(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("it");
}

function contactSearchScore(contact: InvitationContactSearchRow, search: string) {
  const term = normalizedSearchValue(search);
  const nameFields = [contact.first_name, contact.last_name].map(normalizedSearchValue);
  const detailFields = [
    contact.institution,
    contact.institutional_role,
    contact.institutional_role_english,
    contact.institutional_role_invitation,
  ].map(normalizedSearchValue);
  const emailFields = [contact.email, contact.email_2].map(normalizedSearchValue);
  const startsWithWord = (value: string) =>
    value.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(term));

  if (nameFields.some((value) => value.startsWith(term))) return 0;
  if (nameFields.some(startsWithWord)) return 1;
  if (detailFields.some(startsWithWord)) return 2;
  if (nameFields.some((value) => value.includes(term))) return 3;
  if (detailFields.some((value) => value.includes(term))) return 4;
  if (emailFields.some((value) => value.includes(term))) return 5;
  return 6;
}

export async function searchInvitationContactsAction(
  eventId: number,
  rawSearch: string,
): Promise<InvitationContactOption[]> {
  await requireManager();

  if (!Number.isSafeInteger(eventId) || eventId <= 0) return [];
  const search = rawSearch
    .trim()
    .replace(/[%_*(),]/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  if (search.length < 2) return [];

  const supabase = createSupabaseServiceClient();
  const pattern = `%${search}%`;
  const searchFilter = INVITATION_CONTACT_SEARCH_FIELDS
    .map((field) => `${field}.ilike.${pattern}`)
    .join(",");
  const searchResult = await supabase
    .from("contacts")
    .select(INVITATION_CONTACT_SEARCH_COLUMNS)
    .is("deleted_at", null)
    .eq("status", "active")
    .or(searchFilter)
    .limit(400);
  if (searchResult.error) throw searchResult.error;

  const contactsById = new Map<number, InvitationContactSearchRow>();
  for (const contact of (searchResult.data ?? []) as InvitationContactSearchRow[]) {
    contactsById.set(Number(contact.id), contact);
  }

  const rankedContacts = [...contactsById.values()].sort((left, right) => {
    const scoreDifference = contactSearchScore(left, search) - contactSearchScore(right, search);
    if (scoreDifference !== 0) return scoreDifference;

    const leftName = [left.last_name, left.first_name, left.institution].filter(Boolean).join(" ");
    const rightName = [right.last_name, right.first_name, right.institution].filter(Boolean).join(" ");
    return leftName.localeCompare(rightName, "it", { sensitivity: "base" });
  });
  const candidateIds = rankedContacts.map((contact) => contact.id);
  if (candidateIds.length === 0) return [];

  const [invitationsResult, proposalsResult] = await Promise.all([
    supabase
      .from("event_invitations")
      .select("contact_id")
      .eq("event_id", eventId)
      .in("contact_id", candidateIds),
    supabase
      .from("current_invitation_proposals")
      .select("contact_id")
      .eq("event_id", eventId)
      .eq("status", "pending")
      .in("contact_id", candidateIds),
  ]);
  if (invitationsResult.error) throw invitationsResult.error;
  if (proposalsResult.error) throw proposalsResult.error;

  const unavailableIds = new Set([
    ...(invitationsResult.data ?? []).map((row) => Number(row.contact_id)),
    ...(proposalsResult.data ?? []).map((row) => Number(row.contact_id)),
  ]);

  return rankedContacts
    .filter((contact) => !unavailableIds.has(contact.id))
    .slice(0, 40)
    .map((contact) => {
      const name =
        [contact.first_name, contact.last_name].filter(Boolean).join(" ") ||
        contact.institution ||
        "Contatto senza nome";
      const role =
        contact.institutional_role_invitation ||
        contact.institutional_role ||
        contact.institutional_role_english;
      return {
        id: contact.id,
        name,
        detail: [role, contact.institution, contact.email ?? contact.email_2]
          .filter(Boolean)
          .join(" · "),
      };
    });
}

export async function createEventAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const title = text(formData, "title");
  const startsAt = localDateTimeToIso(text(formData, "startsAt"));
  const endsAt = localDateTimeToIso(text(formData, "endsAt"));
  const status = eventStatus(text(formData, "status")) ?? "draft";

  if (!title || !startsAt) {
    return { status: "error", message: "Titolo e data inizio sono obbligatori." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.from("events").insert({
      title,
      parts: parseEventParts(text(formData, "eventParts") || "[]"),
      description: optionalText(formData, "description"),
      starts_at: startsAt,
      ends_at: endsAt,
      location: optionalText(formData, "location"),
      organizational_notes: optionalText(formData, "organizationalNotes"),
      status,
      created_by_profile_id: profile.id,
      updated_by_profile_id: profile.id,
    });
    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    return { status: "success", message: "Evento creato." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function updateEventAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  const title = text(formData, "title");
  const startsAt = localDateTimeToIso(text(formData, "startsAt"));
  const endsAt = localDateTimeToIso(text(formData, "endsAt"));
  const status = eventStatus(text(formData, "status"));

  if (!eventId || !title || !startsAt || !status) {
    return { status: "error", message: "Controlla titolo, stato e data inizio." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase
      .from("events")
      .update({
        title,
        parts: parseEventParts(text(formData, "eventParts") || "[]"),
        description: optionalText(formData, "description"),
        starts_at: startsAt,
        ends_at: endsAt,
        location: optionalText(formData, "location"),
        organizational_notes: optionalText(formData, "organizationalNotes"),
        status,
        updated_by_profile_id: profile.id,
      })
      .eq("id", eventId);
    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return { status: "success", message: "Evento aggiornato." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function addInvitationAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  const contactId = numberField(formData, "contactId");

  if (!eventId || !contactId) {
    return { status: "error", message: "Seleziona un contatto valido." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const partResponses = await selectedPartsForInvitation(eventId, formData);
    const { error } = await supabase.from("event_invitations").insert({
      event_id: eventId,
      part_responses: partResponses,
      contact_id: contactId,
      invitation_status: "selected",
      response_status: "no_response",
      attendance_status: "unknown",
      selected_by_profile_id: profile.id,
      invitation_status_updated_at: new Date().toISOString(),
      invitation_status_updated_by_profile_id: profile.id,
      updated_by_profile_id: profile.id,
    });
    if (error) throw error;
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return { status: "success", message: "Invitato aggiunto all'evento." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function bulkAddInvitationsAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  const contactIds = numberFields(formData, "contactIds");

  if (!eventId || contactIds.length === 0) {
    return { status: "error", message: "Seleziona almeno un contatto." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const partResponses = await selectedPartsForInvitation(eventId, formData);
    const { error } = await supabase.from("event_invitations").upsert(
      contactIds.map((contactId) => ({
        event_id: eventId,
        part_responses: partResponses,
        contact_id: contactId,
        invitation_status: "selected",
        response_status: "no_response",
        attendance_status: "unknown",
        selected_by_profile_id: profile.id,
        invitation_status_updated_at: new Date().toISOString(),
        invitation_status_updated_by_profile_id: profile.id,
        updated_by_profile_id: profile.id,
      })),
      { onConflict: "event_id,contact_id", ignoreDuplicates: true },
    );
    if (error) throw error;
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/build`);
    return {
      status: "success",
      message: `${contactIds.length} contatti elaborati. Gli eventuali duplicati sono stati ignorati.`,
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function bulkCreateProposalsAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  await requireManager();
  const eventId = numberField(formData, "eventId");
  const contactIds = numberFields(formData, "contactIds");
  const authorizerIds = [...new Set(formData.getAll("authorizerIds").map(String))];

  if (!eventId || !contactIds.length || !authorizerIds.length) {
    return { status: "error", message: "Seleziona almeno un contatto e un autorizzatore." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("profiles").select("id,full_name,email")
      .in("id", authorizerIds).eq("active", true).eq("role", AUTHORIZER_DB_ROLE);
    if (error) throw error;
    if (data.length !== authorizerIds.length || data.some(a => !a.email?.trim())) {
      return { status: "error", message: "Verifica che gli autorizzatori siano attivi e abbiano un indirizzo email." };
    }
    const notices = data.map(a => ({
      id: a.id, name: a.full_name, to: a.email.trim(),
      subject: text(formData, `subject-${a.id}`),
      body: text(formData, `body-${a.id}`),
    }));
    if (notices.some(n => !n.subject || n.subject.length > 500 || /[\r\n]/.test(n.subject)
      || !n.body || n.body.length > 10000)) {
      return { status: "error", message: "Controlla oggetto e messaggio per ogni autorizzatore." };
    }

    // The RPC returns a count only. Scope it to one account to skip duplicate notifications.
    const results = await Promise.allSettled(notices.map(async notice => {
      const result = await supabase.rpc("assign_invitation_proposals", {
        p_event_id: eventId,
        p_contacts: contactIds,
        p_authorizers: [notice.id],
        p_note: optionalText(formData, "managerNote"),
      });
      if (result.error) throw result.error;
      if (!result.data) return { count: 0, sent: false };
      try {
        await sendTransactionalEmail({ to: notice.to, subject: notice.subject, text: notice.body });
        return { count: Number(result.data), sent: true };
      } catch {
        return { count: Number(result.data), sent: false };
      }
    }));
    let inserted = 0, sent = 0;
    const failed: string[] = [];
    const unconfirmed: string[] = [];
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failed.push(notices[index].name);
      } else {
        inserted += result.value.count;
        if (result.value.sent) sent++;
        else if (result.value.count) unconfirmed.push(notices[index].name);
      }
    });
    const duplicates = contactIds.length * (notices.length - failed.length) - inserted;
    revalidatePath("/dashboard");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/build`);
    revalidatePath("/dashboard/proposals");
    return {
      status: failed.length || unconfirmed.length ? "error" : "success",
      message: [
        `Nuove proposte assegnate: ${inserted}. Già assegnate o decise: ${duplicates}. Email accettate: ${sent}.`,
        failed.length && `Assegnazione non confermata per ${failed.join(", ")}. Aggiorna la lista e verifica i nominativi.`,
        unconfirmed.length && `Proposte salvate, invio email non confermato per ${unconfirmed.join(", ")}. Avvisa direttamente gli interessati.`,
      ].filter(Boolean).join(" "),
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function addApprovedProposalsAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");

  const allApproved = text(formData, "allApproved") === "true";
  const selected = new Set(numberFields(formData, "contactIds"));
  if (!allApproved && !selected.size) {
    return { status: "error", message: "Seleziona almeno una proposta approvata." };
  }
  if (!eventId) {
    return { status: "error", message: "Evento non valido." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const partResponses = await selectedPartsForInvitation(eventId, formData);
    const approved = await fetchAllSupabaseRows(() => supabase
      .from("current_invitation_proposals")
      .select("contact_id,part_decisions,contacts!inner(id)")
      .is("contacts.deleted_at", null)
      .eq("event_id", eventId)
      .eq("status", "approved")
      .order("id"));

    const allowed = new Map<number, Set<string>>();
    for (const row of approved) {
      const id = Number(row.contact_id);
      if (!allApproved && !selected.has(id)) continue;
      const ids = allowed.get(id) ?? new Set<string>();
      for (const part of partResponses) {
        if (!row.part_decisions || row.part_decisions[part.id] === true) ids.add(part.id);
      }
      allowed.set(id, ids);
    }
    const contactIds = [...allowed.keys()].filter(id => !partResponses.length || allowed.get(id)?.size);
    if (!allApproved && contactIds.length !== selected.size) {
      return { status: "error", message: "Le approvazioni sono cambiate. Aggiorna la lista e riprova." };
    }
    if (contactIds.length === 0) {
      return { status: "error", message: "Non ci sono proposte approvate per la selezione corrente." };
    }

    const { data: inserted, error } = await supabase.from("event_invitations").upsert(
      contactIds.map((contactId) => ({
        event_id: eventId,
        part_responses: partResponses.filter(part => allowed.get(contactId)?.has(part.id)),
        contact_id: contactId,
        invitation_status: "selected",
        response_status: "no_response",
        attendance_status: "unknown",
        selected_by_profile_id: profile.id,
        invitation_status_updated_at: new Date().toISOString(),
        invitation_status_updated_by_profile_id: profile.id,
        updated_by_profile_id: profile.id,
      })),
      { onConflict: "event_id,contact_id", ignoreDuplicates: true },
    ).select("id");
    if (error) throw error;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    revalidatePath(`/dashboard/events/${eventId}/build`);
    return {
      status: "success",
      message: inserted.length
        ? `${inserted.length === 1 ? "1 persona spostata" : `${inserted.length} persone spostate`} in “Da invitare”. Nessuna email inviata.`
        : "I nominativi sono già nella lista degli inviti.",
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function updateInvitationAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const invitationId = numberField(formData, "invitationId");
  const eventId = numberField(formData, "eventId");
  const status = invitationStatus(text(formData, "invitationStatus"));
  const requestedResponse = responseStatus(text(formData, "responseStatus")) ?? "no_response";
  const requestedAttendance = text(formData, "attendanceStatus");
  const delegationRequested = requestedAttendance === "delegated";
  const attendance = delegationRequested ? "unknown" : attendanceStatus(requestedAttendance);
  const requestedCompanionCount = Math.min(nonNegativeNumberField(formData, "companionCount") ?? 0, 20);
  const requestedCompanionNames = optionalText(formData, "companionNames");
  const requestedDelegateFirstName = optionalText(formData, "delegateFirstName");
  const requestedDelegateLastName = optionalText(formData, "delegateLastName");
  const requestedDelegateEmail = optionalText(formData, "delegateEmail")?.toLowerCase() ?? null;
  const requestedDelegateRole = optionalText(formData, "delegateRole");

  if (!invitationId || !eventId || !status || !attendance) {
    return { status: "error", message: "Invito non valido." };
  }
  if (
    delegationRequested &&
    (!requestedDelegateFirstName ||
      !requestedDelegateLastName ||
      !requestedDelegateEmail ||
      requestedDelegateFirstName.length > 200 ||
      requestedDelegateLastName.length > 200 ||
      requestedDelegateEmail.length > 320 ||
      (requestedDelegateRole?.length ?? 0) > 200 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedDelegateEmail))
  ) {
    return {
      status: "error",
      message: "Per la delega inserisci nome, cognome e un indirizzo email valido. Il ruolo è facoltativo.",
    };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const compositeCheck = await supabase.from("events").select("parts").eq("id", eventId).single();
    if (compositeCheck.error) throw compositeCheck.error;
    if (compositeCheck.data.parts.length) return { status: "error", message: "Per un evento composito apri l’invito e modifica le singole parti." };
    const { data: currentInvitation, error: currentError } = await supabase
      .from("event_invitations")
      .select("contact_id,invitation_status,response_status,response_source,companion_count,companion_names,delegate_first_name,delegate_last_name,delegate_email,delegate_role,invited_at,response_recorded_at,response_recorded_by_profile_id")
      .eq("id", invitationId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!currentInvitation) {
      return { status: "error", message: "Invito non trovato." };
    }
    const attentionNote = optionalText(formData, "attentionNote");
    const statusChanged = status !== currentInvitation.invitation_status;
    const isInvited = status === "invited";
    if (delegationRequested && !isInvited) {
      return { status: "error", message: "La delega può essere registrata solo per un contatto con stato Invitato." };
    }
    const response = isInvited ? (delegationRequested ? "declined" : requestedResponse) : "no_response";
    const responseChanged = response !== currentInvitation.response_status;
    const companionCount = isInvited && response === "attending" ? requestedCompanionCount : 0;
    const companionNames = companionCount > 0 ? requestedCompanionNames : null;
    const delegateFirstName = isInvited && delegationRequested ? requestedDelegateFirstName : null;
    const delegateLastName = isInvited && delegationRequested ? requestedDelegateLastName : null;
    const delegateEmail = isInvited && delegationRequested ? requestedDelegateEmail : null;
    const delegateRole = isInvited && delegationRequested ? requestedDelegateRole : null;
    const responseDetailsChanged =
      responseChanged ||
      companionCount !== Number(currentInvitation.companion_count ?? 0) ||
      companionNames !== (currentInvitation.companion_names ?? null) ||
      delegateFirstName !== (currentInvitation.delegate_first_name ?? null) ||
      delegateLastName !== (currentInvitation.delegate_last_name ?? null) ||
      delegateEmail !== (currentInvitation.delegate_email ?? null) ||
      delegateRole !== (currentInvitation.delegate_role ?? null);
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("event_invitations")
      .update({
        invitation_status: status,
        response_status: response,
        attendance_status: isInvited ? attendance : "unknown",
        attention_flag: formData.get("attentionFlag") === "on",
        attention_note: attentionNote,
        notes: optionalText(formData, "notes"),
        response_note: isInvited ? optionalText(formData, "responseNote") : null,
        companion_count: companionCount,
        companion_names: companionNames,
        delegate_first_name: delegateFirstName,
        delegate_last_name: delegateLastName,
        delegate_email: delegateEmail,
        delegate_role: delegateRole,
        response_recorded_at:
          response === "no_response"
            ? null
            : responseDetailsChanged
              ? now
              : currentInvitation.response_recorded_at,
        response_recorded_by_profile_id:
          response === "no_response"
            ? null
            : responseDetailsChanged
              ? profile.id
              : currentInvitation.response_recorded_by_profile_id,
        response_source:
          response === "no_response"
            ? null
            : responseDetailsChanged
              ? "admin"
              : currentInvitation.response_source,
        invited_at: isInvited ? currentInvitation.invited_at ?? now : null,
        selected_by_profile_id: statusChanged ? profile.id : undefined,
        invitation_status_updated_at: statusChanged ? now : undefined,
        invitation_status_updated_by_profile_id: statusChanged ? profile.id : undefined,
        updated_by_profile_id: profile.id,
      })
      .eq("id", invitationId);
    if (error) throw error;

    if (isInvited && responseDetailsChanged) {
      const { error: historyError } = await supabase.from("invitation_responses").insert({
        invitation_id: invitationId,
        event_id: eventId,
        contact_id: Number(currentInvitation.contact_id),
        response_status: response,
        source: "admin",
        actor_profile_id: profile.id,
        previous_response_status: currentInvitation.response_status,
        response_note: response === "no_response" ? null : optionalText(formData, "responseNote"),
        companion_count: companionCount,
        companion_names: companionNames,
        delegate_first_name: delegateFirstName,
        delegate_last_name: delegateLastName,
        delegate_email: delegateEmail,
        delegate_role: delegateRole,
      });
      if (historyError) throw historyError;
    }
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return { status: "success", message: "Invito aggiornato." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function bulkUpdateInvitationStatusAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  const invitationIds = numberFields(formData, "invitationIds");
  const proposalContactIds = numberFields(formData, "proposalContactIds");
  const status = invitationStatus(text(formData, "invitationStatus"));

  if (!eventId || (invitationIds.length === 0 && proposalContactIds.length === 0) || !status) {
    return { status: "error", message: "Seleziona almeno un contatto e uno stato valido." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    let invitationRows: Array<{
      id: number;
      invitation_status: (typeof INVITATION_STATUSES)[number];
      invited_at: string | null;
    }> = [];
    if (invitationIds.length > 0) {
      const { data: rows, error: rowsError } = await supabase
        .from("event_invitations")
        .select("id,invitation_status,invited_at")
        .eq("event_id", eventId)
        .in("id", invitationIds);
      if (rowsError) throw rowsError;
      if ((rows ?? []).length !== invitationIds.length) {
        return { status: "error", message: "Una o più righe non appartengono a questo evento." };
      }
      invitationRows = (rows ?? []) as typeof invitationRows;
    }

    let proposalRows: Array<{ id: number; contact_id: number }> = [];
    if (proposalContactIds.length > 0) {
      const { data, error } = await supabase
        .from("current_invitation_proposals")
        .select("id, contact_id")
        .eq("event_id", eventId)
        .eq("status", "pending")
        .in("contact_id", proposalContactIds);
      if (error) throw error;
      proposalRows = (data ?? []).map((row) => ({
        id: Number(row.id),
        contact_id: Number(row.contact_id),
      }));
      const foundContactIds = new Set(proposalRows.map((row) => row.contact_id));
      if (proposalContactIds.some((contactId) => !foundContactIds.has(contactId))) {
        return { status: "error", message: "Una o più proposte non sono più in attesa." };
      }
    }

    if (invitationRows.length > 0) {
      const now = new Date().toISOString();
      const updates = invitationRows.map((row) => {
        const isInvited = status === "invited";
        const statusChanged = row.invitation_status !== status;
        return supabase
          .from("event_invitations")
          .update({
            invitation_status: status,
            selected_by_profile_id: statusChanged ? profile.id : undefined,
            invitation_status_updated_at: statusChanged ? now : undefined,
            invitation_status_updated_by_profile_id: statusChanged ? profile.id : undefined,
            updated_by_profile_id: profile.id,
            invited_at: isInvited ? row.invited_at ?? now : null,
            response_status: isInvited ? undefined : "no_response",
            response_source: isInvited ? undefined : null,
            response_note: isInvited ? undefined : null,
            companion_count: isInvited ? undefined : 0,
            companion_names: isInvited ? undefined : null,
            delegate_first_name: isInvited ? undefined : null,
            delegate_last_name: isInvited ? undefined : null,
            delegate_email: isInvited ? undefined : null,
            delegate_role: isInvited ? undefined : null,
            response_recorded_at: isInvited ? undefined : null,
            response_recorded_by_profile_id: isInvited ? undefined : null,
            attendance_status: isInvited ? undefined : "unknown",
          })
          .eq("event_id", eventId)
          .eq("id", row.id);
      });
      const results = await Promise.all(updates);
      const updateError = results.find((result) => result.error)?.error;
      if (updateError) throw updateError;
    }

    const convertedContactIds = [...new Set(proposalRows.map((row) => row.contact_id))];
    if (convertedContactIds.length > 0) {
      if (status !== "excluded") {
        const now = new Date().toISOString();
        const { error: insertError } = await supabase.from("event_invitations").insert(
          convertedContactIds.map((contactId) => ({
            event_id: eventId,
            contact_id: contactId,
            invitation_status: status,
            response_status: "no_response",
            attendance_status: "unknown",
            selected_by_profile_id: profile.id,
            invitation_status_updated_at: now,
            invitation_status_updated_by_profile_id: profile.id,
            updated_by_profile_id: profile.id,
            invited_at: status === "invited" ? now : null,
          })),
        );
        if (insertError) throw insertError;
      }

      const { error: proposalError } = await supabase
        .from("invitation_proposals")
        .update({
          status: status === "excluded" ? "excluded" : "approved",
          decided_by_profile_id: profile.id,
          decided_at: new Date().toISOString(),
        })
        .in("id", proposalRows.map((row) => row.id));
      if (proposalError) {
        if (status !== "excluded") {
          await supabase
            .from("event_invitations")
            .delete()
            .eq("event_id", eventId)
            .in("contact_id", convertedContactIds);
        }
        throw proposalError;
      }
    }

    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    const affectedCount = invitationIds.length + proposalContactIds.length;
    return {
      status: "success",
      message: `Stato aggiornato per ${affectedCount} ${affectedCount === 1 ? "contatto" : "contatti"}.`,
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function bulkUpdateInvitationResponseAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  const invitationIds = numberFields(formData, "invitationIds");
  const response = responseStatus(text(formData, "responseStatus"));

  if (!eventId || invitationIds.length === 0 || !response) {
    return { status: "error", message: "Seleziona almeno un invitato e una risposta valida." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const compositeCheck = await supabase.from("events").select("parts").eq("id", eventId).single();
    if (compositeCheck.error) throw compositeCheck.error;
    if (compositeCheck.data.parts.length) return { status: "error", message: "Per un evento composito apri l’invito e modifica le singole parti." };
    const { data: rows, error: rowsError } = await supabase
      .from("event_invitations")
      .select("id,invitation_status,contact_id,response_status")
      .eq("event_id", eventId)
      .in("id", invitationIds);
    if (rowsError) throw rowsError;
    if ((rows ?? []).length !== invitationIds.length) {
      return { status: "error", message: "Una o più righe non appartengono a questo evento." };
    }
    if ((rows ?? []).some((row) => row.invitation_status !== "invited")) {
      return {
        status: "error",
        message: "Le risposte possono essere registrate solo per contatti con stato Invitato.",
      };
    }

    const { error } = await supabase
      .from("event_invitations")
      .update({
        response_status: response,
        response_source: response === "no_response" ? null : "admin",
        response_note: optionalText(formData, "responseNote"),
        companion_count: 0,
        companion_names: null,
        delegate_first_name: null,
        delegate_last_name: null,
        delegate_email: null,
        delegate_role: null,
        response_recorded_at: response === "no_response" ? null : new Date().toISOString(),
        response_recorded_by_profile_id: response === "no_response" ? null : profile.id,
        updated_by_profile_id: profile.id,
      })
      .eq("event_id", eventId)
      .in("id", invitationIds);
    if (error) throw error;

    const historyRows = (rows ?? []).map((row) => ({
      invitation_id: Number(row.id),
      event_id: eventId,
      contact_id: Number(row.contact_id),
      response_status: response,
      source: "admin",
      actor_profile_id: profile.id,
      previous_response_status: row.response_status,
      response_note: response === "no_response" ? null : optionalText(formData, "responseNote"),
      companion_count: 0,
      companion_names: null,
      delegate_first_name: null,
      delegate_last_name: null,
      delegate_email: null,
      delegate_role: null,
    }));
    const { error: historyError } = await supabase
      .from("invitation_responses")
      .insert(historyRows);
    if (historyError) throw historyError;

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return {
      status: "success",
      message: `Risposta aggiornata per ${invitationIds.length} ${
        invitationIds.length === 1 ? "invitato" : "invitati"
      }.`,
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function undoBulkInvitationStatusAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  const profile = await requireManager();
  const eventId = numberField(formData, "eventId");
  let previousStates: Array<{
    id: number;
    contactId: number;
    rowType: "invitation" | "proposal";
    status: (typeof INVITATION_STATUSES)[number] | "pending_approval";
    proposalIds: number[];
    responseStatus: (typeof RESPONSE_STATUSES)[number];
    responseSource: "admin" | "public_link" | null;
    attendanceStatus: (typeof ATTENDANCE_STATUSES)[number];
    responseNote: string | null;
    companionCount: number;
    companionNames: string | null;
    delegateFirstName: string | null;
    delegateLastName: string | null;
    delegateEmail: string | null;
    delegateRole: string | null;
    invitedAt: string | null;
    responseRecordedAt: string | null;
    responseRecordedByProfileId: string | null;
  }> = [];

  try {
    const parsed = JSON.parse(text(formData, "previousStates"));
    if (Array.isArray(parsed)) {
      previousStates = parsed
        .map((item) => ({
          id: Number(item?.id),
          contactId: Number(item?.contactId),
          rowType: item?.rowType === "proposal" ? "proposal" as const : "invitation" as const,
          status:
            item?.rowType === "proposal" && item?.status === "pending_approval"
              ? "pending_approval" as const
              : invitationStatus(String(item?.status ?? "")),
          proposalIds: Array.isArray(item?.proposalIds)
            ? item.proposalIds
              .map(Number)
              .filter((id: number) => Number.isSafeInteger(id) && id > 0)
            : [],
          responseStatus: responseStatus(String(item?.responseStatus ?? "")) ?? "no_response",
          responseSource:
            item?.responseSource === "admin" || item?.responseSource === "public_link"
              ? item.responseSource
              : null,
          attendanceStatus: attendanceStatus(String(item?.attendanceStatus ?? "")) ?? "unknown",
          responseNote:
            typeof item?.responseNote === "string" && item.responseNote.trim()
              ? item.responseNote.trim()
              : null,
          companionCount:
            Number.isSafeInteger(Number(item?.companionCount)) && Number(item?.companionCount) > 0
              ? Math.min(Number(item.companionCount), 20)
              : 0,
          companionNames:
            typeof item?.companionNames === "string" && item.companionNames.trim()
              ? item.companionNames.trim()
              : null,
          delegateFirstName:
            typeof item?.delegateFirstName === "string" && item.delegateFirstName.trim()
              ? item.delegateFirstName.trim()
              : null,
          delegateLastName:
            typeof item?.delegateLastName === "string" && item.delegateLastName.trim()
              ? item.delegateLastName.trim()
              : null,
          delegateEmail:
            typeof item?.delegateEmail === "string" && item.delegateEmail.trim()
              ? item.delegateEmail.trim()
              : null,
          delegateRole:
            typeof item?.delegateRole === "string" && item.delegateRole.trim()
              ? item.delegateRole.trim()
              : null,
          invitedAt: typeof item?.invitedAt === "string" ? item.invitedAt : null,
          responseRecordedAt:
            typeof item?.responseRecordedAt === "string" ? item.responseRecordedAt : null,
          responseRecordedByProfileId:
            typeof item?.responseRecordedByProfileId === "string"
              ? item.responseRecordedByProfileId
              : null,
        }))
        .filter(
          (
            item,
          ): item is {
            id: number;
            contactId: number;
            rowType: "invitation" | "proposal";
            status: (typeof INVITATION_STATUSES)[number] | "pending_approval";
            proposalIds: number[];
            responseStatus: (typeof RESPONSE_STATUSES)[number];
            responseSource: "admin" | "public_link" | null;
            attendanceStatus: (typeof ATTENDANCE_STATUSES)[number];
            responseNote: string | null;
            companionCount: number;
            companionNames: string | null;
            delegateFirstName: string | null;
            delegateLastName: string | null;
            delegateEmail: string | null;
            delegateRole: string | null;
            invitedAt: string | null;
            responseRecordedAt: string | null;
            responseRecordedByProfileId: string | null;
          } =>
            Number.isSafeInteger(item.id) &&
            Number.isSafeInteger(item.contactId) &&
            item.contactId > 0 &&
            Boolean(item.status) &&
            (item.rowType === "proposal"
              ? item.proposalIds.length > 0
              : item.id > 0),
        );
    }
  } catch {
    return { status: "error", message: "Dati undo non validi." };
  }

  if (!eventId || previousStates.length === 0) {
    return { status: "error", message: "Non c'è una modifica massiva da annullare." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const compositeCheck = await supabase.from("events").select("parts").eq("id", eventId).single();
    if (compositeCheck.error) throw compositeCheck.error;
    if (compositeCheck.data.parts.length) return { status: "error", message: "Per un evento composito apri l’invito e modifica le singole parti." };
    const invitationStates = previousStates.filter((item) => item.rowType === "invitation");
    const proposalStates = previousStates.filter((item) => item.rowType === "proposal");
    const invitationIds = invitationStates.map((item) => item.id);
    const currentInvitationStatusById = new Map<number, string>();
    if (invitationIds.length > 0) {
      const { data: rows, error: rowsError } = await supabase
        .from("event_invitations")
        .select("id,invitation_status")
        .eq("event_id", eventId)
        .in("id", invitationIds);
      if (rowsError) throw rowsError;
      if ((rows ?? []).length !== invitationIds.length) {
        return { status: "error", message: "Una o più righe non appartengono a questo evento." };
      }
      for (const row of rows ?? []) {
        currentInvitationStatusById.set(Number(row.id), String(row.invitation_status));
      }
    }

    for (const item of invitationStates) {
      if (item.status === "pending_approval") continue;
      const statusChanged = currentInvitationStatusById.get(item.id) !== item.status;
      const { error } = await supabase
        .from("event_invitations")
        .update({
          invitation_status: item.status,
          selected_by_profile_id: statusChanged ? profile.id : undefined,
          invitation_status_updated_at: statusChanged ? new Date().toISOString() : undefined,
          invitation_status_updated_by_profile_id: statusChanged ? profile.id : undefined,
          updated_by_profile_id: profile.id,
          invited_at: item.invitedAt,
          response_status: item.responseStatus,
          response_source: item.responseSource,
          attendance_status: item.attendanceStatus,
          response_note: item.responseNote,
          companion_count: item.companionCount,
          companion_names: item.companionCount > 0 ? item.companionNames : null,
          delegate_first_name: item.delegateFirstName,
          delegate_last_name: item.delegateLastName,
          delegate_email: item.delegateEmail,
          delegate_role: item.delegateRole,
          response_recorded_at: item.responseRecordedAt,
          response_recorded_by_profile_id: item.responseRecordedByProfileId,
        })
        .eq("event_id", eventId)
        .eq("id", item.id);
      if (error) throw error;
    }

    for (const item of proposalStates) {
      const { error: proposalError } = await supabase
        .from("invitation_proposals")
        .update({
          status: "pending",
          decided_by_profile_id: null,
          decided_at: null,
          decision_note: null,
        })
        .eq("event_id", eventId)
        .eq("contact_id", item.contactId)
        .in("id", item.proposalIds);
      if (proposalError) throw proposalError;

      const { error: deleteError } = await supabase
        .from("event_invitations")
        .delete()
        .eq("event_id", eventId)
        .eq("contact_id", item.contactId);
      if (deleteError) {
        await supabase
          .from("invitation_proposals")
          .update({
            status: "approved",
            decided_at: new Date().toISOString(),
          })
          .eq("event_id", eventId)
          .eq("contact_id", item.contactId)
          .in("id", item.proposalIds);
        throw deleteError;
      }
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return { status: "success", message: "Ultima modifica massiva annullata." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function removeInvitationAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  await requireManager();
  const invitationId = numberField(formData, "invitationId");
  const eventId = numberField(formData, "eventId");

  if (!invitationId || !eventId) {
    return { status: "error", message: "Invito non valido." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    const { data: sentEmail, error: sentEmailError } = await supabase
      .from("email_logs")
      .select("id")
      .eq("event_id", eventId)
      .eq("invitation_id", invitationId)
      .eq("status", "sent")
      .limit(1)
      .maybeSingle();
    if (sentEmailError) throw sentEmailError;
    if (sentEmail) {
      return {
        status: "error",
        message: "Non puoi rimuovere dalla lista un contatto a cui e' gia' stata inviata l'email di invito.",
      };
    }

    const { data: deletedInvitation, error } = await supabase
      .from("event_invitations")
      .delete()
      .eq("id", invitationId)
      .eq("event_id", eventId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!deletedInvitation) {
      return { status: "error", message: "Invito non trovato in questo evento." };
    }
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return { status: "success", message: "Invitato rimosso dall'evento." };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

export async function bulkRemoveInvitationsAction(
  _previousState: ArchiveActionState,
  formData: FormData,
): Promise<ArchiveActionState> {
  await requireManager();
  const eventId = numberField(formData, "eventId");
  const invitationIds = numberFields(formData, "invitationIds");
  const proposalIds = numberFields(formData, "proposalIds");

  if (!eventId || (invitationIds.length === 0 && proposalIds.length === 0)) {
    return { status: "error", message: "Seleziona almeno un contatto da rimuovere." };
  }

  try {
    const supabase = createSupabaseServiceClient();
    let proposalContactCount = 0;

    if (invitationIds.length > 0) {
      const { data: invitationRows, error: invitationRowsError } = await supabase
        .from("event_invitations")
        .select("id")
        .eq("event_id", eventId)
        .in("id", invitationIds);
      if (invitationRowsError) throw invitationRowsError;
      if ((invitationRows ?? []).length !== invitationIds.length) {
        return { status: "error", message: "Uno o piu' inviti non appartengono a questo evento." };
      }

      const { data: sentEmails, error: sentEmailsError } = await supabase
        .from("email_logs")
        .select("invitation_id")
        .eq("event_id", eventId)
        .eq("status", "sent")
        .in("invitation_id", invitationIds);
      if (sentEmailsError) throw sentEmailsError;
      if ((sentEmails ?? []).length > 0) {
        return {
          status: "error",
          message: "La selezione contiene almeno un contatto a cui e' gia' stata inviata l'email di invito.",
        };
      }
    }

    if (proposalIds.length > 0) {
      const { data: proposalRows, error: proposalRowsError } = await supabase
        .from("current_invitation_proposals")
        .select("id,contact_id")
        .eq("event_id", eventId)
        .eq("status", "pending")
        .in("id", proposalIds);
      if (proposalRowsError) throw proposalRowsError;
      if ((proposalRows ?? []).length !== proposalIds.length) {
        return { status: "error", message: "Una o piu' proposte non sono piu' disponibili." };
      }
      proposalContactCount = new Set(
        (proposalRows ?? []).map((proposal) => Number(proposal.contact_id)),
      ).size;
    }

    if (invitationIds.length > 0) {
      const { error } = await supabase
        .from("event_invitations")
        .delete()
        .eq("event_id", eventId)
        .in("id", invitationIds);
      if (error) throw error;
    }

    if (proposalIds.length > 0) {
      const { error } = await supabase
        .from("invitation_proposals")
        .delete()
        .eq("event_id", eventId)
        .eq("status", "pending")
        .in("id", proposalIds);
      if (error) throw error;
    }

    const removedCount = invitationIds.length + proposalContactCount;
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/events");
    revalidatePath(`/dashboard/events/${eventId}`);
    return {
      status: "success",
      message: `${removedCount} ${removedCount === 1 ? "contatto rimosso" : "contatti rimossi"} dalla lista.`,
    };
  } catch (error) {
    return { status: "error", message: friendlyError(error) };
  }
}

async function selectedPartsForInvitation(eventId: number, formData: FormData) {
  const supabase = createSupabaseServiceClient();
  const { data: event, error } = await supabase.from('events').select('parts').eq('id', eventId).single();
  if (error) throw error;
  const parts = event.parts as EventPart[];
  if (!parts.length) return [];
  const ids: string[] = JSON.parse(text(formData, 'selectedPartIds') || JSON.stringify(parts.map(p => p.id)));
  if (!Array.isArray(ids)) throw new Error('Seleziona le parti invitate.');
  return parsePartResponses(JSON.stringify(ids.map(id => ({ id, response: 'no_response' }))), parts);
}

export async function updateCompositeInvitationAction(_state: ArchiveActionState, formData: FormData): Promise<ArchiveActionState> {
  const profile = await requireManager();
  try {
    const eventId = numberField(formData, 'eventId'), invitationId = numberField(formData, 'invitationId');
    const status = invitationStatus(text(formData, 'invitationStatus'));
    if (!eventId || !invitationId || !status) throw new Error('Invito non valido.');
    const supabase = createSupabaseServiceClient();
    const { data: event, error: eventError } = await supabase.from('events').select('parts').eq('id', eventId).single();
    if (eventError) throw eventError;
    const parts = event.parts as EventPart[];
    const { data: current, error: currentError } = await supabase.from('event_invitations').select('part_responses,invited_at').eq('id', invitationId).eq('event_id', eventId).single();
    if (currentError) throw currentError;
    const responses = parsePartResponses(text(formData, 'partResponses'), parts).map(row => status === 'invited' ? row : { id: row.id, response: 'no_response' as const });
    const changed = JSON.stringify(responses) !== JSON.stringify(parsePartResponses(JSON.stringify(current.part_responses), parts));
    const now = new Date().toISOString();
    const { data: saved, error } = await supabase.from('event_invitations').update({
      part_responses: responses, invitation_status: status,
      notes: optionalText(formData, 'notes'), attention_flag: formData.get('attentionFlag') === 'on',
      response_source: changed ? 'admin' : undefined,
      response_recorded_at: changed ? now : undefined,
      response_recorded_by_profile_id: changed ? profile.id : undefined,
      updated_by_profile_id: profile.id,
      invited_at: status === 'invited' ? current.invited_at ?? now : null,
      invitation_status_updated_at: now, invitation_status_updated_by_profile_id: profile.id,
    }).eq('id', invitationId).eq('event_id', eventId).eq('part_responses', JSON.stringify(current.part_responses)).select('id');
    if (error) throw error;
    if (!saved?.length) throw new Error('Le risposte delle parti sono cambiate. Riapri l’invito e riprova.');
    revalidatePath(`/dashboard/events/${eventId}`); revalidatePath('/dashboard'); revalidatePath('/dashboard/events');
    return { status: 'success', message: 'Parti invitate e risposte salvate.' };
  } catch (error) { return { status: 'error', message: friendlyError(error) }; }
}
