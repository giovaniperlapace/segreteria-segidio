import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";
import { eventDate, ProposalPage, requireAuthorizer } from "../proposal-page";
import { ProposalReview, type ProposalRecord } from "../proposal-review";

export default async function ProposalEventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const profile = await requireAuthorizer();
  const eventId = Number((await params).eventId);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) redirect("/dashboard/proposals");
  const supabase = await createSupabaseServerClient();
  const proposals = await fetchAllSupabaseRows<ProposalRecord>(() => supabase
    .rpc("my_event_proposals_with_groups", { p_event_id: eventId }).order("contact_name").order("id"));
  const event = proposals[0];
  if (!event) redirect("/dashboard/proposals");

  return (
    <ProposalPage name={profile.full_name}>
      <ProposalReview key={eventId} proposals={proposals} date={eventDate(event.event_starts_at)} />
    </ProposalPage>
  );
}
