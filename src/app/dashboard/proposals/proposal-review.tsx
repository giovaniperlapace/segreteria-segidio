"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { decideInvitationProposalAction } from "./actions";
import { ContactCard } from "./contact-card";
import { ActionMessage, inputClass, SubmitButton, useArchiveAction } from "../archive-ui";

type Decision = "approved" | "excluded";
export type ProposalRecord = {
  id: number;
  event_id: number;
  event_title: string;
  event_starts_at: string;
  contact_name: string;
  contact_detail: string;
  manager_note: string | null;
  status: "pending" | Decision;
  decision_note: string | null;
};

const labels = { approved: "Da invitare", excluded: "Da escludere" };
const decisions = ["approved", "excluded"] as const;

function Choice({ value, onChange }: { value?: Decision; onChange: (choice: Decision) => void }) {
  return (
    <div className="flex shrink-0 gap-2">
      {decisions.map(decision => (
        <button key={decision} type="button" aria-pressed={value === decision} data-pending-feedback="off"
          className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm sm:px-3 font-semibold whitespace-nowrap transition sm:min-w-32 ${
            decision === "approved"
              ? "border-emerald-200 text-emerald-800 hover:bg-emerald-50 aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white"
              : "border-rose-200 text-rose-800 hover:bg-rose-50 aria-pressed:border-rose-800 aria-pressed:bg-rose-800 aria-pressed:text-white"
          }`} onClick={() => onChange(decision)}>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
            <path d={decision === "approved" ? "m3 10 5 5 9-10" : "m4 4 12 12M4 16 16 4"} />
          </svg>
          {labels[decision]}
        </button>
      ))}
    </div>
  );
}

export function ProposalReview({ proposals, date }: { proposals: ProposalRecord[]; date: string }) {
  const [choices, setChoices] = useState(new Map<number, Decision>());
  const [search, setSearch] = useState("");
  const [card, setCard] = useState<ProposalRecord | null>(null);
  const review = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState("");
  const [state, action, pending] = useArchiveAction(async (previous, formData) => {
    const result = await decideInvitationProposalAction(previous, formData);
    if (result.status === "success") {
      review.current?.close();
      setChoices(new Map());
      setNote("");
      setSearch("");
      window.scrollTo(0, 0);
    }
    return result;
  });

  const waiting = proposals.filter(row => row.status === "pending");
  const decided = proposals.filter(row => row.status !== "pending");
  const query = search.trim().toLocaleLowerCase("it");
  const visible = waiting.filter(row =>
    `${row.contact_name} ${row.contact_detail}`.toLocaleLowerCase("it").includes(query));
  const remaining = visible.filter(row => !choices.has(row.id));
  const selected = waiting.filter(row => choices.has(row.id));
  const yes = selected.filter(row => choices.get(row.id) === "approved").length;

  const unsaved = selected.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function choose(id: number, decision: Decision) {
    const next = new Map(choices);
    if (next.get(id) === decision) next.delete(id);
    else next.set(id, decision);
    if (!next.size) setNote("");
    setChoices(next);
  }

  function person(row: ProposalRecord) {
    return (
      <div className="min-w-0 wrap-anywhere">
        <button type="button" data-pending-feedback="off" className="text-left font-semibold underline decoration-[#bac8e3] underline-offset-4 hover:decoration-current"
          onClick={() => setCard(row)} aria-haspopup="dialog">
          {row.contact_name}<span className="sr-only">, apri scheda</span>
        </button>
        {row.contact_detail && row.contact_detail !== row.contact_name && (
          <p className="mt-1 text-sm text-slate-600">{row.contact_detail}</p>
        )}
        {row.manager_note && <p className="mt-2 border-l-2 border-amber-400 pl-2 text-sm text-slate-700">
          <strong>Nota del manager</strong> · {row.manager_note}
        </p>}
        {row.decision_note && <p className="mt-1 text-sm text-slate-600">Nota sulla decisione · {row.decision_note}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Link href="/dashboard/proposals" data-pending-feedback={unsaved ? "off" : undefined} className="text-sm font-semibold hover:underline"
        onNavigate={event => {
          if (unsaved && !window.confirm("Le scelte non salvate andranno perse. Tornare agli eventi?")) {
            event.preventDefault();
          }
        }}>← Tutti gli eventi</Link>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{proposals[0].event_title}</h1>
        <p className="mt-1 text-slate-600">{date}</p>
      </header>
      {state.status === "success" && <div role="status"><ActionMessage state={state} /></div>}
      {waiting.length ? (
        <section>
          <h2 className="text-xl font-semibold">Da valutare ({waiting.length})</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Apri la scheda dal nome. Puoi cambiare scelta prima di salvare o toccarla di nuovo per annullarla.
          </p>
          <div className="mt-4 rounded-2xl border border-[#d9e1f2] bg-white shadow-sm">
            {waiting.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
                <input type="search" aria-label="Cerca tra le proposte da valutare" placeholder="Cerca nome, carica o istituzione"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 text-sm sm:w-72"
                  value={search} onChange={event => setSearch(event.target.value)} />
                {remaining.length > 1 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer py-2 font-semibold">
                      {query ? "Scegli per i risultati ancora da valutare" : "Scegli per tutti i nomi ancora da valutare"} ({remaining.length})
                    </summary>
                    <Choice onChange={decision => {
                      const next = new Map(choices);
                      for (const row of remaining) next.set(row.id, decision);
                      setChoices(next);
                    }} />
                  </details>
                )}
              </div>
            )}
            {!visible.length && <p className="p-5 text-slate-600">Nessun nome corrisponde alla ricerca.</p>}
            <ul className="divide-y divide-slate-200">
              {visible.map(row => (
                <li key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5">
                  {person(row)}
                  <div role="group" aria-label={`Scelta per ${row.contact_name}`}>
                    <Choice value={choices.get(row.id)} onChange={decision => choose(row.id, decision)} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : <p className="font-semibold text-emerald-800">Hai valutato tutte le proposte per questo evento.</p>}
      {decided.length > 0 && (
        <details open={!waiting.length} className="rounded-2xl border border-slate-200 bg-white px-4">
          <summary className="cursor-pointer py-4 font-semibold">Decisioni registrate ({decided.length})</summary>
          <ul className="divide-y divide-slate-200">
            {decided.map(row => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4">
                {person(row)}
                <span className={`text-sm font-semibold ${row.status === "approved" ? "text-emerald-800" : "text-rose-800"}`}>
                  {row.status === "approved" ? labels.approved : labels.excluded}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {selected.length > 0 && (
        <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9e1f2] bg-white p-3 shadow-lg sm:px-5">
          <p aria-live="polite" className="text-sm font-semibold">
            {yes} da invitare · {selected.length - yes} da escludere
          </p>
          <div className="flex w-full items-center justify-between gap-4 sm:w-auto">
            <button type="button" data-pending-feedback="off" className="text-sm text-slate-600 underline"
              onClick={() => {
                if (selected.length > 1 && !window.confirm("Annullare tutte le scelte non salvate?")) return;
                setChoices(new Map());
                setNote("");
              }}>Azzera</button>
            <button type="button" data-pending-feedback="off" aria-haspopup="dialog"
              className="rounded-xl bg-[#1b3272] px-4 py-3 text-sm font-semibold text-white hover:bg-[#263f86]"
              onClick={() => review.current?.showModal()}>Rivedi e salva ({selected.length})</button>
          </div>
        </div>
      )}
      <dialog ref={review} aria-labelledby="review-title" onCancel={event => { if (pending) event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] rounded-2xl bg-white p-5 text-[#1b3272] shadow-xl backdrop:bg-slate-900/40">
        <form action={action} className="space-y-4">
          <input type="hidden" name="eventId" value={proposals[0].event_id} />
          <h2 id="review-title" className="text-xl font-semibold">Conferma le scelte</h2>
          <p className="text-sm text-slate-600">Dopo il salvataggio le scelte sono definitive. La segreteria si occuperà degli inviti.</p>
          <ul className="max-h-[32dvh] divide-y divide-slate-200 overflow-auto border-y border-slate-200">
            {selected.map(row => {
              const choice = choices.get(row.id)!;
              return (
                <li key={row.id} className="flex justify-between gap-3 py-2 text-sm">
                  <input type="hidden" name={choice} value={row.id} />
                  <span className="wrap-anywhere">{row.contact_name}</span>
                  <strong className={`shrink-0 ${choice === "approved" ? "text-emerald-800" : "text-rose-800"}`}>{labels[choice]}</strong>
                </li>
              );
            })}
          </ul>
          {waiting.length > selected.length && <p className="text-sm">Ancora da valutare dopo il salvataggio · {waiting.length - selected.length}</p>}
          <label className="block text-sm font-medium">Nota facoltativa per tutte le scelte
            <textarea name="decisionNote" rows={2} className={inputClass} value={note}
              disabled={pending} onChange={event => setNote(event.target.value)} />
          </label>
          {state.status === "error" && <div role="alert"><ActionMessage state={state} /></div>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" data-pending-feedback="off" disabled={pending} className="text-sm font-semibold underline"
              onClick={() => review.current?.close()}>Torna alla lista</button>
            <SubmitButton pending={pending}>Salva scelte</SubmitButton>
          </div>
        </form>
      </dialog>
      {card && <ContactCard row={card} onClose={() => setCard(null)} />}
    </div>
  );
}
