"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { decideInvitationProposalAction } from "./actions";
import { ProposalSync } from "./proposal-sync";
import { ContactCard } from "./contact-card";
import { ActionMessage, inputClass, SubmitButton, useArchiveAction } from "../archive-ui";

import type { EventPart } from "@/lib/invitations/event-parts";

type Decision = "approved" | "excluded";
export type ProposalRecord = {
  id: number;
  event_id: number;
  parts: EventPart[];
  part_decisions: Record<string, boolean> | null;
  event_title: string;
  event_starts_at: string;
  contact_name: string;
  contact_detail: string;
  group_names: string[];
  manager_note: string | null;
  status: "pending" | Decision;
  decision_note: string | null;
};

const labels = { approved: "Da invitare", excluded: "Da escludere" };
const decisions = ["approved", "excluded"] as const;

function Choice({ value, onChange, part }: { part?: string; value?: Decision; onChange: (choice: Decision) => void }) {
  return (
    <div className="flex shrink-0 gap-2">
      {decisions.map(decision => (
        <button key={decision} type="button" aria-pressed={value === decision} data-pending-feedback="off"
          aria-label={part ? `${decision === "approved" ? "Sì" : "No"} · ${part}` : undefined}
          title={part ? decision === "approved" ? "Sì" : "No" : undefined}
          className={`${part ? "size-11" : "flex-1 px-2 sm:px-3 sm:min-w-32"} inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold whitespace-nowrap transition ${
            decision === "approved"
              ? "border-emerald-200 text-emerald-800 hover:bg-emerald-50 aria-pressed:border-emerald-700 aria-pressed:bg-emerald-700 aria-pressed:text-white"
              : "border-rose-200 text-rose-800 hover:bg-rose-50 aria-pressed:border-rose-800 aria-pressed:bg-rose-800 aria-pressed:text-white"
          }`} onClick={() => onChange(decision)}>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
            <path d={decision === "approved" ? "m3 10 5 5 9-10" : "m4 4 12 12M4 16 16 4"} />
          </svg>
          {!part && labels[decision]}
        </button>
      ))}
    </div>
  );
}

export function ProposalReview({ proposals, date }: { proposals: ProposalRecord[]; date: string }) {
  const [choices, setChoices] = useState(new Map<string, Decision>());
  const [search, setSearch] = useState("");
  const [card, setCard] = useState<{ row: ProposalRecord; edit: boolean } | null>(null);
  const review = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState("");
  const [state, action, pending] = useArchiveAction(async (previous, formData) => {
    const result = await decideInvitationProposalAction(previous, formData);
    if (result.stale) {
      review.current?.close();
      window.scrollTo(0, 0);
    }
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
  const parts = proposals[0].parts;
  const composite = parts.length > 0;
  const columns = composite ? parts : [{ id: "", title: "" }];
  const key = (row: ProposalRecord, part: EventPart) => `${row.id}:${part.id}`;
  const complete = (row: ProposalRecord) => columns.every(part => choices.has(key(row, part)));
  const remaining = visible.filter(row => !complete(row));
  const selected = waiting.filter(row => columns.some(part => choices.has(key(row, part))));
  const incomplete = selected.filter(row => !complete(row)).length;
  function decisionFor(row: ProposalRecord): Decision {
    return columns.some(part => choices.get(key(row, part)) === "approved") ? "approved" : "excluded";
  }
  const yes = selected.filter(row => decisionFor(row) === "approved").length;
  const unsaved = selected.length > 0;

  function controls(row?: ProposalRecord) {
    return (
      <div className={composite ? "flex flex-wrap gap-x-4 gap-y-2 sm:justify-end" : ""}>
        {columns.map(part => {
          const targets = row ? [row] : remaining.filter(item => !choices.has(key(item, part)));
          if (!targets.length) return null;
          return (
            <div key={part.id} className={composite ? "grid max-w-36 justify-items-center gap-1" : ""}>
              {composite && <span className="self-end text-center text-sm font-semibold wrap-anywhere">
                {part.title}{!row && ` (${targets.length})`}
              </span>}
              <Choice part={part.title} value={row ? choices.get(key(row, part)) : undefined}
                onChange={decision => {
                  const next = new Map(choices);
                  for (const target of targets) {
                    const id = key(target, part);
                    if (next.get(id) === decision) next.delete(id);
                    else next.set(id, decision);
                  }
                  if (!next.size) setNote("");
                  setChoices(next);
                }} />
            </div>
          );
        })}
      </div>
    );
  }

  function summary(row: ProposalRecord, saved = false) {
    const values = saved ? row.part_decisions : Object.fromEntries(parts.map(part =>
      [part.id, choices.get(key(row, part)) === "approved"]));
    if (!composite || !values) {
      const approved = (saved ? row.status : decisionFor(row)) === "approved";
      return <strong className={approved ? "text-emerald-800" : "text-rose-800"}>{approved ? labels.approved : labels.excluded}</strong>;
    }
    return <div className="flex flex-wrap gap-x-3 text-sm font-semibold wrap-anywhere">
      {parts.filter(part => Object.hasOwn(values, part.id)).map(part =>
        <span key={part.id} className={values[part.id] ? "text-emerald-800" : "text-rose-800"}>
          {part.title} <span aria-hidden="true">{values[part.id] ? "✓" : "✕"}</span>
          <span className="sr-only">{values[part.id] ? "Sì" : "No"}</span>
        </span>)}
    </div>;
  }

  useEffect(() => {
    if (!unsaved) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  function person(row: ProposalRecord) {
    return (
      <div className="min-w-0 wrap-anywhere">
        <button type="button" data-pending-feedback="off" className="text-left font-semibold underline decoration-[#bac8e3] underline-offset-4 hover:decoration-current"
          onClick={() => setCard({ row, edit: false })} aria-haspopup="dialog">
          {row.contact_name}<span className="sr-only">, apri scheda</span>
        </button>
        {row.contact_detail && row.contact_detail !== row.contact_name && (
          <p className="mt-1 text-sm text-slate-600">{row.contact_detail}</p>
        )}
        {!!row.group_names?.length && (
          <ul aria-label="Gruppi di appartenenza" className="mt-1.5 flex flex-wrap gap-1">
            {row.group_names.map(name => (
              <li key={name} className="max-w-full rounded-md bg-[#eef3fd] px-2 py-1 text-xs font-medium text-[#25437c]">
                {name}
              </li>
            ))}
          </ul>
        )}
        <button type="button" data-pending-feedback="off" aria-haspopup="dialog"
          aria-label={`Modifica ${row.contact_name}`}
          className="mt-2 block rounded-lg border border-[#bac8e3] px-3 py-1.5 text-xs font-semibold tracking-wide text-[#1b3272] hover:bg-[#eef3fd]"
          onClick={() => setCard({ row, edit: true })}>MODIFICA</button>
        {row.manager_note && <p className="mt-2 border-l-2 border-amber-400 pl-2 text-sm text-slate-700">
          <strong>Nota del manager</strong> · {row.manager_note}
        </p>}
        {row.decision_note && <p className="mt-1 text-sm text-slate-600">Nota sulla decisione · {row.decision_note}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ProposalSync eventId={proposals[0].event_id} counts={[{
        event_id: proposals[0].event_id,
        pending_count: waiting.length,
        approved_count: decided.filter(row => row.status === "approved").length,
        excluded_count: decided.filter(row => row.status === "excluded").length,
      }]} />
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
      {state.status !== "idle" && <div role="status"><ActionMessage state={state} /></div>}
      {waiting.length ? (
        <section>
          <h2 className="text-xl font-semibold">Da valutare ({waiting.length})</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">
            Se il nome è assegnato a più autorizzatori, vale la prima decisione salvata.{" "}
            {composite ? "Scegli per ogni parte dell’evento." : "Apri la scheda dal nome."} Puoi cambiare scelta prima di salvare o toccarla di nuovo per annullarla.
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
                    {controls()}
                  </details>
                )}
              </div>
            )}
            {!visible.length && <p className="p-5 text-slate-600">Nessun nome corrisponde alla ricerca.</p>}
            <ul className="divide-y divide-slate-200">
              {visible.map(row => (
                <li key={row.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5">
                  {person(row)}
                  <div className="sm:w-fit sm:max-w-[60%] sm:shrink-0" role="group" aria-label={`Scelta per ${row.contact_name}`}>
                    {controls(row)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : <p className="font-semibold text-emerald-800">Non ci sono altre proposte da valutare per questo evento.</p>}
      {decided.length > 0 && (
        <details open={!waiting.length} className="rounded-2xl border border-slate-200 bg-white px-4">
          <summary className="cursor-pointer py-4 font-semibold">Decisioni registrate ({decided.length})</summary>
          <ul className="divide-y divide-slate-200">
            {decided.map(row => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-4">
                {person(row)}
                {summary(row, true)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {selected.length > 0 && (
        <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9e1f2] bg-white p-3 shadow-lg sm:px-5">
          <p aria-live="polite" className="text-sm font-semibold">
            {incomplete ? `Completa le scelte per ${incomplete} ${incomplete === 1 ? "nome" : "nomi"}` : `${yes} da invitare · ${selected.length - yes} da escludere`}
          </p>
          <div className="flex w-full items-center justify-between gap-4 sm:w-auto">
            <button type="button" data-pending-feedback="off" className="text-sm text-slate-600 underline"
              onClick={() => {
                if (selected.length > 1 && !window.confirm("Annullare tutte le scelte non salvate?")) return;
                setChoices(new Map());
                setNote("");
              }}>Azzera</button>
            <button type="button" data-pending-feedback="off" aria-haspopup="dialog"
              disabled={!!incomplete} className="disabled:opacity-50 rounded-xl bg-[#1b3272] px-4 py-3 text-sm font-semibold text-white hover:bg-[#263f86]"
              onClick={() => review.current?.showModal()}>Rivedi e salva ({selected.length})</button>
          </div>
        </div>
      )}
      {selected.length > 0 && <dialog ref={review} aria-labelledby="review-title" onCancel={event => { if (pending) event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] rounded-2xl bg-white p-5 text-[#1b3272] shadow-xl backdrop:bg-slate-900/40">
        <form action={action} className="space-y-4">
          <input type="hidden" name="eventId" value={proposals[0].event_id} />
          <h2 id="review-title" className="text-xl font-semibold">Conferma le scelte</h2>
          <p className="text-sm text-slate-600">Dopo il salvataggio le scelte sono definitive. La segreteria si occuperà degli inviti.</p>
          <ul className="max-h-[32dvh] divide-y divide-slate-200 overflow-auto border-y border-slate-200">
            {selected.map(row => {
              const choice = decisionFor(row);
              return (
                <li key={row.id} className="flex justify-between gap-3 py-2 text-sm">
                  <input type="hidden" name={choice} value={row.id} />
                  {composite && <input type="hidden" name={`parts-${row.id}`} value={JSON.stringify(
                    Object.fromEntries(parts.map(part => [part.id, choices.get(key(row, part)) === "approved"]))
                  )} />}
                  <span className="wrap-anywhere">{row.contact_name}</span>
                  {summary(row)}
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
      </dialog>}
      {card && proposals.some(row => row.id === card.row.id) && <ContactCard row={card.row} edit={card.edit} onClose={() => setCard(null)} />}
    </div>
  );
}
