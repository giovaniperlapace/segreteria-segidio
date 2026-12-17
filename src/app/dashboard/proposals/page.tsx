import { ProposalSync } from "./proposal-sync";
import Link from "next/link";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { eventDate, ProposalPage, requireAuthorizer } from "./proposal-page";

export const dynamic = "force-dynamic";

type ProposalEvent = {
  event_id: number;
  event_title: string;
  event_starts_at: string;
  pending_count: number;
  approved_count: number;
  excluded_count: number;
};

function EventList({ events }: { events: ProposalEvent[] }) {
  return (
    <ul className="space-y-3">
      {events.map(event => {
        const { pending_count: pending, approved_count: yes, excluded_count: no } = event;
        const total = pending + yes + no;
        const date = new Date(event.event_starts_at);
        return (
          <li key={event.event_id}>
            <Link href={`/dashboard/proposals/${event.event_id}`} prefetch={false}
              className="group flex items-center gap-3 rounded-2xl border border-[#d9e1f2] bg-white p-4 shadow-sm transition hover:border-[#1b3272] focus-visible:outline-2 sm:gap-5 sm:p-5">
              <time dateTime={event.event_starts_at} aria-hidden="true"
                className="w-14 shrink-0 rounded-xl bg-[#eef3ff] py-2 text-center">
                <span className="block text-xs font-semibold uppercase tracking-wide text-[#ad352c]">
                  {date.toLocaleDateString("it-IT", { month: "short", timeZone: "Europe/Rome" })}
                </span>
                <span className="block text-2xl font-semibold">
                  {date.toLocaleDateString("it-IT", { day: "2-digit", timeZone: "Europe/Rome" })}
                </span>
              </time>
              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold wrap-anywhere group-hover:underline">{event.event_title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{eventDate(event.event_starts_at)}</p>
                </div>
                {pending ? (
                  <div className="max-w-48 text-sm sm:w-40 sm:shrink-0">
                    <p className="font-semibold">{pending} da valutare <span className="font-normal text-slate-500">su {total}</span></p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div className="h-full bg-emerald-600" style={{ width: `${100 * (yes + no) / total}%` }} />
                    </div>
                  </div>
                ) : <p className="shrink-0 text-sm text-slate-600">{yes} da invitare · {no} da escludere</p>}
              </div>
              <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default async function ProposalsPage() {
  const profile = await requireAuthorizer();
  const supabase = await createSupabaseServerClient();
  const events = await fetchAllSupabaseRows<ProposalEvent>(() => supabase
    .rpc("my_proposal_events").order("event_starts_at").order("event_id"));
  const open = events.filter(event => event.pending_count > 0);
  const done = events.filter(event => !event.pending_count).reverse();

  return (
    <ProposalPage name={profile.full_name}>
      <ProposalSync counts={events.map(({ event_id, pending_count, approved_count, excluded_count }) =>
        ({ event_id, pending_count, approved_count, excluded_count }))} />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Proposte di invito</h1>
      {open.length ? (
        <section>
          <p className="mt-2 text-slate-600">Apri un evento per indicare chi invitare.</p>
          <h2 className="mt-8 mb-3 text-lg font-semibold">Da valutare ({open.length})</h2>
          <EventList events={open} />
        </section>
      ) : (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-600">
          {done.length ? "Hai valutato tutte le proposte ricevute." : "Non ci sono proposte da valutare."}
        </p>
      )}
      {done.length > 0 && (
        <section>
          <h2 className="mt-8 mb-3 text-lg font-semibold">Valutazione completata ({done.length})</h2>
          <EventList events={done} />
        </section>
      )}
    </ProposalPage>
  );
}
