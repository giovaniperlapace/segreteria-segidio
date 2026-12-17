import type { ContactRecord } from "@/app/dashboard/contacts/contact-management";
import type { ExportColumn, ExportTable } from "./renderers";
import {
  CONTACT_PRIORITY_LABELS,
  CONTACT_STATUS_LABELS,
  type ContactExportType,
  type EventExportType,
  type EventInvitationExportRow,
  type ExportOption,
  filterSummary,
  formatDateTime,
  optionNames,
  presentOrMissing,
  RESPONSE_LABELS,
  INVITATION_STATUS_LABELS,
} from "./data";

type ContactFilters = {
  search: string;
  status: string;
  priority: string;
  groupIds: number[];
  referenceIds: number[];
  missing: string;
  matchMode: string;
  createdFrom: string;
  createdTo: string;
  updatedFrom: string;
  updatedTo: string;
};

function fullName(contact: ContactRecord) {
  return [contact.first_name, contact.last_name].filter(Boolean).join(" ") || contact.institution || "Contatto senza nome";
}

function groups(contact: ContactRecord, options: ExportOption[]) {
  return optionNames(contact.group_ids, options).join(", ");
}

function references(contact: ContactRecord, options: ExportOption[]) {
  return optionNames(contact.reference_ids, options).join(", ");
}

function missingFields(contact: ContactRecord) {
  return contact.missing_fields.length > 0 ? contact.missing_fields.join(", ") : "Completi";
}

function baseContactColumns(options: { groups: ExportOption[]; references: ExportOption[] }): ExportColumn<ContactRecord>[] {
  return [
    { key: "first_name", header: "Nome", width: 24, value: (contact: ContactRecord) => contact.first_name },
    { key: "last_name", header: "Cognome", width: 24, value: (contact: ContactRecord) => contact.last_name },
    { key: "role", header: "Carica", width: 30, value: (contact) => contact.institutional_role },
    { key: "institution", header: "Istituzione", width: 32, value: (contact) => contact.institution },
    { key: "groups", header: "Gruppi", width: 26, value: (contact) => groups(contact, options.groups) },
    { key: "references", header: "Referenti", width: 26, value: (contact) => references(contact, options.references) },
    { key: "email", header: "Email", width: 28, value: (contact) => presentOrMissing(contact.email ?? contact.email_2, "Email mancante") },
    { key: "phone", header: "Telefono", width: 20, value: (contact) => presentOrMissing(contact.phone ?? contact.mobile_phone ?? contact.phone_home, "Telefono mancante") },
    { key: "country", header: "Paese", width: 18, value: (contact) => contact.country },
    { key: "language", header: "Lingua", width: 16, value: (contact) => contact.spoken_language },
    { key: "priority", header: "Priorita'", width: 14, value: (contact) => CONTACT_PRIORITY_LABELS[contact.priority] },
    { key: "status", header: "Stato", width: 14, value: (contact) => CONTACT_STATUS_LABELS[contact.status] },
  ];
}

export function contactExportTitle(type: ContactExportType) {
  if (type === "missing") return "Contatti con dati mancanti";
  if (type === "labels") return "Etichette contatti";
  return "Lista contatti";
}

export function buildContactsTable(
  contacts: ContactRecord[],
  type: ContactExportType,
  options: { groups: ExportOption[]; references: ExportOption[] },
  filters: ContactFilters,
): ExportTable<ContactRecord> {
  let rows = type === "missing" ? contacts.filter((contact) => contact.missing_fields.length > 0) : contacts;
  if (filters.groupIds.length > 0) {
    const selectedGroups = new Set(filters.groupIds);
    const collator = new Intl.Collator("it", { sensitivity: "base" });
    const groupNames = new Map(options.groups.map((group) => [group.id, group.name]));
    const sortGroup = (contact: ContactRecord) => {
      const matchingIds = contact.group_ids.filter((id) => selectedGroups.has(id));
      // OR filters can also include contacts outside the selected groups.
      const ids = matchingIds.length > 0 ? matchingIds : contact.group_ids;
      return ids.map((id) => groupNames.get(id) ?? "").filter(Boolean).sort(collator.compare)[0] ?? "";
    };
    const rowGroups = new Map(rows.map((contact) => [contact.id, sortGroup(contact)]));
    rows = [...rows].sort((a, b) => {
      const aGroup = rowGroups.get(a.id) ?? "";
      const bGroup = rowGroups.get(b.id) ?? "";
      return Number(!aGroup) - Number(!bGroup) ||
        collator.compare(aGroup, bGroup) ||
        collator.compare(fullName(a), fullName(b)) ||
        a.id - b.id;
    });
  }
  const columns =
    type === "missing"
      ? [
          { key: "first_name", header: "Nome", width: 24, value: (contact: ContactRecord) => contact.first_name },
          { key: "last_name", header: "Cognome", width: 24, value: (contact: ContactRecord) => contact.last_name },
          { key: "role", header: "Carica", width: 30, value: (contact: ContactRecord) => contact.institutional_role },
          { key: "institution", header: "Istituzione", width: 32, value: (contact: ContactRecord) => contact.institution },
          { key: "missing", header: "Dati mancanti", width: 30, value: missingFields },
          { key: "groups", header: "Gruppi", width: 26, value: (contact: ContactRecord) => groups(contact, options.groups) },
          { key: "references", header: "Referenti", width: 26, value: (contact: ContactRecord) => references(contact, options.references) },
          { key: "notes", header: "Note dati mancanti", width: 32, value: (contact: ContactRecord) => contact.missing_data_notes },
        ]
      : baseContactColumns(options);

  return {
    title: contactExportTitle(type),
    subtitle: filterSummary([
      filters.search ? `Ricerca: ${filters.search}` : "",
      filters.status !== "active" ? `Stato: ${filters.status}` : "Stato: attivi",
      filters.priority !== "all" ? `Priorita': ${filters.priority}` : "",
      filters.groupIds.length > 0 ? `Gruppi: ${optionNames(filters.groupIds, options.groups).join(", ")}` : "",
      filters.referenceIds.length > 0 ? `Referenti: ${optionNames(filters.referenceIds, options.references).join(", ")}` : "",
      filters.missing !== "all" ? `Dati: ${filters.missing === "yes" ? "mancanti" : "completi"}` : "",
      filters.matchMode === "or" ? "Logica: OR" : "",
      filters.createdFrom ? `Creato dal ${filters.createdFrom}` : "",
      filters.createdTo ? `Creato al ${filters.createdTo}` : "",
      filters.updatedFrom ? `Modificato dal ${filters.updatedFrom}` : "",
      filters.updatedTo ? `Modificato al ${filters.updatedTo}` : "",
      `${rows.length} record`,
    ]),
    columns,
    rows,
  };
}

function participantTotal(row: EventInvitationExportRow) {
  if (row.partResponses?.length) return row.partResponses.map(r => `${row.eventParts?.find(part => part.id === r.id)?.title ?? r.id}: ${r.response === "attending" ? 1 + (r.companionCount ?? 0) : r.response === "delegated" ? 1 : 0}`).join("\n");
  if (row.delegateEmail) return 1;
  return row.responseStatus === "attending" ? 1 + row.companionCount : 0;
}

function companionSummary(row: EventInvitationExportRow) {
  if (row.partResponses?.length) return row.partResponses.filter(r => r.response === "attending" && r.companionCount).map(r => `${row.eventParts?.find(part => part.id === r.id)?.title ?? r.id}: ${r.companionCount}${r.companionNames ? ` — ${r.companionNames}` : ""}`).join("\n");
  return row.companionNames || row.companionCount || "";
}

function responseLabel(row: EventInvitationExportRow) {
  if (row.delegateEmail || row.partResponses?.some(part => part.response === "delegated")) return "Delega";
  return RESPONSE_LABELS[row.responseStatus];
}

function participantNames(row: EventInvitationExportRow) {
  const invitee = { firstName: row.contact.first_name, lastName: row.contact.last_name, delegateRole: null };
  if (row.partResponses?.length) {
    const people = new Map<string, { firstName: string | null; lastName: string | null; delegateRole: string | null }>();
    for (const part of row.partResponses) {
      if (part.response === "attending") people.set("invitee", invitee);
      if (part.response === "delegated") people.set(`delegate:${part.email?.toLowerCase()}`, {
        firstName: part.firstName ?? null, lastName: part.lastName ?? null, delegateRole: part.role ?? null,
      });
    }
    return [...people.values()];
  }
  return [row.delegateEmail
    ? { firstName: row.delegateFirstName, lastName: row.delegateLastName, delegateRole: row.delegateRole }
    : invitee];
}

function invitationBaseColumns(options: { groups: ExportOption[]; references: ExportOption[] }): ExportColumn<EventInvitationExportRow>[] {
  return [
    { key: "last_name", header: "Cognome", width: 24, value: (row) => row.contact.last_name },
    { key: "first_name", header: "Nome", width: 24, value: (row) => row.contact.first_name },
    { key: "role", header: "Carica", width: 30, value: (row) => row.contact.institutional_role },
    { key: "institution", header: "Istituzione", width: 32, value: (row) => row.contact.institution },
    { key: "groups", header: "Gruppi", width: 24, value: (row) => groups(row.contact, options.groups) },
    { key: "references", header: "Referenti", width: 24, value: (row) => references(row.contact, options.references) },
    { key: "status", header: "Stato invito", width: 16, value: (row) => INVITATION_STATUS_LABELS[row.invitationStatus] },
    { key: "response", header: "Risposta", width: 18, value: (row) => row.invitationStatus === "invited" ? responseLabel(row) : "N/A" },
    { key: "companions", header: "Accompagnatori", width: 18, value: companionSummary },
    { key: "delegate_first_name", header: "Nome delegato", width: 24, value: (row) => row.delegateFirstName },
    { key: "delegate_last_name", header: "Cognome delegato", width: 24, value: (row) => row.delegateLastName },
    { key: "delegate_role", header: "Ruolo/Carica delegato", width: 28, value: (row) => row.delegateRole },
    { key: "delegate_email", header: "Email delegato", width: 28, value: (row) => row.delegateEmail },
    { key: "total", header: "Totale partecipanti", width: 14, value: participantTotal },
    { key: "flag", header: "Da seguire", width: 18, value: (row) => row.attentionFlag ? row.attentionNote || "Si" : "No" },
    { key: "note", header: "Note risposta", width: 30, value: (row) => row.responseNote },
  ];
}

export function eventExportTitle(type: EventExportType) {
  const titles: Record<EventExportType, string> = {
    invitations: "Lista invitati evento",
    invitations_by_group: "Lista invitati evento per gruppo",
    responses: "Lista risposte evento",
    participants: "Lista partecipanti evento",
    followup: "Lista da ricontattare",
    not_invited: "Lista non ancora invitati",
    proposals: "Proposte invito evento",
    labels: "Etichette invitati evento",
  };
  return titles[type];
}

export function buildEventTable(
  eventTitle: string,
  rows: EventInvitationExportRow[],
  type: EventExportType,
  options: { groups: ExportOption[]; references: ExportOption[] },
  search = "",
): ExportTable<EventInvitationExportRow> {
  let filteredRows = rows;
  if (type === "responses") {
    filteredRows = rows.filter((row) => row.rowType === "invitation" && row.invitationStatus === "invited");
  } else if (type === "participants") {
    filteredRows = rows.filter(
      (row) => row.rowType === "invitation" && (row.responseStatus === "attending" || Boolean(row.delegateEmail)),
    );
  } else if (type === "followup") {
    filteredRows = rows.filter(
      (row) =>
        row.rowType === "invitation" &&
        row.invitationStatus === "invited" &&
        (row.responseStatus === "no_response" || row.responseStatus === "maybe"),
    );
  } else if (type === "proposals") {
    filteredRows = rows.filter((row) => row.rowType === "proposal");
  }

  if (type === "invitations_by_group") {
    filteredRows = [...filteredRows].sort((a, b) => {
      const aGroup = groups(a.contact, options.groups);
      const bGroup = groups(b.contact, options.groups);
      return aGroup.localeCompare(bGroup, "it") ||
        (a.contact.last_name ?? "").localeCompare(b.contact.last_name ?? "", "it") ||
        (a.contact.first_name ?? "").localeCompare(b.contact.first_name ?? "", "it");
    });
  }

  let columns = invitationBaseColumns(options);
  if (type === "responses") {
    columns = [
      { key: "last_name", header: "Cognome", width: 24, value: (row) => row.contact.last_name },
      { key: "first_name", header: "Nome", width: 24, value: (row) => row.contact.first_name },
      { key: "detail", header: "Carica / istituzione", width: 36, value: (row) => row.contactDetail },
      { key: "response", header: "Risposta", width: 18, value: responseLabel },
      { key: "companions", header: "Accompagnatori", width: 18, value: companionSummary },
      { key: "delegate_first_name", header: "Nome delegato", width: 24, value: (row) => row.delegateFirstName },
      { key: "delegate_last_name", header: "Cognome delegato", width: 24, value: (row) => row.delegateLastName },
      { key: "delegate_role", header: "Ruolo/Carica delegato", width: 28, value: (row) => row.delegateRole },
      { key: "delegate_email", header: "Email delegato", width: 28, value: (row) => row.delegateEmail },
      { key: "total", header: "Totale", width: 12, value: participantTotal },
      { key: "date", header: "Data risposta", width: 20, value: (row) => formatDateTime(row.responseRecordedAt) },
      { key: "author", header: "Autore", width: 22, value: (row) => row.responseRecordedByName },
      { key: "note", header: "Note", width: 30, value: (row) => row.responseNote },
      { key: "contact", header: "Ricontatto", width: 28, value: (row) => row.contact.phone ?? row.contact.mobile_phone ?? row.contactEmail },
    ];
  } else if (type === "participants") {
    columns = [
      { key: "first_name", header: "Nome", width: 24, value: (row) => participantNames(row).map(person => person.firstName ?? "").join("\n") },
      { key: "last_name", header: "Cognome", width: 24, value: (row) => participantNames(row).map(person => person.lastName ?? "").join("\n") },
      { key: "delegate_role", header: "Ruolo/Carica delegato", width: 28, value: (row) => participantNames(row).map(person => person.delegateRole ?? "").join("\n") },
      { key: "original_first_name", header: "Nome invitato originario", width: 24, value: (row) => row.delegateEmail || row.partResponses?.some(part => part.response === "delegated") ? row.contact.first_name : "" },
      { key: "original_last_name", header: "Cognome invitato originario", width: 24, value: (row) => row.delegateEmail || row.partResponses?.some(part => part.response === "delegated") ? row.contact.last_name : "" },
      { key: "delegate_email", header: "Email delegato", width: 28, value: (row) => row.delegateEmail },
      { key: "role", header: "Carica", width: 30, value: (row) => row.delegateRole ?? row.contact.institutional_role },
      { key: "institution", header: "Istituzione", width: 32, value: (row) => row.contact.institution },
      { key: "companions", header: "Accompagnatori", width: 26, value: companionSummary },
      { key: "total", header: "Totale persone", width: 14, value: participantTotal },
      { key: "note", header: "Note risposta", width: 30, value: (row) => row.responseNote },
      { key: "flag", header: "Da seguire", width: 18, value: (row) => row.attentionFlag ? row.attentionNote || "Si" : "No" },
    ];
  } else if (type === "followup") {
    columns = [
      { key: "last_name", header: "Cognome", width: 24, value: (row) => row.contact.last_name },
      { key: "first_name", header: "Nome", width: 24, value: (row) => row.contact.first_name },
      { key: "detail", header: "Carica / istituzione", width: 36, value: (row) => row.contactDetail },
      { key: "email", header: "Email", width: 28, value: (row) => row.contactEmail },
      { key: "phone", header: "Telefono", width: 22, value: (row) => row.contact.phone ?? row.contact.mobile_phone ?? row.contact.phone_home },
      { key: "references", header: "Referenti", width: 26, value: (row) => references(row.contact, options.references) },
      { key: "response", header: "Risposta", width: 18, value: responseLabel },
      { key: "note", header: "Note", width: 30, value: (row) => row.responseNote ?? row.notes },
    ];
  } else if (type === "proposals") {
    columns = [
      { key: "last_name", header: "Cognome", width: 24, value: (row) => row.contact.last_name },
      { key: "first_name", header: "Nome", width: 24, value: (row) => row.contact.first_name },
      { key: "detail", header: "Carica / istituzione", width: 38, value: (row) => row.contactDetail },
      { key: "references", header: "Autorizzatori", width: 30, value: (row) => row.approvalReferences.join(", ") },
      { key: "status", header: "Stato proposta", width: 16, value: (row) => INVITATION_STATUS_LABELS[row.invitationStatus] },
      { key: "note", header: "Note proposta", width: 34, value: (row) => row.notes },
    ];
  } else if (type === "invitations_by_group") {
    columns = [
      { key: "groups", header: "Gruppi", width: 26, value: (row) => groups(row.contact, options.groups) },
      ...invitationBaseColumns(options).filter((column) => column.key !== "groups"),
    ];
  }

  if (rows.some(row => row.partResponses?.length)) columns.push({ key: "parts", header: "Parti invitate e risposte", width: 55, value: row => row.partsSummary ?? "" });

  return {
    title: `${eventExportTitle(type)} - ${eventTitle}`,
    subtitle: filterSummary([search ? `Ricerca: ${search}` : "", `${filteredRows.length} record`]),
    columns,
    rows: filteredRows,
  };
}

export function buildNotInvitedTable(
  eventTitle: string,
  contacts: ContactRecord[],
  options: { groups: ExportOption[]; references: ExportOption[] },
): ExportTable<ContactRecord> {
  return {
    title: `Lista non ancora invitati - ${eventTitle}`,
    subtitle: `${contacts.length} contatti attivi non presenti tra inviti o proposte pendenti`,
    columns: baseContactColumns(options),
    rows: contacts,
  };
}

export function contactLabels(contacts: ContactRecord[]) {
  return contacts.map((contact) => ({
    title: fullName(contact),
    firstName: contact.first_name ?? "",
    lastName: contact.last_name ?? "",
    lines: [
      contact.institutional_role ?? "",
      contact.institution ?? "",
      [contact.address_line, contact.postal_code, contact.city].filter(Boolean).join(" "),
      contact.country ?? "",
      contact.email ?? contact.email_2 ?? "",
    ].filter(Boolean),
  }));
}

export function eventLabels(rows: EventInvitationExportRow[]) {
  return rows.map((row) => ({
    title: row.contactName,
    firstName: row.contact.first_name ?? "",
    lastName: row.contact.last_name ?? "",
    lines: [
      row.contact.institutional_role ?? "",
      row.contact.institution ?? "",
      [row.contact.address_line, row.contact.postal_code, row.contact.city].filter(Boolean).join(" "),
      row.contact.country ?? "",
      row.contactEmail ?? "",
    ].filter(Boolean),
  }));
}
