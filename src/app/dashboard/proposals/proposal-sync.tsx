"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchAllSupabaseRows } from "@/lib/supabase/fetch-all";

type Counts = { event_id: number; pending_count: number; approved_count: number; excluded_count: number };

function signature(rows: Counts[]) {
  return rows.map(row => [row.event_id, row.pending_count, row.approved_count, row.excluded_count].join(":")).sort().join(",");
}

// Only fetch counts while the tab is visible. Refreshing the server tree
// preserves local choices for contacts that still need a decision.
export function ProposalSync({ counts, eventId }: { counts: Counts[]; eventId?: number }) {
  const router = useRouter();
  const current = signature(counts);
  useEffect(() => {
    const client = createSupabaseBrowserClient();
    let disposed = false;
    let busy = false;
    async function check() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const rows = await fetchAllSupabaseRows<Counts>(() => {
          const query = client.rpc("my_proposal_events")
            .order("event_id");
          return eventId ? query.eq("event_id", eventId) : query;
        });
        if (!disposed && signature(rows) !== current) router.refresh();
      } catch {
        // A temporary connection failure must not discard unsaved choices.
        // The database still enforces the first decision on submit.
      } finally {
        busy = false;
      }
    }
    const timer = window.setInterval(check, 10000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router, current, eventId]);
  return null;
}
