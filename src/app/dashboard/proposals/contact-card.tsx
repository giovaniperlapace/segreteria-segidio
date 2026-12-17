"use client";

import { useEffect, useRef, useState } from "react";
import { proposalContactAction, type ProposalContact } from "./actions";
import type { ProposalRecord } from "./proposal-review";

function CardFields({ contact }: { contact: ProposalContact }) {
  const fields = [
    ["Nome", [contact.honorific_title, contact.first_name, contact.last_name].filter(Boolean).join(" ")],
    ["Carica", contact.institutional_role],
    ["Istituzione", contact.institution],
    ["Ufficio", contact.office_name],
    ["Sede", [contact.city, contact.country].filter(Boolean).join(", ")],
    ["Email", contact.email],
    ["Telefono", contact.phone],
    ["Sito web", contact.website],
  ];
  return (
    <dl className="divide-y divide-slate-100">
      {fields.map(([label, value]) => value && (
        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[7rem_1fr]">
          <dt className="text-sm text-slate-500">{label}</dt>
          <dd className="wrap-anywhere text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ContactCard({ row, onClose }: { row: ProposalRecord; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [contact, setContact] = useState<ProposalContact | null>();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let active = true;
    proposalContactAction(row.event_id, row.id).then(
      result => { if (active) setContact(result); },
      () => { if (active) setContact(null); },
    );
    return () => { active = false; };
  }, [row.event_id, row.id]);

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="card-title"
      className="m-auto max-h-[85dvh] w-[min(32rem,92vw)] rounded-2xl bg-white p-5 text-[#1b3272] shadow-xl backdrop:bg-slate-900/40">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h2 id="card-title" className="text-xl font-semibold">Scheda della persona</h2>
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
          onClick={() => dialog.current?.close()}>Chiudi</button>
      </header>
      {contact === undefined ? <p role="status">Caricamento…</p> : contact
        ? <CardFields contact={contact} /> : <p role="alert">Scheda non disponibile. Riprova più tardi.</p>}
    </dialog>
  );
}
