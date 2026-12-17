"use client";

import { CandidateSortHeaders } from "./candidate-sort-headers";
import { CandidatePagination, type CandidatePaginationProps } from "./candidate-pagination";
import { PartSelection } from "@/components/events/event-parts-fields";
import type { EventPart } from "@/lib/invitations/event-parts";
import { useMemo, useRef, useState } from "react";
import {
  addApprovedProposalsAction,
  bulkAddInvitationsAction,
  bulkCreateProposalsAction,
} from "../../actions";
import { ActionMessage, inputClass, SubmitButton, useArchiveAction } from "../../../archive-ui";

export type CandidateContact = {
  id: number;
  name: string;
  detail: string;
  email: string | null;
  country: string | null;
  status: "active" | "standby";
  priority: "standard" | "important" | "critical";
  groups: string[];
  references: string[];
  missingFields: string[];
  proposalSummary: string | null;
};

type AuthorizerOption = {
  email: string | null;
  subject: string;
  body: string;
  id: string;
  name: string;
};

function SelectedContactInputs({ selectedIds }: { selectedIds: number[] }) {
  return selectedIds.map((contactId) => (
    <input key={contactId} type="hidden" name="contactIds" value={contactId} />
  ));
}

export function BuildSelection({
  parts,
  eventId,
  filteredIdsAction,
  candidates,
  authorizers,
  approvedProposalCount,
  exportQuery,
  pagination,
}: {
  parts: EventPart[];
  eventId: number;
  filteredIdsAction: () => Promise<number[]>;
  candidates: CandidateContact[];
  authorizers: AuthorizerOption[];
  approvedProposalCount: number;
  exportQuery: string;
  pagination: CandidatePaginationProps;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  function clearSubmittedContacts(formData: FormData) {
    const submitted = formData.getAll("contactIds").map(Number);
    setSelected((current) => {
      const next = new Set(current);
      for (const id of submitted) next.delete(id);
      return next;
    });
  }

  const [inviteState, inviteAction, invitePending] = useArchiveAction(async (previous, formData) => {
    const result = await bulkAddInvitationsAction(previous, formData);
    if (result.status === "success") clearSubmittedContacts(formData);
    return result;
  });
  const [proposalState, proposalAction, proposalPending] = useArchiveAction(async (previous, formData) => {
    dialog.current?.close();
    const result = await bulkCreateProposalsAction(previous, formData);
    if (result.status === "success") {
      clearSubmittedContacts(formData);
      setRecipients([]);
    }
    return result;
  });
  const [approvedState, approvedAction, approvedPending] = useArchiveAction(addApprovedProposalsAction);
  const selectedIds = useMemo(() => [...selected], [selected]);
  const allPageSelected =
    candidates.length > 0 && candidates.every((candidate) => selected.has(candidate.id));

  const [loadingAll, setLoadingAll] = useState(false);
  const [selectionError, setSelectionError] = useState("");

  async function selectFiltered() {
    setSelectionError("");
    setLoadingAll(true);
    try {
      const ids = candidates.length === pagination.total
        ? candidates.map(({ id }) => id)
        : await filteredIdsAction();
      const next = new Set(ids);
      if (next.size !== pagination.total || candidates.some(({ id }) => !next.has(id))) {
        setSelectionError("I risultati sono cambiati. Aggiorna la pagina e riprova.");
        return;
      }
      setSelected(next);
    } catch {
      setSelectionError("Impossibile selezionare tutti i risultati. Riprova.");
    } finally {
      setLoadingAll(false);
    }
  }

  function toggleContact(contactId: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(contactId)) next.delete(contactId);
      else next.add(contactId);
      return next;
    });
  }

  function togglePage() {
    setSelected((current) => {
      const next = new Set(current);
      for (const candidate of candidates) {
        if (allPageSelected) next.delete(candidate.id);
        else next.add(candidate.id);
      }
      return next;
    });
  }

  return (
    <fieldset disabled={loadingAll || proposalPending || invitePending || approvedPending} aria-busy={loadingAll || proposalPending || invitePending || approvedPending} className="min-w-0 space-y-5">
      <section className="rounded-2xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#1b3272]">Risultati filtrati</h2>
            <p aria-live="polite" className="mt-1 text-sm text-slate-600">
              {selectedIds.length} contatti selezionati in totale
            </p>
            {selectionError && <p role="alert" className="text-sm text-red-700">{selectionError}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={togglePage}
            className="rounded-xl border border-[#1b3272] px-3 py-2 text-sm font-semibold text-[#1b3272] hover:bg-[#1b3272]/10"
          >
            {allPageSelected ? "Deseleziona pagina" : "Seleziona tutta la pagina"}
          </button>
          <button
            type="button"
            disabled={!pagination.total || invitePending || proposalPending || approvedPending}
            onClick={selectFiltered}
            className="rounded-xl bg-[#1b3272] px-3 py-2 text-sm font-semibold text-white hover:bg-[#142653] disabled:opacity-50"
          >
            {loadingAll ? "Selezione in corso…" : `Seleziona tutti i filtrati (${pagination.total})`}
          </button>
          {selected.size > 0 && (
            <button type="button" className="text-sm font-semibold text-[#1b3272] underline"
              onClick={() => { setSelected(new Set()); setSelectionError(""); }}>
              Azzera selezione
            </button>
          )}
          {(["xlsx", "pdf"] as const).map((format) => (
            <a
              key={format}
              href={`/api/exports/events/${eventId}/candidates?${exportQuery}&format=${format}`}
              title={format === "xlsx" ? "esporta in excel" : "esporta in pdf"}
              aria-label={format === "xlsx" ? "esporta in excel" : "esporta in pdf"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b3272]"
            >
              <svg aria-hidden="true" viewBox="0 0 32 32" className="h-7 w-7" fill="none">
                <path d="M10 3h12l6 6v20H10z" fill={format === "xlsx" ? "#e7f3ec" : "#fff1f2"} stroke={format === "xlsx" ? "#217346" : "#c62828"} strokeWidth="1.5" />
                <path d="M22 3v7h6" stroke={format === "xlsx" ? "#217346" : "#c62828"} strokeWidth="1.5" />
                {format === "xlsx" ? <>
                  <path d="M16 14h9m-9 5h9m-9 5h9m-5-10v10" stroke="#217346" />
                  <rect x="2" y="10" width="16" height="16" rx="2" fill="#217346" />
                  <path d="m7 14 6 8m0-8-6 8" stroke="white" strokeWidth="2" />
                </> : <>
                  <rect x="1" y="14" width="28" height="12" rx="2" fill="#c62828" />
                  <text x="15" y="23" textAnchor="middle" fill="white" fontSize="9" fontWeight="bold">PDF</text>
                </>}
              </svg>
            </a>
          ))}
          </div>
        </div>

        <CandidatePagination {...pagination} position="top" />
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-3 py-3">Sel.</th>
                <CandidateSortHeaders />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {candidates.map((candidate) => (
                <tr key={candidate.id} className={selected.has(candidate.id) ? "bg-blue-50/60" : "bg-white"}>
                  <td className="px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(candidate.id)}
                      onChange={() => toggleContact(candidate.id)}
                      aria-label={`Seleziona ${candidate.name}`}
                      className="h-4 w-4 accent-[#1b3272]"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-semibold text-[#1b3272]">{candidate.name}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {[candidate.detail, candidate.email].filter(Boolean).join(" · ") || "Nessun dettaglio"}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {candidate.status === "active" ? "Attivo" : "Non attivo"} · {candidate.priority}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-700">{candidate.country || "—"}</td>
                  <td className="px-3 py-3 text-slate-700">{candidate.groups.join(", ") || "—"}</td>
                  <td className="px-3 py-3 text-slate-700">{candidate.references.join(", ") || "—"}</td>
                  <td className="px-3 py-3 text-slate-700">
                    {candidate.missingFields.length > 0
                      ? `Mancano: ${candidate.missingFields.join(", ")}`
                      : "Completi"}
                  </td>
                  <td className="px-3 py-3 text-slate-700">{candidate.proposalSummary || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {candidates.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Nessun candidato corrisponde ai filtri.</p>
        ) : null}
        <CandidatePagination {...pagination} position="bottom" />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <form action={inviteAction} className="space-y-3 rounded-2xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <input type="hidden" name="eventId" value={eventId} />
          <PartSelection parts={parts} />
          <SelectedContactInputs selectedIds={selectedIds} />
          <h2 className="text-lg font-semibold text-[#1b3272]">Inviti diretti</h2>
          <p className="text-sm text-slate-600">
            Inserisce subito i contatti nella lista effettiva dell&apos;evento.
          </p>
          <SubmitButton pending={invitePending}>Aggiungi {selectedIds.length} invitati</SubmitButton>
          <ActionMessage state={inviteState} />
        </form>

        <form action={proposalAction} onSubmit={(event) => {
          if (!dialog.current?.open) event.preventDefault();
        }} className="space-y-3 rounded-2xl border border-[#d9e1f2] bg-white p-4 shadow-sm">
          <input type="hidden" name="eventId" value={eventId} />

          <SelectedContactInputs selectedIds={selectedIds} />
          <h2 className="text-lg font-semibold text-[#1b3272]">Proposte agli autorizzatori</h2>
          <p className="text-sm text-slate-600">
            Se assegni un nominativo a più autorizzatori, vale la prima decisione salvata per questo evento.
            Il nominativo scompare dalle altre liste di valutazione. Prima dell’invio puoi modificare l’email per ciascun autorizzatore. Solo chi riceve nuove proposte sarà avvisato.
          </p>
          <fieldset className="text-sm font-medium text-slate-700">
            <legend>Autorizzatori</legend>
            <div className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-300 bg-white p-2">
              {authorizers.map((authorizer) => (
                <label
                  key={authorizer.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 font-normal hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    name="authorizerIds"
                    value={authorizer.id}
                    checked={recipients.includes(authorizer.id)}
                    disabled={!authorizer.email}
                    onChange={(e) => setRecipients(e.target.checked
                      ? [...recipients, authorizer.id]
                      : recipients.filter(id => id !== authorizer.id))}
                    className="h-4 w-4 accent-[#1b3272]"
                  />
                  <span>{authorizer.name}{!authorizer.email && " (email mancante)"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {authorizers.length === 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Nessun autorizzatore attivo. Assegna il ruolo da Utenti e ruoli.
            </p>
          ) : null}
          <label className="text-sm font-medium text-slate-700">
            Nota per gli autorizzatori
            <textarea name="managerNote" rows={2} className={inputClass} />
          </label>
          {authorizers.length > 0 ? (
            <div>
              <button type="button" disabled={!selectedIds.length || !recipients.length}
                className="rounded-xl bg-[#1b3272] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => dialog.current?.showModal()}>
                Invia per approvazione ({selectedIds.length})
              </button>
              <dialog ref={dialog} aria-labelledby="notice-title"
                className="m-auto max-h-[90dvh] w-[min(42rem,94vw)] rounded-2xl p-5 text-slate-800 shadow-xl backdrop:bg-black/40">
                <h2 id="notice-title" className="text-xl font-semibold text-[#1b3272]">Invia proposta di invito</h2>
                <p className="mt-1 text-sm">Nominativi selezionati: {selectedIds.length}. Ogni destinatario riceverà un’email separata.</p>
                {authorizers.filter(a => recipients.includes(a.id)).map(a => (
                  <fieldset key={a.id} className="mt-5 space-y-3 text-sm">
                    <legend className="font-semibold break-all">{a.name} · {a.email}</legend>
                    <label className="block">Oggetto
                      <input name={`subject-${a.id}`} defaultValue={a.subject} required maxLength={500} className={inputClass} />
                    </label>
                    <label className="block">Messaggio
                      <textarea name={`body-${a.id}`} defaultValue={a.body} required maxLength={10000} rows={13} className={inputClass} />
                    </label>
                  </fieldset>
                ))}
                <div className="sticky bottom-0 flex justify-end gap-4 bg-white py-3">
                  <button type="button" onClick={() => dialog.current?.close()}>Annulla</button>
                  <SubmitButton pending={proposalPending}>Invia</SubmitButton>
                </div>
              </dialog>
            </div>
          ) : null}
          <ActionMessage state={proposalState} />
        </form>
      </div>

      <form id="approvate" action={approvedAction} className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <input type="hidden" name="eventId" value={eventId} />
        <input type="hidden" name="allApproved" value="true" />
        <PartSelection parts={parts} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-emerald-900">Proposte approvate</h2>
            <p className="mt-1 text-sm text-emerald-800">
              {approvedProposalCount} approvazioni registrate. {parts.length ? "Per ogni contatto saranno incluse solo le parti selezionate e approvate. Le approvazioni generali valgono per tutte le parti selezionate." : "Vale la prima decisione salvata."} Ogni contatto viene aggiunto una sola volta, senza inviare email.
            </p>
          </div>
          <SubmitButton pending={approvedPending}>Trasforma in inviti</SubmitButton>
        </div>
        <div className="mt-3"><ActionMessage state={approvedState} /></div>
      </form>
    </fieldset>
  );
}
