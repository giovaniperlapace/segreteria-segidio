"use client";

import { CompositeInvitationEditor } from "./composite-invitation-editor";
import { PartSelection } from "@/components/events/event-parts-fields";
import { describeParts, type EventPart, type PartResponse } from "@/lib/invitations/event-parts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  addApprovedProposalsAction,
  addInvitationAction,
  bulkRemoveInvitationsAction,
  bulkUpdateInvitationResponseAction,
  bulkUpdateInvitationStatusAction,
  removeInvitationAction,
  reviseProposalAction,
  searchInvitationContactsAction,
  type InvitationContactOption,
  undoBulkInvitationStatusAction,
  updateInvitationAction,
} from "../actions";
import { ActionMessage, inputClass, PendingSpinner, SubmitButton, useArchiveAction } from "../../archive-ui";
import {
  ContactEditor,
  type ContactRecord,
  type LanguageOption,
  type Option,
} from "../../contacts/contact-management";
import {
  EventEmailPanel,
  type EventEmailBatchRecord,
  type EventEmailTemplateOption,
} from "./event-email-panel";

export type EventInvitationRecord = {
  authorizedParts?: EventPart[];
  decisionHistory?: { date: string; who: string; outcome: string }[];
  proposalVersions?: Record<string, string>;
  part_responses?: PartResponse[];
  id: number;
  event_id: number;
  contact_id: number;
  row_type: "invitation" | "proposal";
  has_sent_email: boolean;
  invitation_status: "not_approved" | "approved" | "pending_approval" | "draft" | "proposed" | "selected" | "invited" | "excluded";
  response_status: "no_response" | "attending" | "declined" | "maybe";
  response_source: "admin" | "public_link" | null;
  attendance_status: "unknown" | "attended" | "absent";
  attention_flag: boolean;
  attention_note: string | null;
  notes: string | null;
  response_note: string | null;
  companion_count: number;
  companion_names: string | null;
  delegate_first_name: string | null;
  delegate_last_name: string | null;
  delegate_email: string | null;
  delegate_role: string | null;
  invited_at: string | null;
  response_recorded_at: string | null;
  response_recorded_by_profile_id: string | null;
  response_recorded_by_name: string | null;
  response_history: Array<{
    part_responses?: (PartResponse & { title?: string })[];
    id: number;
    response_status: "no_response" | "attending" | "declined" | "maybe";
    source: "admin" | "public_link";
    recorded_at: string;
    actor_name: string | null;
    response_note: string | null;
    delegate_first_name: string | null;
    delegate_last_name: string | null;
    delegate_email: string | null;
    delegate_role: string | null;
  }>;
  invitation_status_updated_at: string | null;
  invitation_status_updated_by_profile_id: string | null;
  invitation_status_updated_by_name: string | null;
  legacy_invited_raw: string | null;
  legacy_viene_raw: string | null;
  legacy_presence_raw: string | null;
  contact_name: string;
  contact_detail: string;
  contact_email: string | null;
  approval_references: string[];
  proposal_ids: number[];
  contact: ContactRecord;
};

type BulkUndoItem = {
  id: number;
  contactId: number;
  rowType: EventInvitationRecord["row_type"];
  status: EventInvitationRecord["invitation_status"];
  proposalIds: number[];
  responseStatus: EventInvitationRecord["response_status"];
  responseSource: EventInvitationRecord["response_source"];
  attendanceStatus: EventInvitationRecord["attendance_status"];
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
};

type InvitationSummary = {
  total: number;
  pendingApproval: number;
  approved: number;
  notApproved: number;
  selected: number;
  invited: number;
  noResponse: number;
  attending: number;
  declined: number;
  maybe: number;
};

type SummaryFilter = {
  label: string;
  value: number;
  status: string;
  response: string;
};

type InvitationViewMode = "cards" | "table";
type AttendanceChoice = EventInvitationRecord["attendance_status"] | "delegated";
type InvitationSortKey =
  | "firstName"
  | "lastName"
  | "role"
  | "status"
  | "response"
  | "attendance"
  | "flag";
type SortDirection = "asc" | "desc";
type InvitationTableColumnKey = "status" | "approval" | "response" | "attendance" | "flag";

const INVITATION_TABLE_COLUMN_KEYS: InvitationTableColumnKey[] = [
  "status",
  "approval",
  "response",
  "attendance",
  "flag",
];

function readHiddenInvitationColumns(storageKey: string) {
  if (typeof window === "undefined") return new Set<InvitationTableColumnKey>();

  const rawValue = window.localStorage.getItem(storageKey);
  if (!rawValue) return new Set<InvitationTableColumnKey>();

  try {
    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) return new Set<InvitationTableColumnKey>();

    const allowed = new Set(INVITATION_TABLE_COLUMN_KEYS);
    return new Set(
      parsed.filter((key): key is InvitationTableColumnKey => allowed.has(key)),
    );
  } catch {
    window.localStorage.removeItem(storageKey);
    return new Set<InvitationTableColumnKey>();
  }
}

const RESPONSE_LABELS: Record<EventInvitationRecord["response_status"], string> = {
  no_response: "Nessuna risposta",
  attending: "Partecipa",
  declined: "Non partecipa",
  maybe: "Forse",
};

const RESPONSE_SOURCE_LABELS: Record<NonNullable<EventInvitationRecord["response_source"]>, string> = {
  admin: "Inserita dall'admin",
  public_link: "Ricevuta dal partecipante",
};

const INVITATION_STATUS_LABELS: Record<EventInvitationRecord["invitation_status"], string> = {
  pending_approval: "Da approvare",
  approved: "Approvato",
  not_approved: "Non approvato",
  draft: "Bozza",
  proposed: "Proposto",
  selected: "Da invitare",
  invited: "Invitato",
  excluded: "Escluso",
};

function responseLabel(invitation: EventInvitationRecord) {
  if (invitation.delegate_email || invitation.part_responses?.some(part => part.response === "delegated")) return "Delega";
  return invitation.invitation_status === "invited"
    ? RESPONSE_LABELS[invitation.response_status]
    : "N/A";
}

function delegateName(invitation: Pick<EventInvitationRecord, "delegate_first_name" | "delegate_last_name">) {
  return [invitation.delegate_first_name, invitation.delegate_last_name].filter(Boolean).join(" ");
}

const ATTENDANCE_LABELS: Record<EventInvitationRecord["attendance_status"], string> = {
  unknown: "Non verificata",
  attended: "Presente",
  absent: "Assente",
};

function formatOperationalDate(value: string | null) {
  if (!value) return "Non registrata";
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function normalizeContactSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("it");
}

function SearchableContactSelect({
  eventId,
}: {
  eventId: number;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [contacts, setContacts] = useState<InvitationContactOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [completedTerm, setCompletedTerm] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const deferredSearch = useDeferredValue(search.trim());
  const term = normalizeContactSearch(deferredSearch);
  const selectedContact = contacts.find((contact) => contact.id === selectedId);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    if (selectedId !== null || term.length < 2) {
      return;
    }

    const timer = window.setTimeout(() => {
      setLoading(true);
      setSearchError(false);
      searchInvitationContactsAction(eventId, deferredSearch)
        .then((results) => {
          if (requestId !== requestIdRef.current) return;
          setContacts(results);
          setCompletedTerm(term);
        })
        .catch(() => {
          if (requestId !== requestIdRef.current) return;
          setContacts([]);
          setSearchError(true);
          setCompletedTerm(term);
        })
        .finally(() => {
          if (requestId === requestIdRef.current) setLoading(false);
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [deferredSearch, eventId, selectedId, term]);

  useEffect(() => {
    if (!open) return;

    function closeOnOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative mt-1.5">
      <input type="hidden" name="contactId" value={selectedId ?? ""} />
      <input
        type="search"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setSelectedId(null);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={selectedContact ? selectedContact.name : "Cerca nome, istituzione o carica"}
        aria-label="Cerca un contatto da aggiungere"
        role="combobox"
        aria-expanded={open}
        aria-busy={selectedId === null && term.length >= 2 && (loading || completedTerm !== term)}
        aria-controls="add-invitation-contact-options"
        aria-autocomplete="list"
        autoComplete="off"
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
      />
      {open ? (
        <div
          id="add-invitation-contact-options"
          role="listbox"
          className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {selectedId !== null ? (
            <p className="px-3 py-3 text-sm text-slate-500">Contatto selezionato.</p>
          ) : term.length < 2 ? (
            <p className="px-3 py-3 text-sm text-slate-500">Digita almeno 2 caratteri.</p>
          ) : loading || completedTerm !== term ? (
            <p className="flex items-center gap-2 px-3 py-3 text-sm text-slate-500">
              <PendingSpinner /> Ricerca nell&apos;archivio...
            </p>
          ) : searchError ? (
            <p className="px-3 py-3 text-sm text-red-700">Ricerca non riuscita. Riprova.</p>
          ) : contacts.length > 0 ? (
            contacts.map((contact) => (
              <button
                key={contact.id}
                type="button"
                role="option"
                aria-selected={contact.id === selectedId}
                onClick={() => {
                  setSelectedId(contact.id);
                  setSearch(contact.name);
                  setOpen(false);
                }}
                className="block w-full px-3 py-2 text-left text-slate-800 hover:bg-[#f5f7fb] focus:bg-[#f5f7fb] focus:outline-none"
              >
                <span className="block font-medium">{contact.name}</span>
                {contact.detail ? (
                  <span className="mt-0.5 block text-xs text-slate-500">{contact.detail}</span>
                ) : null}
              </button>
            ))
          ) : (
            <p className="px-3 py-3 text-sm text-slate-500">Nessun contatto trovato.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function AddInvitationForm({
  parts,
  eventId,
  resetToken,
}: {
  eventId: number;
  resetToken: number;
  parts: EventPart[];
}) {
  const [state, action, pending] = useArchiveAction(addInvitationAction);

  return (
    <form action={action} className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
      <input type="hidden" name="eventId" value={eventId} />
      <label className="text-sm font-medium text-slate-700">
        Aggiungi invitato
        <SearchableContactSelect key={resetToken} eventId={eventId} />
      </label>
      <PartSelection parts={parts} />
      <SubmitButton pending={pending}>Aggiungi</SubmitButton>
      <div className="md:col-span-2">
        <ActionMessage state={state} />
      </div>
    </form>
  );
}

function InvitationEditor({ invitation }: { invitation: EventInvitationRecord }) {
  const router = useRouter();
  const [state, action, pending] = useArchiveAction(updateInvitationAction);
  const [deleteState, deleteAction, deletePending] = useArchiveAction(removeInvitationAction);
  const [invitationStatus, setInvitationStatus] = useState(invitation.invitation_status);
  const [responseStatus, setResponseStatus] = useState(invitation.response_status);
  const [companionCount, setCompanionCount] = useState(invitation.companion_count);
  const [attendanceChoice, setAttendanceChoice] = useState<AttendanceChoice>(
    invitation.delegate_email ? "delegated" : invitation.attendance_status,
  );
  const canEditResponse = invitationStatus === "invited";
  const canEditCompanions = canEditResponse && responseStatus === "attending";
  const canEditDelegate = canEditResponse && attendanceChoice === "delegated";

  useEffect(() => {
    if (state.status !== "success") return;
    router.refresh();
  }, [router, state.status]);

  return (
    <div className="space-y-4">
      <form action={action} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="invitationId" value={invitation.id} />
        <input type="hidden" name="eventId" value={invitation.event_id} />
        <label className="text-sm font-medium text-slate-700">
          Stato
          <select
            name="invitationStatus"
            value={invitationStatus}
            onChange={(event) => {
              const nextStatus = event.target.value as Exclude<
                EventInvitationRecord["invitation_status"],
                "pending_approval"
              >;
              setInvitationStatus(nextStatus);
              if (nextStatus !== "invited") {
                setResponseStatus("no_response");
                setAttendanceChoice("unknown");
                setCompanionCount(0);
              }
            }}
            className={inputClass}
          >
            <option value="draft">Bozza</option>
            <option value="proposed">Proposto</option>
            <option value="selected">Da invitare</option>
            <option value="invited">Invitato</option>
            <option value="excluded">Escluso</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Risposta
          {!canEditResponse ? (
            <input type="hidden" name="responseStatus" value="no_response" />
          ) : null}
          <select
            name={canEditResponse ? "responseStatus" : undefined}
            value={canEditResponse ? responseStatus : "no_response"}
            onChange={(event) => {
              const nextResponse = event.target.value as EventInvitationRecord["response_status"];
              setResponseStatus(nextResponse);
              if (nextResponse !== "declined" && attendanceChoice === "delegated") {
                setAttendanceChoice("unknown");
              }
            }}
            disabled={!canEditResponse}
            className={inputClass}
          >
            {!canEditResponse ? (
              <option value="no_response">N/A</option>
            ) : (
              <>
                <option value="no_response">Nessuna risposta</option>
                <option value="attending">Partecipa</option>
                <option value="declined">Non partecipa</option>
                <option value="maybe">Forse</option>
              </>
            )}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Accompagnatori
          <input
            name="companionCount"
            type="number"
            min={0}
            max={20}
            step={1}
            value={canEditCompanions ? companionCount : 0}
            onChange={(event) => {
              const nextValue = Number(event.target.value);
              setCompanionCount(
                Number.isSafeInteger(nextValue) && nextValue > 0 ? nextValue : 0,
              );
            }}
            disabled={!canEditCompanions}
            className={inputClass}
          />
        </label>
        {canEditCompanions && companionCount > 0 ? (
          <label className="text-sm font-medium text-slate-700 md:col-span-2">
            Nomi accompagnatori
            <textarea
              name="companionNames"
              rows={2}
              defaultValue={invitation.companion_names ?? ""}
              placeholder="Es. Mario Rossi, Anna Bianchi"
              className={inputClass}
            />
          </label>
        ) : null}
        <label className="text-sm font-medium text-slate-700 md:col-span-2">
          Nota risposta
          <textarea
            name="responseNote"
            rows={2}
            defaultValue={invitation.response_note ?? ""}
            disabled={!canEditResponse}
            placeholder="Es. conferma ricevuta telefonicamente"
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Presenza
          <select
            name="attendanceStatus"
            value={attendanceChoice}
            onChange={(event) => {
              const nextAttendance = event.target.value as AttendanceChoice;
              setAttendanceChoice(nextAttendance);
              if (nextAttendance === "delegated") {
                setResponseStatus("declined");
                setCompanionCount(0);
              }
            }}
            className={inputClass}
          >
            <option value="unknown">Non verificata</option>
            <option value="attended">Presente</option>
            <option value="absent">Assente</option>
            <option value="delegated" disabled={!canEditResponse}>Delega</option>
          </select>
        </label>
        {canEditDelegate ? (
          <div className="grid gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 md:col-span-2 md:grid-cols-2">
            <div className="text-sm font-semibold text-violet-950 md:col-span-2">
              Delegato per questo evento
            </div>
            <label className="text-sm font-medium text-violet-950">
              Nome
              <input
                name="delegateFirstName"
                defaultValue={invitation.delegate_first_name ?? ""}
                maxLength={200}
                required
                className={inputClass}
              />
            </label>
            <label className="text-sm font-medium text-violet-950">
              Cognome
              <input
                name="delegateLastName"
                defaultValue={invitation.delegate_last_name ?? ""}
                maxLength={200}
                required
                className={inputClass}
              />
            </label>
            <label className="text-sm font-medium text-violet-950 md:col-span-2">
              Ruolo/Carica <span className="font-normal text-violet-700">(facoltativo)</span>
              <input
                name="delegateRole"
                defaultValue={invitation.delegate_role ?? ""}
                maxLength={200}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-medium text-violet-950 md:col-span-2">
              Email
              <input
                name="delegateEmail"
                type="email"
                defaultValue={invitation.delegate_email ?? ""}
                maxLength={320}
                required
                className={inputClass}
              />
            </label>
            <p className="text-xs leading-5 text-violet-700 md:col-span-2">
              Questi dati restano associati soltanto all&apos;evento e non creano un contatto in archivio.
            </p>
          </div>
        ) : null}
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700">
          <input
            name="attentionFlag"
            type="checkbox"
            defaultChecked={invitation.attention_flag}
            className="h-4 w-4 accent-[#1b3272]"
          />
          Da seguire in questo evento
        </label>
        <label className="text-sm font-medium text-slate-700">
          Nota flag
          <input name="attentionNote" defaultValue={invitation.attention_note ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-medium text-slate-700 md:col-span-2">
          Note invito
          <textarea name="notes" rows={3} defaultValue={invitation.notes ?? ""} className={inputClass} />
        </label>
        <dl className="grid gap-3 rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600 md:col-span-2 sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-slate-700">Ultima variazione stato</dt>
            <dd className="mt-1">
              {formatOperationalDate(invitation.invitation_status_updated_at)}
              {invitation.invitation_status_updated_by_name
                ? ` · ${invitation.invitation_status_updated_by_name}`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Risposta registrata</dt>
            <dd className="mt-1">
              {formatOperationalDate(invitation.response_recorded_at)}
              {invitation.response_source
                ? ` - ${RESPONSE_SOURCE_LABELS[invitation.response_source]}`
                : ""}
              {invitation.response_recorded_by_name
                ? ` - ${invitation.response_recorded_by_name}`
                : ""}
            </dd>
          </div>
        </dl>
        {invitation.response_history.length > 0 ? (
          <div className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600 md:col-span-2">
            <h3 className="font-semibold text-slate-800">Storico risposte</h3>
            <ol className="mt-2 space-y-2">
              {invitation.response_history.slice(0, 6).map((history) => (
                <li key={history.id} className="rounded-md bg-white px-3 py-2">
                  <div className="font-semibold text-slate-800">
                    {RESPONSE_LABELS[history.response_status]} - {RESPONSE_SOURCE_LABELS[history.source]}
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    {formatOperationalDate(history.recorded_at)}
                    {history.actor_name ? ` - ${history.actor_name}` : ""}
                  </div>
                  {history.response_note ? (
                    <div className="mt-1 whitespace-pre-wrap break-words text-slate-600">
                      {history.response_note}
                    </div>
                  ) : null}
                  {history.delegate_email ? (
                    <div className="mt-1 text-violet-700">
                      Delegato: {[history.delegate_first_name, history.delegate_last_name].filter(Boolean).join(" ")}
                      {history.delegate_role ? ` · ${history.delegate_role}` : ""} · {history.delegate_email}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {invitation.legacy_invited_raw || invitation.legacy_viene_raw || invitation.legacy_presence_raw ? (
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 md:col-span-2">
            Access: Invitato={invitation.legacy_invited_raw || "-"} · Viene={invitation.legacy_viene_raw || "-"} · Presenza={invitation.legacy_presence_raw || "-"}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <SubmitButton pending={pending}>Salva invito</SubmitButton>
          <ActionMessage state={state} />
        </div>
      </form>
      <form
        action={deleteAction}
        onSubmit={(event) => {
          if (!window.confirm(`Rimuovere ${invitation.contact_name} dalla lista evento?`)) {
            event.preventDefault();
          }
        }}
        className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4"
      >
        <input type="hidden" name="invitationId" value={invitation.id} />
        <input type="hidden" name="eventId" value={invitation.event_id} />
        <button
          type="submit"
          disabled={deletePending || invitation.has_sent_email}
          title={
            invitation.has_sent_email
              ? "Non puoi rimuovere un contatto a cui e' gia' stata inviata l'email di invito"
              : undefined
          }
          className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {deletePending ? <PendingSpinner /> : null}
          Rimuovi dalla lista
        </button>
        {invitation.has_sent_email ? (
          <span className="text-xs font-medium text-slate-600">
            Email di invito già inviata: questo contatto non può essere rimosso.
          </span>
        ) : null}
        <ActionMessage state={deleteState} />
      </form>
    </div>
  );
}

function canReview(row: EventInvitationRecord) {
  return row.invitation_status === "approved" || row.invitation_status === "not_approved";
}

function DecisionHistory({ row }: { row: EventInvitationRecord }) {
  if (!row.decisionHistory?.length) return null;
  return (
    <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
      open={row.row_type === "proposal"}>
      <summary className="cursor-pointer font-semibold text-[#1b3272]">
        Storico decisioni ({row.decisionHistory.length})
      </summary>
      <ol className="mt-2 divide-y divide-slate-200">
        {row.decisionHistory.map((entry, index) => (
          <li key={index} className="py-2">
            <div className="font-medium">{entry.outcome}</div>
            <div className="text-slate-600">{entry.who} · {formatOperationalDate(entry.date)}</div>
          </li>
        ))}
      </ol>
    </details>
  );
}

function ReviewProposal({ row, parts, onSaved }: {
  row: EventInvitationRecord;
  parts: EventPart[];
  onSaved: (status: string) => void;
}) {
  const approved = row.invitation_status === "approved";
  const [decision, setDecision] = useState(approved && parts.length ? "approved" : "");
  const [chosen, setChosen] = useState(() => new Set(row.authorizedParts?.map(part => part.id)));
  const [state, action, pending] = useArchiveAction(async (previous, form) => {
    const result = await reviseProposalAction(previous, form);
    if (result.status === "success") onSaved(String(form.get("decision")));
    return result;
  });
  const changed = parts.some(part => chosen.has(part.id) !== !!row.authorizedParts?.some(p => p.id === part.id));
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="eventId" value={row.event_id} />
      <input type="hidden" name="contactId" value={row.contact_id} />
      <input type="hidden" name="versions" value={JSON.stringify(row.proposalVersions)} />
      <fieldset disabled={pending}>
        <legend className="font-semibold text-[#1b3272]">Modifica decisione</legend>
        {[
          ...(approved && parts.length ? [["approved", "Approvato per le parti selezionate"]] : []),
          ["pending", "Da approvare · riapri la proposta agli autorizzatori assegnati"],
          ...(approved ? [["excluded", "Non approvato · escludi dalla lista da invitare"]] : []),
        ].map(([value, label]) => (
          <div key={value} className="mt-2 rounded-xl border border-slate-200">
            <label className="flex cursor-pointer items-center gap-3 p-3 text-sm font-medium">
              <input type="radio" name="decision" value={value} checked={decision === value}
                onChange={() => setDecision(value)} />
              {label}
            </label>
            {value === "approved" && decision === value && (
              <div className="grid gap-2 px-4 pb-4 pl-9 text-sm sm:grid-cols-2">
                {parts.map(part => (
                  <label key={part.id} className="flex items-center gap-2">
                    <input type="checkbox" name="approvedPart" value={part.id} checked={chosen.has(part.id)}
                      onChange={() => {
                        const next = new Set(chosen);
                        if (!next.delete(part.id)) next.add(part.id);
                        setChosen(next);
                      }} />
                    {part.title}
                  </label>
                ))}
                {!chosen.size && <p className="text-red-700">Seleziona almeno una parte.</p>}
              </div>
            )}
          </div>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">La modifica resta nello storico. Nessuna email verrà inviata.</p>
        <button type="submit" disabled={pending || !decision || (decision === "approved" && (!chosen.size || !changed))}
          className="rounded-xl bg-[#1b3272] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {pending ? "Salvataggio…" : "Salva decisione"}
        </button>
      </div>
      <ActionMessage state={state} />
    </form>
  );
}

function InvitationBadges({ invitation }: { invitation: EventInvitationRecord }) {
  const hasRecordedResponse =
    invitation.invitation_status === "invited" &&
    invitation.response_status !== "no_response";
  const responseBadgeClass =
    invitation.response_status === "attending"
      ? "bg-emerald-100 text-emerald-800"
      : "bg-[#1b3272]/10 text-[#1b3272]";
  const participantCount = 1 + Math.max(invitation.companion_count, 0);

  return (
    <div className="flex flex-wrap gap-2 text-xs font-semibold">
      {hasRecordedResponse ? null : (
        <span className={`rounded-full px-2.5 py-1 ${invitation.invitation_status === "approved"
          ? "bg-emerald-100 text-emerald-800" : "bg-[#d43c2f]/10 text-[#b62f24]"}`}>
          {INVITATION_STATUS_LABELS[invitation.invitation_status]}
        </span>
      )}
      <span className={`rounded-full px-2.5 py-1 ${responseBadgeClass}`}>
        {responseLabel(invitation)}
      </span>
      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
        {ATTENDANCE_LABELS[invitation.attendance_status]}
      </span>
      {invitation.attention_flag ? (
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">Da seguire</span>
      ) : null}
      {invitation.response_status === "attending" && invitation.companion_count > 0 ? (
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
          {participantCount} partecipanti
        </span>
      ) : null}
      {invitation.delegate_email ? (
        <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-800">
          Delegato: {delegateName(invitation)}
        </span>
      ) : null}
      {invitation.response_source ? (
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
          {RESPONSE_SOURCE_LABELS[invitation.response_source]}
        </span>
      ) : null}
    </div>
  );
}

function TrashIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className="h-4 w-4"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
    </svg>
  );
}

function SingleRemoveInvitationButton({ invitation }: { invitation: EventInvitationRecord }) {
  const router = useRouter();
  const [state, action, pending] = useArchiveAction(bulkRemoveInvitationsAction);

  useEffect(() => {
    if (state.status === "success") {
      router.refresh();
      return;
    }
    if (state.status === "error") window.alert(state.message);
  }, [router, state.message, state.status]);

  if (canReview(invitation)) return null;
  const disabledTitle = invitation.has_sent_email
    ? "Non puoi rimuovere un contatto a cui è già stata inviata l'email di invito"
    : undefined;

  return (
    <form
      action={action}
      onClick={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.stopPropagation();
        if (!window.confirm(`Rimuovere ${invitation.contact_name} dalla lista evento?`)) {
          event.preventDefault();
        }
      }}
      className="inline-flex shrink-0"
    >
      <input type="hidden" name="eventId" value={invitation.event_id} />
      {invitation.row_type === "invitation" ? (
        <input type="hidden" name="invitationIds" value={invitation.id} />
      ) : (
        invitation.proposal_ids.map((proposalId) => (
          <input key={proposalId} type="hidden" name="proposalIds" value={proposalId} />
        ))
      )}
      <button
        type="submit"
        disabled={pending || invitation.has_sent_email}
        title={disabledTitle ?? `Rimuovi ${invitation.contact_name} dalla lista`}
        aria-label={disabledTitle ?? `Rimuovi ${invitation.contact_name} dalla lista`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
      >
        {pending ? <PendingSpinner className="h-3.5 w-3.5" /> : <TrashIcon />}
      </button>
    </form>
  );
}

function InvitationCard({
  invitation,
  selected,
  onOpenInvitation,
  onOpenContact,
  onToggleInvitation,
}: {
  invitation: EventInvitationRecord;
  selected: boolean;
  onOpenInvitation: (invitation: EventInvitationRecord) => void;
  onOpenContact: (contact: ContactRecord) => void;
  onToggleInvitation: (invitationId: number) => void;
}) {
  return (
    <article
      className={`flex min-h-[170px] flex-col justify-between rounded-xl border p-4 shadow-sm ${
        invitation.attention_flag
          ? "border-amber-300 bg-amber-50/60"
          : "border-[#d9e1f2] bg-white"
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            <SingleRemoveInvitationButton invitation={invitation} />
            <button
              type="button"
              onClick={() => onOpenContact(invitation.contact)}
              className="min-w-0 text-left font-semibold text-[#1b3272] hover:underline"
            >
              {invitation.contact_name}
            </button>
          </div>
          <input
            type="checkbox"
            disabled={invitation.invitation_status === "not_approved"}
            checked={selected}
            onChange={() => onToggleInvitation(invitation.id)}
            aria-label={`Seleziona ${invitation.contact_name}`}
            title={invitation.invitation_status === "approved" ? "Seleziona per spostare in “Da invitare”" : "Seleziona per le azioni massive"}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#1b3272]"
          />
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-slate-600">
          {[invitation.contact_detail, invitation.contact_email].filter(Boolean).join(" · ") ||
            "Nessun dettaglio"}
        </p>
        {invitation.attention_note ? (
          <p className="mt-2 line-clamp-2 text-xs font-medium text-amber-900">
            {invitation.attention_note}
          </p>
        ) : null}
        {invitation.approval_references.length > 0 ? (
          <p className="mt-2 text-xs font-medium text-slate-600">
            Approvazione: {invitation.approval_references.join(", ")}
          </p>
        ) : null}
        {invitation.response_note ? (
          <div className="mt-3 border-l-2 border-emerald-300 pl-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Nota risposta
            </div>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-5 text-slate-700">
              {invitation.response_note}
            </p>
          </div>
        ) : null}
        {invitation.response_status === "attending" && invitation.companion_count > 0 ? (
          <div className="mt-3 border-l-2 border-[#1b3272]/30 pl-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Accompagnatori
            </div>
            <p className="mt-0.5 text-sm leading-5 text-slate-700">
              {invitation.companion_count}{" "}
              {invitation.companion_count === 1 ? "accompagnatore" : "accompagnatori"}
            </p>
            {invitation.companion_names ? (
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-slate-600">
                {invitation.companion_names}
              </p>
            ) : null}
          </div>
        ) : null}
        {invitation.delegate_email ? (
          <div className="mt-3 border-l-2 border-violet-300 pl-3">
            <div className="text-[11px] font-semibold uppercase text-slate-500">
              Delegato per l&apos;evento
            </div>
            <p className="mt-0.5 text-sm font-medium leading-5 text-slate-700">
              {delegateName(invitation)}
            </p>
            {invitation.delegate_role ? (
              <p className="mt-1 text-sm leading-5 text-slate-600">{invitation.delegate_role}</p>
            ) : null}
            <p className="mt-1 break-all text-sm leading-5 text-slate-600">
              {invitation.delegate_email}
            </p>
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <InvitationBadges invitation={invitation} />
        <button
          type="button"
          onClick={() =>
            invitation.row_type === "invitation" || canReview(invitation) || invitation.decisionHistory?.length
              ? onOpenInvitation(invitation)
              : onOpenContact(invitation.contact)
          }
          className="rounded-lg bg-[#1b3272] px-3 py-2 text-sm font-semibold text-white hover:bg-[#263f86]"
        >
          {invitation.row_type === "invitation" ? "Apri invito" : canReview(invitation) ? "Modifica decisione" : invitation.decisionHistory?.length ? "Storico decisioni" : "Apri contatto"}
        </button>
      </div>
    </article>
  );
}

function InvitationsTable({
  invitations,
  selectedInvitationIds,
  sortKey,
  sortDirection,
  hiddenColumnKeys,
  onSort,
  onHideColumn,
  onShowAllColumns,
  onOpenInvitation,
  onOpenContact,
  onToggleInvitation,
  onToggleAll,
}: {
  invitations: EventInvitationRecord[];
  selectedInvitationIds: Set<number>;
  sortKey: InvitationSortKey;
  sortDirection: SortDirection;
  hiddenColumnKeys: Set<InvitationTableColumnKey>;
  onSort: (key: InvitationSortKey) => void;
  onHideColumn: (key: InvitationTableColumnKey) => void;
  onShowAllColumns: () => void;
  onOpenInvitation: (invitation: EventInvitationRecord) => void;
  onOpenContact: (contact: ContactRecord) => void;
  onToggleInvitation: (invitationId: number) => void;
  onToggleAll: () => void;
}) {
  const allSelected =
    invitations.length > 0 &&
    invitations.every((invitation) => selectedInvitationIds.has(invitation.id));

  function header(key: InvitationSortKey, label: string) {
    const arrow = sortKey === key ? (sortDirection === "asc" ? " ↑" : " ↓") : "";
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-pending-feedback="off"
          onClick={() => onSort(key)}
          className="font-semibold text-[#1b3272] hover:text-[#d43c2f]"
        >
          {label}{arrow}
        </button>
        <button
          type="button"
          data-pending-feedback="off"
          onClick={(event) => {
            event.stopPropagation();
            onHideColumn(key as InvitationTableColumnKey);
          }}
          title={`Nascondi ${label}`}
          aria-label={`Nascondi colonna ${label}`}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[11px] font-bold text-slate-500 hover:border-[#d43c2f] hover:text-[#d43c2f]"
        >
          ×
        </button>
      </div>
    );
  }

  function plainHeader(key: InvitationTableColumnKey, label: string) {
    return (
      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-600">{label}</span>
        <button
          type="button"
          data-pending-feedback="off"
          onClick={(event) => {
            event.stopPropagation();
            onHideColumn(key);
          }}
          title={`Nascondi ${label}`}
          aria-label={`Nascondi colonna ${label}`}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white text-[11px] font-bold text-slate-500 hover:border-[#d43c2f] hover:text-[#d43c2f]"
        >
          ×
        </button>
      </div>
    );
  }

  function contactHeader() {
    const sortOptions: { key: InvitationSortKey; label: string }[] = [
      { key: "firstName", label: "Nome" },
      { key: "lastName", label: "Cognome" },
      { key: "role", label: "Carica" },
    ];

    return (
      <div className="min-w-56 space-y-1">
        <div className="font-semibold text-[#1b3272]">Contatto</div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 normal-case shadow-sm">
          {sortOptions.map((option) => {
            const active = sortKey === option.key;
            return (
              <button
                key={option.key}
                type="button"
                data-pending-feedback="off"
                onClick={() => onSort(option.key)}
                aria-pressed={active}
                aria-label={`Ordina per ${option.label.toLowerCase()}`}
                className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                  active
                    ? "border-[#1b3272] bg-[#eef4ff] text-[#1b3272]"
                    : "border-transparent text-[#1b3272] hover:bg-[#1b3272]/10"
                }`}
              >
                {option.label}
                {active ? (sortDirection === "asc" ? " ↑" : " ↓") : ""}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[#d9e1f2] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <p className="text-xs font-medium text-slate-600">
          {hiddenColumnKeys.size > 0
            ? `${hiddenColumnKeys.size} ${
                hiddenColumnKeys.size === 1 ? "colonna nascosta" : "colonne nascoste"
              }`
            : "Tutte le colonne sono visibili"}
        </p>
        <button
          type="button"
          data-pending-feedback="off"
          onClick={onShowAllColumns}
          disabled={hiddenColumnKeys.size === 0}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1b3272] hover:border-[#d43c2f] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Mostra tutte le colonne
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleAll}
                  disabled={invitations.every(row => row.invitation_status === "not_approved")}
                  aria-label="Seleziona tutti gli inviti mostrati"
                  className="h-4 w-4 accent-[#1b3272]"
                />
              </th>
              <th className="px-4 py-3">{contactHeader()}</th>
              {hiddenColumnKeys.has("status") ? null : (
                <th className="px-4 py-3">{header("status", "Stato")}</th>
              )}
              {hiddenColumnKeys.has("approval") ? null : (
                <th className="px-4 py-3">{plainHeader("approval", "Autorizzatori")}</th>
              )}
              {hiddenColumnKeys.has("response") ? null : (
                <th className="px-4 py-3">{header("response", "Risposta")}</th>
              )}
              {hiddenColumnKeys.has("attendance") ? null : (
                <th className="px-4 py-3">{header("attendance", "Presenza")}</th>
              )}
              {hiddenColumnKeys.has("flag") ? null : (
                <th className="px-4 py-3">{header("flag", "Da seguire")}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invitations.map((invitation) => (
              <tr
                key={invitation.id}
                onClick={() =>
                  invitation.row_type === "invitation" || canReview(invitation) || invitation.decisionHistory?.length
                    ? onOpenInvitation(invitation)
                    : onOpenContact(invitation.contact)
                }
                className={`cursor-pointer hover:bg-slate-50 ${
                  invitation.attention_flag ? "bg-amber-50/60" : "bg-white"
                }`}
              >
                <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                  <input
                    type="checkbox"
                    disabled={invitation.invitation_status === "not_approved"}
                    checked={selectedInvitationIds.has(invitation.id)}
                    onChange={() => onToggleInvitation(invitation.id)}
                    aria-label={`Seleziona ${invitation.contact_name}`}
                    title={invitation.invitation_status === "approved" ? "Seleziona per spostare in “Da invitare”" : "Seleziona per le azioni massive"}
                    className="h-4 w-4 accent-[#1b3272]"
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <SingleRemoveInvitationButton invitation={invitation} />
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpenContact(invitation.contact);
                      }}
                      className="text-left font-semibold text-[#1b3272] hover:underline"
                    >
                      {invitation.contact_name}
                    </button>
                  </div>
                  {invitation.row_type === "proposal" && (canReview(invitation) || invitation.decisionHistory?.length) ? (
                    <button type="button" className="mt-1 block text-xs font-semibold text-[#1b3272] underline"
                      onClick={event => { event.stopPropagation(); onOpenInvitation(invitation); }}>
                      {canReview(invitation) ? "Modifica decisione" : "Storico decisioni"}
                    </button>
                  ) : null}
                  {invitation.contact_email ? (
                    <div className="mt-1 text-xs text-slate-500">{invitation.contact_email}</div>
                  ) : null}
                  {invitation.contact_detail ? (
                    <div className="mt-1 max-w-xl text-xs leading-5 text-slate-600">
                      {invitation.contact_detail}
                    </div>
                  ) : null}
                </td>
                {hiddenColumnKeys.has("status") ? null : (
                  <td className={`px-4 py-3 ${invitation.invitation_status === "approved" ? "font-semibold text-emerald-800" : "text-slate-700"}`}>
                    {INVITATION_STATUS_LABELS[invitation.invitation_status]}
                  </td>
                )}
                {hiddenColumnKeys.has("approval") ? null : (
                  <td className="px-4 py-3 text-slate-700">
                    {invitation.approval_references.join(", ") || "—"}
                  </td>
                )}
                {hiddenColumnKeys.has("response") ? null : (
                  <td className="px-4 py-3 text-slate-700">
                    <div>{responseLabel(invitation)}</div>
                    {invitation.response_source ? (
                      <div className="mt-1 text-xs font-semibold text-slate-500">
                        {RESPONSE_SOURCE_LABELS[invitation.response_source]}
                      </div>
                    ) : null}
                    {invitation.response_status === "attending" && invitation.companion_count > 0 ? (
                      <div className="mt-1 text-xs font-semibold text-emerald-800">
                        {1 + invitation.companion_count} partecipanti
                      </div>
                    ) : null}
                    {invitation.response_note ? (
                      <div className="mt-1 max-w-64 whitespace-pre-wrap break-words text-xs leading-5 text-slate-500">
                        {invitation.response_note}
                      </div>
                    ) : null}
                    {invitation.companion_names ? (
                      <div className="mt-1 max-w-64 whitespace-pre-wrap break-words text-xs leading-5 text-slate-500">
                        Accompagnatori: {invitation.companion_names}
                      </div>
                    ) : null}
                    {invitation.delegate_email ? (
                      <div className="mt-1 max-w-64 text-xs leading-5 text-violet-700">
                        Delegato: {delegateName(invitation)}
                        {invitation.delegate_role ? ` · ${invitation.delegate_role}` : ""} · {invitation.delegate_email}
                      </div>
                    ) : null}
                  </td>
                )}
                {hiddenColumnKeys.has("attendance") ? null : (
                  <td className="px-4 py-3 text-slate-700">
                    {ATTENDANCE_LABELS[invitation.attendance_status]}
                  </td>
                )}
                {hiddenColumnKeys.has("flag") ? null : (
                  <td className="px-4 py-3 text-slate-700">
                    {invitation.attention_flag ? invitation.attention_note || "Sì" : "No"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EventExportLinkGroup({
  title,
  pdfHref,
  xlsxHref,
}: {
  title: string;
  pdfHref: string;
  xlsxHref?: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <span className="text-sm font-semibold text-[#1b3272]">{title}</span>
      <span className="flex items-center gap-2">
        <a
          href={pdfHref}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1b3272] hover:border-[#d43c2f]"
        >
          PDF
        </a>
        {xlsxHref ? (
          <a
            href={xlsxHref}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#1b3272] hover:border-[#d43c2f]"
          >
            Excel
          </a>
        ) : null}
      </span>
    </div>
  );
}

export function InvitationManagement({
  parts,
  eventId,
  pageSearch,
  invitations: sourceInvitations,
  summary,
  groups,
  references,
  languages,
  emailTemplates,
  emailBatches,
}: {
  eventId: number;
  parts: EventPart[];
  pageSearch: string;
  invitations: EventInvitationRecord[];
  summary: InvitationSummary;
  groups: Option[];
  references: Option[];
  languages: LanguageOption[];
  emailTemplates: EventEmailTemplateOption[];
  emailBatches: EventEmailBatchRecord[];
}) {
  const [partFilter, setPartFilter] = useState("");
  const [exclusivePart, setExclusivePart] = useState(false);
  const invitations = useMemo(() => sourceInvitations.filter(invitation => {
    const selected = invitation.authorizedParts ?? invitation.part_responses;
    return !partFilter || (selected?.some(r => r.id === partFilter) && (!exclusivePart || selected.length === 1));
  }).map(invitation => parts.length && invitation.part_responses?.length
    ? { ...invitation, contact_detail: [invitation.contact_detail, describeParts(parts, invitation.part_responses)].filter(Boolean).join(" · ") }
    : invitation), [sourceInvitations, parts, partFilter, exclusivePart]);
  const router = useRouter();
  const [search, setSearch] = useState(pageSearch);
  const [exportGroup, setExportGroup] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reviewMessage, setReviewMessage] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const [responseFilter, setResponseFilter] = useState("all");
  const [attendanceFilter, setAttendanceFilter] = useState("all");
  const [flagFilter, setFlagFilter] = useState("all");
  const [sortKey, setSortKey] = useState<InvitationSortKey>("lastName");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [selectedInvitationId, setSelectedInvitationId] = useState<number | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<number | null>(null);
  const [selectedInvitationIds, setSelectedInvitationIds] = useState<Set<number>>(new Set());
  const [contactOverrides, setContactOverrides] = useState<Map<number, ContactRecord>>(new Map());
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkResponseModalOpen, setBulkResponseModalOpen] = useState(false);
  const [pendingUndo, setPendingUndo] = useState<BulkUndoItem[]>([]);
  const [undoPayload, setUndoPayload] = useState<BulkUndoItem[]>([]);
  const [bulkState, bulkAction, bulkPending] = useArchiveAction(bulkUpdateInvitationStatusAction);
  const [bulkResponseState, bulkResponseAction, bulkResponsePending] = useArchiveAction(
    bulkUpdateInvitationResponseAction,
  );
  const [bulkRemoveState, bulkRemoveAction, bulkRemovePending] = useArchiveAction(
    bulkRemoveInvitationsAction,
  );
  const [undoState, undoAction, undoPending] = useArchiveAction(undoBulkInvitationStatusAction);
  const [approvalState, approvalAction, approvalPending] = useArchiveAction(async (previous, formData) => {
    const result = await addApprovedProposalsAction(previous, formData);
    if (result.status === "success") applySummaryFilter({ status: "selected", response: "all" });
    return result;
  });
  const deferredSearch = useDeferredValue(search);
  const requestedSearchRef = useRef(pageSearch);
  const viewPreferenceKey = `event-invitations-view:${eventId}`;
  const tableColumnsPreferenceKey = `${viewPreferenceKey}:table-columns:hidden`;
  const [hiddenTableColumns, setHiddenTableColumns] = useState<
    Set<InvitationTableColumnKey>
  >(() => readHiddenInvitationColumns(tableColumnsPreferenceKey));
  const viewMode = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      window.addEventListener("event-invitations-view-change", onStoreChange);
      return () => {
        window.removeEventListener("storage", onStoreChange);
        window.removeEventListener("event-invitations-view-change", onStoreChange);
      };
    },
    () => window.localStorage.getItem(viewPreferenceKey) === "table" ? "table" : "cards",
    () => "cards",
  ) as InvitationViewMode;

  function changeViewMode(nextMode: InvitationViewMode) {
    window.localStorage.setItem(viewPreferenceKey, nextMode);
    window.dispatchEvent(new Event("event-invitations-view-change"));
  }

  function exportUrl(type: string, format: "pdf" | "xlsx") {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (exportGroup) params.set("groups", exportGroup);
    if (partFilter) params.set("part", partFilter);
    if (partFilter && exclusivePart) params.set("exclusivePart", "1");
    params.set("type", type);
    params.set("format", format);
    return `/api/exports/events/${eventId}?${params.toString()}`;
  }

  function toggleSort(nextKey: InvitationSortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => current === "asc" ? "desc" : "asc");
      return;
    }
    setSortKey(nextKey);
    setSortDirection("asc");
  }

  function storeHiddenTableColumns(nextHiddenColumns: Set<InvitationTableColumnKey>) {
    window.localStorage.setItem(
      tableColumnsPreferenceKey,
      JSON.stringify([...nextHiddenColumns]),
    );
  }

  function hideTableColumn(columnKey: InvitationTableColumnKey) {
    setHiddenTableColumns((current) => {
      const next = new Set(current).add(columnKey);
      storeHiddenTableColumns(next);
      return next;
    });

    if (sortKey === columnKey) {
      setSortKey("lastName");
      setSortDirection("asc");
    }
  }

  function showAllTableColumns() {
    const next = new Set<InvitationTableColumnKey>();
    setHiddenTableColumns(next);
    storeHiddenTableColumns(next);
  }

  function applySummaryFilter(filter: Pick<SummaryFilter, "status" | "response">) {
    setSearch("");
    setReviewMessage("");
    setStatusFilter(filter.status);
    setResponseFilter(filter.response);
    setAttendanceFilter("all");
    setFlagFilter("all");
    setSelectedInvitationIds(new Set());
    if (["approved", "not_approved", "pending_approval"].includes(filter.status)) {
      setPartFilter("");
      setExclusivePart(false);
      listRef.current?.scrollIntoView();
    }
  }

  function toggleInvitation(invitationId: number) {
    const invitation = invitations.find((item) => item.id === invitationId);
    if (!invitation) return;
    setSelectedInvitationIds((current) => {
      const next = new Set(current);
      if (next.has(invitationId)) next.delete(invitationId);
      else next.add(invitationId);
      return next;
    });
  }

  const selectedInvitation = useMemo(() => {
    if (!selectedInvitationId) return null;
    return invitations.find((invitation) => invitation.id === selectedInvitationId) ?? null;
  }, [invitations, selectedInvitationId]);

  const selectedContact = useMemo(() => {
    if (!selectedContactId) return null;
    const overriddenContact = contactOverrides.get(selectedContactId);
    if (overriddenContact) return overriddenContact;
    return invitations.find((invitation) => invitation.contact_id === selectedContactId)?.contact ?? null;
  }, [contactOverrides, invitations, selectedContactId]);

  const updateSelectedContact = useCallback((updatedContact: ContactRecord) => {
    setContactOverrides((current) => {
      const next = new Map(current);
      next.set(updatedContact.id, updatedContact);
      return next;
    });
  }, []);

  function toggleAllVisible() {
    const allSelected =
      visibleInvitations.length > 0 &&
      visibleInvitations.every((invitation) => selectedInvitationIds.has(invitation.id));
    setSelectedInvitationIds((current) => {
      const next = new Set(current);
      for (const invitation of visibleInvitations) {
        if (invitation.invitation_status === "not_approved") continue;
        if (allSelected) next.delete(invitation.id);
        else next.add(invitation.id);
      }
      return next;
    });
  }

  useEffect(() => {
    if (bulkState.status === "error" || bulkResponseState.status === "error") {
      const timeout = window.setTimeout(() => setPendingUndo([]), 0);
      return () => window.clearTimeout(timeout);
    }
    if (
      bulkState.status !== "success" &&
      bulkResponseState.status !== "success"
    ) return;
    if (pendingUndo.length === 0) return;
    const timeout = window.setTimeout(() => {
      setUndoPayload(pendingUndo);
      setPendingUndo([]);
      setSelectedInvitationIds(new Set());
      setBulkModalOpen(false);
      setBulkResponseModalOpen(false);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [bulkResponseState.status, bulkState.status, pendingUndo]);

  useEffect(() => {
    if (undoState.status !== "success") return;
    const timeout = window.setTimeout(() => setUndoPayload([]), 0);
    return () => window.clearTimeout(timeout);
  }, [undoState.status]);

  useEffect(() => {
    if (bulkRemoveState.status !== "success") return;
    const timeout = window.setTimeout(() => setSelectedInvitationIds(new Set()), 0);
    return () => window.clearTimeout(timeout);
  }, [bulkRemoveState.status]);

  useEffect(() => {
    const nextSearch = search.trim();
    if (nextSearch === requestedSearchRef.current) return;

    const timeout = window.setTimeout(() => {
      requestedSearchRef.current = nextSearch;
      const params = new URLSearchParams();
      if (nextSearch) params.set("q", nextSearch);
      const query = params.toString();
      router.replace(`/dashboard/events/${eventId}${query ? `?${query}` : ""}`, {
        scroll: false,
      });
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [eventId, router, search]);

  const filteredInvitations = (() => {
    const term = normalizeContactSearch(deferredSearch.trim());
    const filtered = invitations.filter((invitation) => {
      const partResponse = invitation.part_responses?.find(r => r.id === partFilter);
      const filteredResponse = partResponse ? (partResponse.response === "delegated" ? "attending" : partResponse.response) : invitation.response_status;
      const haystack = normalizeContactSearch(
        [
          invitation.contact_name,
          invitation.contact_detail,
          invitation.contact_email,
          invitation.attention_note,
          invitation.notes,
          invitation.response_note,
          invitation.delegate_first_name,
          invitation.delegate_last_name,
          invitation.delegate_email,
          invitation.delegate_role,
          invitation.approval_references.join(" "),
        ]
          .filter(Boolean)
          .join(" "),
      );
      return (
        (!term || haystack.includes(term)) &&
        (statusFilter === "all" ? invitation.invitation_status !== "not_approved" : invitation.invitation_status === statusFilter) &&
        (responseFilter === "all" ||
          (responseFilter === "not_applicable"
            ? invitation.invitation_status !== "invited"
            : responseFilter === "participants"
              ? invitation.invitation_status === "invited" &&
                (filteredResponse === "attending" || Boolean(invitation.delegate_email))
              : invitation.invitation_status === "invited" &&
                filteredResponse === responseFilter)) &&
        (attendanceFilter === "all" || invitation.attendance_status === attendanceFilter) &&
        (flagFilter === "all" ||
          (flagFilter === "flagged" ? invitation.attention_flag : !invitation.attention_flag))
      );
    });

    const direction = sortDirection === "asc" ? 1 : -1;
    return filtered.sort((a, b) => {
      const values: Record<InvitationSortKey, [string | number, string | number]> = {
        firstName: [a.contact.first_name ?? "", b.contact.first_name ?? ""],
        lastName: [a.contact.last_name ?? "", b.contact.last_name ?? ""],
        role: [
          a.contact.institutional_role ?? a.contact.institution ?? "",
          b.contact.institutional_role ?? b.contact.institution ?? "",
        ],
        status: [
          INVITATION_STATUS_LABELS[a.invitation_status],
          INVITATION_STATUS_LABELS[b.invitation_status],
        ],
        response: [responseLabel(a), responseLabel(b)],
        attendance: [ATTENDANCE_LABELS[a.attendance_status], ATTENDANCE_LABELS[b.attendance_status]],
        flag: [Number(a.attention_flag), Number(b.attention_flag)],
      };
      const [aValue, bValue] = values[sortKey];
      return String(aValue).localeCompare(String(bValue), "it", { numeric: true }) * direction;
    });
  })();
  const filterKey = JSON.stringify([deferredSearch, partFilter, exclusivePart, statusFilter, responseFilter, attendanceFilter, flagFilter, sortKey, sortDirection]);
  const [pagination, setPagination] = useState({ key: "", page: 1 });
  const totalPages = Math.max(1, Math.ceil(filteredInvitations.length / 80));
  const currentPage = pagination.key === filterKey ? Math.min(pagination.page, totalPages) : 1;
  const visibleInvitations = filteredInvitations.slice((currentPage - 1) * 80, currentPage * 80);
  const selectedInvitedRows = invitations.filter(
    (invitation) =>
      selectedInvitationIds.has(invitation.id) &&
      invitation.row_type === "invitation" &&
      invitation.invitation_status === "invited",
  );
  const selectedRows = invitations.filter((invitation) =>
    selectedInvitationIds.has(invitation.id),
  );
  const filteredApprovals = filteredInvitations.filter(row => row.invitation_status === "approved");
  const selectedApprovals = filteredApprovals.filter(row => selectedInvitationIds.has(row.id));
  const hasSelectedApprovals = sourceInvitations.some(row =>
    row.invitation_status === "approved" && selectedInvitationIds.has(row.id));
  const selectedRowsWithSentEmail = selectedRows.filter(
    (invitation) => invitation.has_sent_email,
  );
  const summaryFilters: SummaryFilter[] = [
    { label: "Totale lista", value: summary.total, status: "all", response: "all" },
    {
      label: "Da approvare",
      value: summary.pendingApproval,
      status: "pending_approval",
      response: "all",
    },
    { label: "Approvati", value: summary.approved, status: "approved", response: "all" },
    { label: "Da invitare", value: summary.selected, status: "selected", response: "all" },
    { label: "Invitati", value: summary.invited, status: "invited", response: "all" },
    {
      label: "Partecipa",
      value: summary.attending,
      status: "invited",
      response: "participants",
    },
    {
      label: "Non partecipa",
      value: summary.declined,
      status: "invited",
      response: "declined",
    },
    { label: "Forse", value: summary.maybe, status: "invited", response: "maybe" },
    {
      label: "Nessuna risposta",
      value: summary.noResponse,
      status: "invited",
      response: "no_response",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-3 gap-2 xl:grid-cols-9" aria-label="Riepilogo inviti e risposte">
        {summaryFilters.map((filter) => {
          const active =
            search === "" &&
            statusFilter === filter.status &&
            responseFilter === filter.response &&
            attendanceFilter === "all" &&
            flagFilter === "all";

          return (
            <button
              key={filter.label}
              type="button"
              disabled={filter.value === 0}
              aria-pressed={active}
              aria-label={`${filter.label}: ${filter.value}. Filtra la lista`}
              onClick={() => applySummaryFilter(filter)}
              className={`min-w-0 rounded-lg border bg-white px-3 py-3 text-left shadow-sm transition ${
                active
                  ? "border-[#1b3272] ring-2 ring-[#1b3272]/20"
                  : "border-[#d9e1f2] hover:border-[#1b3272] hover:bg-slate-50"
              } disabled:cursor-default disabled:hover:border-[#d9e1f2] disabled:hover:bg-white`}
            >
              <span className="block text-2xl font-semibold text-[#1b3272]">{filter.value}</span>
              <span className="mt-1 block text-xs font-medium text-slate-600">{filter.label}</span>
            </button>
          );
        })}
      </section>

      {summary.notApproved > 0 && (
        <button type="button" onClick={() => applySummaryFilter({ status: "not_approved", response: "all" })}
          className="text-sm font-semibold text-slate-700 underline">
          Mostra non approvati ({summary.notApproved})
        </button>
      )}
      {summary.approved > 0 && (
        <p className="text-sm text-emerald-900">
          <button type="button" className="font-semibold underline"
            onClick={() => applySummaryFilter({ status: "approved", response: "all" })}>
            Mostra gli approvati
          </button>{" "}
          per spostarli in “Da invitare”.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <section className="rounded-xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <AddInvitationForm parts={parts} eventId={eventId} resetToken={summary.total} />
        </section>

        <Link
          href={`/dashboard/events/${eventId}/build`}
          className="inline-flex items-center justify-center self-end rounded-xl bg-[#d43c2f] px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#bb3025]"
        >
          Costruisci lista con filtri
        </Link>
      </div>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <button
            type="button"
            disabled={hasSelectedApprovals || selectedInvitationIds.size === 0}
            onClick={() => setBulkModalOpen(true)}
            className="rounded-xl bg-[#1b3272] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#263f86] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Cambia stato ({selectedInvitationIds.size})
          </button>
          <button
            type="button"
            disabled={hasSelectedApprovals || selectedInvitedRows.length === 0 || parts.length > 0}
                  title={parts.length ? "Apri un invito per registrare le risposte alle singole parti" : undefined}
                  onClick={() => setBulkResponseModalOpen(true)}
            className="rounded-xl border border-[#1b3272] bg-white px-4 py-2.5 text-sm font-semibold text-[#1b3272] hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Registra risposta ({selectedInvitedRows.length})
          </button>
          {undoPayload.length > 0 && !parts.length ? (
            <form action={undoAction}>
              <input type="hidden" name="eventId" value={eventId} />
              <input type="hidden" name="previousStates" value={JSON.stringify(undoPayload)} />
              <button
                type="submit"
                disabled={undoPending}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                {undoPending ? <PendingSpinner /> : null}
                Annulla ultima modifica massiva
              </button>
            </form>
          ) : null}
          <span className="text-sm text-slate-600">
            {hasSelectedApprovals ? "Usa “Sposta in Da invitare” nella lista evento."
              : "Per un’approvazione ricevuta fuori dall’app, seleziona la proposta in attesa e scegli “Cambia stato”."}
          </span>
          <div className="basis-full">
            <div className="space-y-2">
              <ActionMessage state={bulkState} />
              <ActionMessage state={bulkResponseState} />
              <ActionMessage state={undoState} />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <h2 className="text-lg font-semibold text-[#1b3272]">Stampe ed export</h2>
          <label className="mt-3 block text-sm font-medium text-slate-700">
            Gruppo da esportare
            <select
              value={exportGroup}
              onChange={(event) => setExportGroup(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 md:max-w-md"
            >
              <option value="">Tutti i gruppi</option>
              {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          <p className="mt-2 text-sm text-slate-600">Il gruppo selezionato e la ricerca si applicano alle stampe PDF e agli export Excel.</p>
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            <EventExportLinkGroup
              title="Lista invitati"
              pdfHref={exportUrl("invitations", "pdf")}
              xlsxHref={exportUrl("invitations", "xlsx")}
            />
            <EventExportLinkGroup
              title="Invitati per gruppo"
              pdfHref={exportUrl("invitations_by_group", "pdf")}
              xlsxHref={exportUrl("invitations_by_group", "xlsx")}
            />
            <EventExportLinkGroup
              title="Risposte"
              pdfHref={exportUrl("responses", "pdf")}
              xlsxHref={exportUrl("responses", "xlsx")}
            />
            <EventExportLinkGroup
              title="Partecipanti"
              pdfHref={exportUrl("participants", "pdf")}
              xlsxHref={exportUrl("participants", "xlsx")}
            />
            <EventExportLinkGroup
              title="Da ricontattare"
              pdfHref={exportUrl("followup", "pdf")}
              xlsxHref={exportUrl("followup", "xlsx")}
            />
            <EventExportLinkGroup
              title="Non ancora invitati"
              pdfHref={exportUrl("not_invited", "pdf")}
              xlsxHref={exportUrl("not_invited", "xlsx")}
            />
            <EventExportLinkGroup
              title="Proposte"
              pdfHref={exportUrl("proposals", "pdf")}
              xlsxHref={exportUrl("proposals", "xlsx")}
            />
            <EventExportLinkGroup
              title="Etichette"
              pdfHref={exportUrl("labels", "pdf")}
            />
          </div>
        </div>

        <EventEmailPanel
          parts={parts}
          eventId={eventId}
          templates={emailTemplates}
          selectedListPartId={partFilter}
          batches={emailBatches}
          invitations={invitations.filter(row => row.row_type === "invitation")}
          selectedInvitationIds={selectedInvitationIds}
        />

        <div ref={listRef} className="scroll-mt-4 rounded-xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-[#1b3272]">Lista evento</h2>
              <p className="mt-1 text-sm text-slate-600">
                {visibleInvitations.length} contatti in questa pagina · {filteredInvitations.length} contatti totali filtrati
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <form
                action={bulkRemoveAction}
                onSubmit={(event) => {
                  if (!window.confirm(
                    `Rimuovere dalla lista ${selectedRows.length} ${
                      selectedRows.length === 1 ? "contatto selezionato" : "contatti selezionati"
                    }?`,
                  )) {
                    event.preventDefault();
                  }
                }}
              >
                <input type="hidden" name="eventId" value={eventId} />
                {selectedRows
                  .filter((invitation) => invitation.row_type === "invitation")
                  .map((invitation) => (
                    <input key={invitation.id} type="hidden" name="invitationIds" value={invitation.id} />
                  ))}
                {selectedRows
                  .filter((invitation) => invitation.row_type === "proposal")
                  .flatMap((invitation) => invitation.proposal_ids)
                  .map((proposalId) => (
                    <input key={proposalId} type="hidden" name="proposalIds" value={proposalId} />
                  ))}
                <button
                  type="submit"
                  disabled={
                    hasSelectedApprovals ||
                    selectedRows.length === 0 ||
                    selectedRowsWithSentEmail.length > 0 ||
                    bulkRemovePending
                  }
                  title={
                    selectedRowsWithSentEmail.length > 0
                      ? "Deseleziona i contatti a cui è già stata inviata l'email di invito"
                      : undefined
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {bulkRemovePending ? <PendingSpinner /> : <TrashIcon />}
                  Rimuovi dalla lista ({selectedRows.length})
                </button>
              </form>
              <div className="flex rounded-lg border border-slate-300 bg-white p-1 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => changeViewMode("cards")}
                  aria-pressed={viewMode === "cards"}
                  className={`rounded-md px-3 py-2 ${
                    viewMode === "cards" ? "bg-[#1b3272] text-white" : "text-[#1b3272] hover:bg-slate-50"
                  }`}
                >
                  Schede
                </button>
                <button
                  type="button"
                  onClick={() => changeViewMode("table")}
                  aria-pressed={viewMode === "table"}
                  className={`rounded-md px-3 py-2 ${
                    viewMode === "table" ? "bg-[#1b3272] text-white" : "text-[#1b3272] hover:bg-slate-50"
                  }`}
                >
                  Tabella
                </button>
              </div>
            </div>
          </div>
          {selectedRowsWithSentEmail.length > 0 ? (
            <p className="mt-3 text-xs font-semibold text-red-700">
              Deseleziona {selectedRowsWithSentEmail.length === 1 ? "il contatto" : "i contatti"} con
              email già inviata per poter rimuovere gli altri.
            </p>
          ) : null}
          <div className="mt-3">
            <ActionMessage state={bulkRemoveState} />
          </div>
          {totalPages > 1 && <nav aria-label="Pagine lista evento" className="mt-3 flex items-center gap-3 text-sm">
            <button type="button" disabled={currentPage === 1} onClick={() => setPagination({ key: filterKey, page: currentPage - 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">Precedente</button>
            <span>Pagina {currentPage} di {totalPages}</span>
            <button type="button" disabled={currentPage === totalPages} onClick={() => setPagination({ key: filterKey, page: currentPage + 1 })} className="rounded-lg border px-3 py-2 disabled:opacity-40">Successiva</button>
          </nav>}
          {parts.length > 0 && <label className="mt-4 block text-sm font-medium">Parte dell’evento<select className={inputClass} value={partFilter} onChange={e => setPartFilter(e.target.value)}><option value="">Tutte le parti</option>{parts.map(part => <option key={part.id} value={part.id}>{part.title}</option>)}</select></label>}
          {partFilter && <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={exclusivePart} onChange={e => setExclusivePart(e.target.checked)} />
            Solo questa parte (escludi chi è invitato anche ad altre parti)
          </label>}
          <div className="mt-4 grid gap-2 md:grid-cols-5 md:items-end">
            <label className="text-sm font-medium text-slate-700">
              Cerca tra gli invitati
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nome, istituzione, carica o email"
                aria-label="Cerca tra gli invitati"
                autoComplete="off"
                className={inputClass}
              />
            </label>
            <select
              value={statusFilter}
              onChange={(event) => {
                if (hasSelectedApprovals) setSelectedInvitationIds(new Set());
                setStatusFilter(event.target.value);
              }}
              aria-label="Filtra per stato invito"
              className={inputClass}
            >
              <option value="all">Tutti gli stati</option>
              <option value="pending_approval">Da approvare</option>
              <option value="approved">Approvato</option>
              <option value="not_approved">Non approvato</option>
              <option value="draft">Bozza</option>
              <option value="proposed">Proposto</option>
              <option value="selected">Da invitare</option>
              <option value="invited">Invitato</option>
              <option value="excluded">Escluso</option>
            </select>
            <select
              value={responseFilter}
              onChange={(event) => setResponseFilter(event.target.value)}
              aria-label="Filtra per risposta"
              className={inputClass}
            >
              <option value="all">Tutte le risposte</option>
              <option value="not_applicable">N/A</option>
              <option value="no_response">Nessuna risposta</option>
              <option value="participants">Partecipanti e delegati</option>
              <option value="attending">Partecipa</option>
              <option value="declined">Non partecipa</option>
              <option value="maybe">Forse</option>
            </select>
            <select
              value={attendanceFilter}
              onChange={(event) => setAttendanceFilter(event.target.value)}
              aria-label="Filtra per presenza"
              className={inputClass}
            >
              <option value="all">Tutte le presenze</option>
              <option value="unknown">Non verificata</option>
              <option value="attended">Presente</option>
              <option value="absent">Assente</option>
            </select>
            <select
              value={flagFilter}
              onChange={(event) => setFlagFilter(event.target.value)}
              aria-label="Filtra per flag"
              className={inputClass}
            >
              <option value="all">Tutti i contatti</option>
              <option value="flagged">Solo da seguire</option>
              <option value="unflagged">Escludi da seguire</option>
            </select>
          </div>
          {reviewMessage && <p role="status" className="mt-3 text-sm text-emerald-800">{reviewMessage}</p>}
          {filteredApprovals.length > 0 && (
            <form action={approvalAction} className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4 text-sm">
              <input type="hidden" name="eventId" value={eventId} />
              {selectedApprovals.map(row => (
                <input key={row.id} type="hidden" name="contactIds" value={row.contact_id} />
              ))}
              <button type="button" disabled={approvalPending} className="font-semibold text-[#1b3272] underline"
                onClick={() => setSelectedInvitationIds(selectedApprovals.length === filteredApprovals.length
                  ? new Set() : new Set(filteredApprovals.map(row => row.id)))}>
                {selectedApprovals.length === filteredApprovals.length
                  ? "Deseleziona tutti" : `Seleziona tutti gli approvati (${filteredApprovals.length})`}
              </button>
              <button type="submit" disabled={!selectedApprovals.length || approvalPending}
                className="rounded-xl bg-emerald-800 px-4 py-2.5 font-semibold text-white hover:bg-emerald-900 disabled:opacity-40">
                Sposta in “Da invitare” ({selectedApprovals.length})
              </button>
              <span className="text-slate-600">Solo gli approvati selezionati. Nessuna email verrà inviata.</span>
            </form>
          )}
          {(approvalState.status === "error" || (approvalState.status === "success" && statusFilter === "selected")) && (
            <div role="status" className="mt-3"><ActionMessage state={approvalState} /></div>
          )}
        </div>

        {visibleInvitations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-slate-500">
            Nessun invitato corrisponde ai filtri selezionati.
          </p>
        ) : viewMode === "table" ? (
          <InvitationsTable
            invitations={visibleInvitations}
            selectedInvitationIds={selectedInvitationIds}
            sortKey={sortKey}
            sortDirection={sortDirection}
            hiddenColumnKeys={hiddenTableColumns}
            onSort={toggleSort}
            onHideColumn={hideTableColumn}
            onShowAllColumns={showAllTableColumns}
            onOpenInvitation={(invitation) => setSelectedInvitationId(invitation.id)}
            onOpenContact={(contact) => setSelectedContactId(contact.id)}
            onToggleInvitation={toggleInvitation}
            onToggleAll={toggleAllVisible}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleInvitations.map((invitation) => (
              <InvitationCard
                key={invitation.id}
                invitation={invitation}
                selected={selectedInvitationIds.has(invitation.id)}
                onOpenInvitation={(item) => setSelectedInvitationId(item.id)}
                onOpenContact={(contact) => setSelectedContactId(contact.id)}
                onToggleInvitation={toggleInvitation}
              />
            ))}
          </div>
        )}
      </section>

      {bulkModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-8"
          role="dialog"
          aria-modal="true"
          aria-label="Modifica massiva stato"
          onClick={() => setBulkModalOpen(false)}
        >
          <form
            action={bulkAction}
            onSubmit={() => {
              setPendingUndo(
                invitations
                  .filter((invitation) => selectedInvitationIds.has(invitation.id))
                  .map((invitation) => ({
                    id: invitation.id,
                    contactId: invitation.contact_id,
                    rowType: invitation.row_type,
                    status: invitation.invitation_status,
                    proposalIds: invitation.proposal_ids,
                    responseStatus: invitation.response_status,
                    responseSource: invitation.response_source,
                    attendanceStatus: invitation.attendance_status,
                    responseNote: invitation.response_note,
                    companionCount: invitation.companion_count,
                    companionNames: invitation.companion_names,
                    delegateFirstName: invitation.delegate_first_name,
                    delegateLastName: invitation.delegate_last_name,
                    delegateEmail: invitation.delegate_email,
                    delegateRole: invitation.delegate_role,
                    invitedAt: invitation.invited_at,
                    responseRecordedAt: invitation.response_recorded_at,
                    responseRecordedByProfileId: invitation.response_recorded_by_profile_id,
                  })),
              );
            }}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-[#d9e1f2] bg-white p-5 shadow-xl"
          >
            <input type="hidden" name="eventId" value={eventId} />
            {invitations
              .filter(
                (invitation) =>
                  selectedInvitationIds.has(invitation.id) &&
                  invitation.row_type === "invitation",
              )
              .map((invitation) => (
                <input
                  key={invitation.id}
                  type="hidden"
                  name="invitationIds"
                  value={invitation.id}
                />
              ))}
            {invitations
              .filter(
                (invitation) =>
                  selectedInvitationIds.has(invitation.id) &&
                  invitation.row_type === "proposal",
              )
              .map((invitation) => (
                <input
                  key={invitation.id}
                  type="hidden"
                  name="proposalContactIds"
                  value={invitation.contact_id}
                />
              ))}
            <div>
              <h2 className="text-xl font-semibold text-[#1b3272]">Cambia stato</h2>
              <p className="mt-1 text-sm text-slate-600">
                Imposta lo stesso stato per {selectedInvitationIds.size}{" "}
                {selectedInvitationIds.size === 1 ? "contatto selezionato" : "contatti selezionati"}.
              </p>
            </div>
            <label className="text-sm font-medium text-slate-700">
              Nuovo stato
              <select name="invitationStatus" defaultValue="selected" className={inputClass}>
                <option value="draft">Bozza</option>
                <option value="proposed">Proposto</option>
                <option value="selected">Da invitare</option>
                <option value="invited">Invitato</option>
                <option value="excluded">Escluso</option>
              </select>
            </label>
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Annulla
              </button>
              <SubmitButton pending={bulkPending}>Applica stato</SubmitButton>
            </div>
          </form>
        </div>
      ) : null}

      {bulkResponseModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4 py-8"
          role="dialog"
          aria-modal="true"
          aria-label="Registra risposta massiva"
          onClick={() => setBulkResponseModalOpen(false)}
        >
          <form
            action={bulkResponseAction}
            onSubmit={() => {
              setPendingUndo(
                selectedInvitedRows.map((invitation) => ({
                  id: invitation.id,
                  contactId: invitation.contact_id,
                  rowType: invitation.row_type,
                  status: invitation.invitation_status,
                  proposalIds: invitation.proposal_ids,
                  responseStatus: invitation.response_status,
                  responseSource: invitation.response_source,
                  attendanceStatus: invitation.attendance_status,
                  responseNote: invitation.response_note,
                  companionCount: invitation.companion_count,
                  companionNames: invitation.companion_names,
                  delegateFirstName: invitation.delegate_first_name,
                  delegateLastName: invitation.delegate_last_name,
                  delegateEmail: invitation.delegate_email,
                  delegateRole: invitation.delegate_role,
                  invitedAt: invitation.invited_at,
                  responseRecordedAt: invitation.response_recorded_at,
                  responseRecordedByProfileId: invitation.response_recorded_by_profile_id,
                })),
              );
            }}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-xl border border-[#d9e1f2] bg-white p-5 shadow-xl"
          >
            <input type="hidden" name="eventId" value={eventId} />
            {selectedInvitedRows.map((invitation) => (
              <input
                key={invitation.id}
                type="hidden"
                name="invitationIds"
                value={invitation.id}
              />
            ))}
            <div>
              <h2 className="text-xl font-semibold text-[#1b3272]">Registra risposta</h2>
              <p className="mt-1 text-sm text-slate-600">
                La risposta sarà applicata a {selectedInvitedRows.length}{" "}
                {selectedInvitedRows.length === 1 ? "invitato" : "invitati"}.
              </p>
            </div>
            <label className="text-sm font-medium text-slate-700">
              Risposta
              <select name="responseStatus" defaultValue="attending" className={inputClass}>
                <option value="no_response">Nessuna risposta</option>
                <option value="attending">Partecipa</option>
                <option value="declined">Non partecipa</option>
                <option value="maybe">Forse</option>
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">
              Nota risposta
              <textarea
                name="responseNote"
                rows={3}
                placeholder="Es. conferma ricevuta telefonicamente"
                className={inputClass}
              />
            </label>
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setBulkResponseModalOpen(false)}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Annulla
              </button>
              <SubmitButton pending={bulkResponsePending}>Applica risposta</SubmitButton>
            </div>
          </form>
        </div>
      ) : null}

      {selectedInvitation ? (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-slate-950/40 px-4 py-8"
          role="dialog"
          aria-modal="true"
          aria-label={selectedInvitation.row_type === "proposal" ? "Decisione sulla proposta" : "Dettaglio invito"}
          onClick={() => setSelectedInvitationId(null)}
        >
          <div
            className={`w-full max-w-3xl overflow-hidden rounded-xl border bg-white shadow-xl ${
              selectedInvitation.attention_flag ? "border-amber-300" : "border-[#d9e1f2]"
            }`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={`flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 ${
              selectedInvitation.attention_flag ? "border-amber-200 bg-amber-50" : "border-slate-200"
            }`}>
              <div>
                <button
                  type="button"
                  onClick={() => setSelectedContactId(selectedInvitation.contact_id)}
                  className="text-left text-xl font-semibold text-[#1b3272] hover:underline"
                >
                  {selectedInvitation.contact_name}
                </button>
                <p className="mt-1 text-sm text-slate-600">
                  {[selectedInvitation.contact_detail, selectedInvitation.contact_email]
                    .filter(Boolean)
                    .join(" · ") || "Dettaglio invito"}
                </p>
                {selectedInvitation.approval_references.length > 0 && (
                  <p className="mt-2 text-sm font-medium text-emerald-800">
                    Approvazione: {selectedInvitation.approval_references.join(", ")}
                  </p>
                )}
                <div className="mt-3">
                  <InvitationBadges invitation={selectedInvitation} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvitationId(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-white"
              >
                Chiudi
              </button>
            </div>
            <div className="px-5 py-5">
              {selectedInvitation.row_type === "proposal" ? (
                canReview(selectedInvitation) && <ReviewProposal key={selectedInvitation.id} row={selectedInvitation}
                  parts={parts} onSaved={decision => {
                    setSelectedInvitationId(null);
                    const status = decision === "pending" ? "pending_approval" : decision === "excluded" ? "not_approved" : "approved";
                    applySummaryFilter({ status, response: "all" });
                    setReviewMessage(`${selectedInvitation.contact_name} · ${INVITATION_STATUS_LABELS[status]}. Nessuna email inviata.`);
                  }} />
              ) : parts.length > 0 ? <CompositeInvitationEditor key={`${selectedInvitation.id}:${JSON.stringify(selectedInvitation.part_responses)}`} invitation={selectedInvitation} parts={parts} /> : <InvitationEditor
                key={`${selectedInvitation.id}:${selectedInvitation.invitation_status}:${selectedInvitation.response_status}:${selectedInvitation.attendance_status}:${selectedInvitation.attention_flag}:${selectedInvitation.attention_note ?? ""}:${selectedInvitation.response_note ?? ""}:${selectedInvitation.companion_count}:${selectedInvitation.companion_names ?? ""}:${selectedInvitation.delegate_email ?? ""}:${selectedInvitation.delegate_role ?? ""}:${selectedInvitation.notes ?? ""}`}
                invitation={selectedInvitation}
              />}
              <DecisionHistory row={selectedInvitation} />
            </div>
          </div>
        </div>
      ) : null}

      {selectedContact ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 px-4 py-8"
          role="dialog"
          aria-modal="true"
          aria-label="Scheda contatto"
          onClick={() => setSelectedContactId(null)}
        >
          <div
            className="w-full max-w-5xl overflow-hidden rounded-xl border border-[#d9e1f2] bg-white shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-xl font-semibold text-[#1b3272]">
                  {[selectedContact.first_name, selectedContact.last_name].filter(Boolean).join(" ") ||
                    selectedContact.institution ||
                    "Contatto senza nome"}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {[selectedContact.institutional_role, selectedContact.institution, selectedContact.email]
                    .filter(Boolean)
                    .join(" · ") || "Scheda contatto"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedContactId(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Chiudi
              </button>
            </div>
            <div className="px-5 py-5">
              <ContactEditor
                key={selectedContact.id}
                contact={selectedContact}
                groups={groups}
                references={references}
                languages={languages}
                isManager
                onContactUpdated={updateSelectedContact}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
