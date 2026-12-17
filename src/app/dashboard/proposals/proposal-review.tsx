"use client";

import { useState } from "react";
import { decideInvitationProposalAction } from "./actions";
import { ActionMessage, inputClass, useArchiveAction } from "../archive-ui";

export type ProposalRecord = {
  id: number;
  event_id: number;
  event_title: string;
  event_starts_at: string;
  contact_name: string;
  contact_detail: string;
  manager_note: string | null;
  status: "pending" | "approved" | "excluded";
  decision_note: string | null;
};

function EventReview({ proposals }: { proposals: ProposalRecord[] }) {
  const event = proposals[0];
  const waiting = proposals.filter((row) => row.status === "pending");
  const decided = proposals.filter((row) => row.status !== "pending");
  const [selected, setSelected] = useState(new Set<number>());
  const [note, setNote] = useState("");
  const [state, action, pending] = useArchiveAction(async (previous, formData) => {
    const result = await decideInvitationProposalAction(previous, formData);
    if (result.status === "success") {
      setSelected(new Set());
      setNote("");
    }
    return result;
  });
  const selectedCount = waiting.filter(({ id }) => selected.has(id)).length;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#d9e1f2] bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#fbfcff] px-5 py-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1b3272]">{event.event_title}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {new Date(event.event_starts_at).toLocaleString("it-IT", {
              dateStyle: "long", timeStyle: "short", timeZone: "Europe/Rome",
            })}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
          {waiting.length ? `${waiting.length} da valutare` : "Valutazione completata"}
        </span>
      </header>
      {waiting.length > 0 && (
        <form action={action}>
          <input type="hidden" name="eventId" value={event.event_id} />
          <fieldset disabled={pending} className="min-w-0">
            <label className="flex cursor-pointer items-center gap-3 border-y border-slate-200 px-5 py-3 text-sm font-semibold text-[#1b3272]">
              <input type="checkbox" className="h-4 w-4 accent-[#1b3272]"
                checked={selectedCount === waiting.length}
                onChange={(e) => setSelected(new Set(e.target.checked ? waiting.map((row) => row.id) : []))} />
              Seleziona tutti per questo evento ({waiting.length})
            </label>
            <div className="max-h-[50vh] divide-y divide-slate-100 overflow-y-auto">
              {waiting.map((row) => (
                <label key={row.id} className="flex cursor-pointer items-start gap-3 px-5 py-3 hover:bg-slate-50 has-checked:bg-blue-50">
                  <input type="checkbox" name="proposalId" value={row.id}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#1b3272]"
                    checked={selected.has(row.id)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(row.id);
                      else next.delete(row.id);
                      setSelected(next);
                    }} />
                  <span className="min-w-0 break-words text-sm text-slate-600">
                    <strong className="block text-base font-semibold text-[#1b3272]">{row.contact_name}</strong>
                    {row.contact_detail}
                    {row.manager_note && <span className="mt-1 block text-slate-800">Nota del manager: {row.manager_note}</span>}
                  </span>
                </label>
              ))}
            </div>
            <div className="space-y-3 border-t border-slate-200 p-5">
              <label className="block text-sm font-medium text-slate-700">
                Nota facoltativa per i nominativi selezionati
                <textarea name="decisionNote" rows={2} className={inputClass} value={note}
                  onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" name="decision" value="approved" disabled={!selectedCount || pending}
                  className="rounded-xl bg-[#1b3272] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  Approva ({selectedCount})
                </button>
                <button type="submit" name="decision" value="excluded" disabled={!selectedCount || pending}
                  className="rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800 disabled:opacity-50">
                  Escludi ({selectedCount})
                </button>
                {pending && <span role="status">Salvataggio…</span>}
              </div>
            </div>
          </fieldset>
        </form>
      )}
      <ActionMessage state={state} />
      {decided.length > 0 && (
        <details className="border-t border-slate-200 px-5 py-4 text-sm">
          <summary className="cursor-pointer font-semibold text-[#1b3272]">Decisioni registrate ({decided.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100">
            {decided.map((row) => (
              <li key={row.id} className="break-words py-3 text-slate-600">
                <strong className={row.status === "approved" ? "text-emerald-800" : "text-red-800"}>
                  {row.status === "approved" ? "Approvata" : "Esclusa"}
                </strong> · {row.contact_name} {row.contact_detail}
                {row.manager_note && <p>Nota del manager: {row.manager_note}</p>}
                {row.decision_note && <p>Nota decisione: {row.decision_note}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function ProposalReview({ proposals }: { proposals: ProposalRecord[] }) {
  const events = new Map<number, ProposalRecord[]>();
  for (const row of proposals) {
    if (!events.has(row.event_id)) events.set(row.event_id, []);
    events.get(row.event_id)!.push(row);
  }
  return (
    <div className="space-y-5">
      {[...events].map(([id, rows]) => <EventReview key={id} proposals={rows} />)}
      {!proposals.length && <p className="rounded-2xl bg-white p-6 text-slate-600">Nessuna proposta assegnata.</p>}
    </div>
  );
}
