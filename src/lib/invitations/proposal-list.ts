import type { EventPart } from "./event-parts";

type Proposal = {
  id: number;
  contact_id: number;
  status: string;
  authorizer_profile_id?: string;
  decided_by_profile_id?: string | null;
  part_decisions: Record<string, boolean> | null;
  manager_note: string | null;
  authorizer: { full_name: string } | { full_name: string }[] | null;
};

function authorizerName(row: Proposal) {
  const authorizer = Array.isArray(row.authorizer) ? row.authorizer[0] : row.authorizer;
  return authorizer?.full_name || "Autorizzatore";
}

function approvalLabel(row: Proposal, parts: EventPart[]) {
  const titles = parts.filter(part => !row.part_decisions || row.part_decisions[part.id] === true);
  const byManager = row.decided_by_profile_id && row.decided_by_profile_id !== row.authorizer_profile_id;
  const name = byManager ? "Approvazione registrata dal manager" : authorizerName(row) + " ✓";
  return name + (titles.length ? " · " + titles.map(part => part.title).join(", ") : "");
}

// Proposals remain the source of the decision after the manager creates the invitation.
export function approvalReferencesByContact(
  rows: (Proposal & { authorizer_profile_id: string; decided_by_profile_id: string | null })[],
  parts: EventPart[],
) {
  const references = new Map<number, string[]>();
  for (const row of rows) {
    if (row.status !== "approved") continue;
    const id = Number(row.contact_id);
    const label = approvalLabel(row, parts);
    const names = references.get(id) ?? [];
    if (!names.includes(label)) names.push(label);
    references.set(id, names);
  }
  return references;
}

export function groupOpenProposals<T extends Proposal>(
  rows: T[], invited: Set<number>, parts: EventPart[], includeExcluded = false,
) {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const id = Number(row.contact_id);
    if (invited.has(id) || !(["pending", "approved"].includes(row.status) || (includeExcluded && row.status === "excluded"))) continue;
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }
  return Array.from(groups, ([contactId, group]) => {
    const approved = group.filter(row => row.status === "approved");
    const authorized = parts.filter(part => approved.some(row =>
      !row.part_decisions || row.part_decisions[part.id] === true));
    const references = group.map(row => row.status === "approved"
      ? approvalLabel(row, parts)
      : authorizerName(row) + (approved.length ? " (in attesa)" : ""));
    return {
      contactId, first: group[0], group, ids: group.map(row => Number(row.id)),
      note: group.find(row => row.manager_note)?.manager_note ?? null,
      references: [...new Set(references)].sort((a,b) => a.localeCompare(b, "it")),
      status: approved.length ? "approved" as const : group.some(row => row.status === "pending") ? "pending_approval" as const : "not_approved" as const,
      authorized,
    };
  });
}

export type ProposalDecision = {
  contact_id: number;
  changed_at: string;
  actor: string | null;
  by_authorizer: boolean | null;
  decision: "approved" | "pending" | "excluded";
  choices: Record<string, boolean> | null;
};

export function decisionHistory(rows: ProposalDecision[], parts: EventPart[]) {
  const history = new Map<number, { date: string; who: string; outcome: string; authorizer: string | null }[]>();
  for (const row of rows) {
    const entries = history.get(Number(row.contact_id)) ?? [];
    const titles = row.choices
      ? Object.keys(row.choices).filter(id => row.choices?.[id]).map(id =>
          parts.find(part => part.id === id)?.title ?? "Parte rimossa")
      : [];
    entries.push({
      date: row.changed_at,
      authorizer: row.by_authorizer ? row.actor : null,
      who: (row.actor || "Utente non disponibile") + (row.by_authorizer ? " (autorizzatore)" : " (manager)"),
      outcome: row.decision === "pending" ? "Da approvare" : row.decision === "excluded" ? "Non approvato"
        : ["Approvato", ...titles].join(" · "),
    });
    history.set(Number(row.contact_id), entries);
  }
  return history;
}
