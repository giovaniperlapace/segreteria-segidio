import type { EventPart } from "./event-parts";

type Proposal = {
  id: number;
  contact_id: number;
  status: string;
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
  return authorizerName(row) + " ✓" + (titles.length ? " · " + titles.map(part => part.title).join(", ") : "");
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
    const label = row.decided_by_profile_id === row.authorizer_profile_id
      ? approvalLabel(row, parts) : "Approvazione registrata dal manager";
    const names = references.get(id) ?? [];
    if (!names.includes(label)) names.push(label);
    references.set(id, names);
  }
  return references;
}

export function groupOpenProposals<T extends Proposal>(
  rows: T[], invited: Set<number>, parts: EventPart[],
) {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const id = Number(row.contact_id);
    if (invited.has(id) || !["pending", "approved"].includes(row.status)) continue;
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
      contactId, first: group[0], ids: group.map(row => Number(row.id)),
      note: group.find(row => row.manager_note)?.manager_note ?? null,
      references: [...new Set(references)].sort((a,b) => a.localeCompare(b, "it")),
      status: approved.length ? "approved" as const : "pending_approval" as const,
      authorized,
    };
  });
}
