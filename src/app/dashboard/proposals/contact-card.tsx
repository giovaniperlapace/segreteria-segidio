"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { BasicContactFields } from "../contacts/contact-management";
import { ActionMessage, INITIAL_ARCHIVE_STATE, SubmitButton } from "../archive-ui";
import { editProposalContactAction, proposalContactAction, type ProposalContact, type EditableContact } from "./actions";
import type { ProposalRecord } from "./proposal-review";

function CardFields({ contact }: { contact: ProposalContact }) {
  const fields = [
    ["Nome", [contact.honorific_title, contact.first_name, contact.last_name].filter(Boolean).join(" ")],
    ["Carica", contact.institutional_role],
    ["Istituzione", contact.institution],
    ["Sede", [contact.city, contact.country].filter(Boolean).join(", ")],
    ["Email 1", contact.email],
    ["Email 2", contact.email_2],
    ["Telefono", contact.phone],
    ["Sito web", contact.website],
  ];
  return (
    <dl className="divide-y divide-slate-100">
      {fields.map(([label, value]) => value?.trim() && (
        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[7rem_1fr]">
          <dt className="text-sm text-slate-500">{label}</dt>
          <dd className="wrap-anywhere text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ContactCard({ row, edit, onClose }: { edit: boolean; row: ProposalRecord; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState(INITIAL_ARCHIVE_STATE);
  const dialog = useRef<HTMLDialogElement>(null);
  const [contact, setContact] = useState<ProposalContact | EditableContact | null>();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let active = true;
    proposalContactAction(row.event_id, row.id, edit).then(
      result => { if (active) setContact(result); },
      () => { if (active) setContact(null); },
    );
    return () => { active = false; };
  }, [row.event_id, row.id, edit]);

  return (
    <dialog ref={dialog} onClose={onClose} onCancel={event => { if (pending) event.preventDefault(); }} aria-labelledby="card-title"
      className={`m-auto max-h-[85dvh] ${edit ? "w-[min(60rem,94vw)]" : "w-[min(32rem,92vw)]"} rounded-2xl bg-white p-5 text-[#1b3272] shadow-xl backdrop:bg-slate-900/40`}>
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 id="card-title" className="text-xl font-semibold">{edit ? "Modifica contatto" : "Scheda della persona"}</h2>
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
          disabled={pending} onClick={() => dialog.current?.close()}>Chiudi</button>
      </header>
      {contact === undefined ? <p role="status">Caricamento…</p> : !contact
        ? <p role="alert">Scheda non disponibile. Riprova più tardi.</p>
        : "website" in contact ? <CardFields contact={contact} /> : (
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            startTransition(async () => {
              try {
                const result = await editProposalContactAction(row.event_id, row.id, contact, data);
                setState(result);
                if (result.status === "success") dialog.current?.close();
              } catch {
                setState({ status: "error", message: "Salvataggio non confermato. Riapri la scheda per verificare." });
              }
            });
          }}>
            <p className="text-sm text-slate-600">Le modifiche aggiornano il contatto in rubrica per tutti gli eventi.</p>
            <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <BasicContactFields contact={contact} />
            </fieldset>
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton pending={pending}>Salva modifiche</SubmitButton>
              <ActionMessage state={state} />
            </div>
          </form>
        )}
    </dialog>
  );
}
