import { describeParts, type EventPart } from "@/lib/invitations/event-parts";
import { NextRequest, NextResponse } from "next/server";
import { notFound } from "next/navigation";
import { requireManager } from "@/lib/auth/profile";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  type EventInvitationExportRow,
  loadEventForExport,
  loadNotInvitedContactsForEvent,
  parseEventExportType,
  parseExportFormat,
  parseNumberList,
  optionNames,
  sanitizeSearchTerm,
} from "@/lib/exports/data";
import { renderExcel, renderLabelsPdf, renderPdf } from "@/lib/exports/renderers";
import {
  buildEventTable,
  buildNotInvitedTable,
  eventExportTitle,
  eventLabels,
} from "@/lib/exports/tables";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseEventId(value: string) {
  const eventId = Number(value);
  return Number.isSafeInteger(eventId) && eventId > 0 ? eventId : 0;
}

function filename(value: string, extension: string) {
  const slug = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 90);
  return `${slug || "export"}.${extension}`;
}

function downloadResponse(buffer: Buffer | ArrayBuffer, name: string, contentType: string) {
  const body = buffer instanceof ArrayBuffer
    ? new Uint8Array(buffer)
    : new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return new NextResponse(new Blob([body as BlobPart]), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  await requireManager();
  const { eventId: eventIdParam } = await params;
  const eventId = parseEventId(eventIdParam);
  if (!eventId) notFound();

  const supabase = createSupabaseServiceClient();
  const type = parseEventExportType(request.nextUrl.searchParams.get("type") ?? "invitations");
  const format = parseExportFormat(request.nextUrl.searchParams.get("format") ?? "pdf");
  const search = sanitizeSearchTerm(request.nextUrl.searchParams.get("q") ?? "");
  const eventData = await loadEventForExport(supabase, eventId, search);
  if (!eventData) notFound();
  const groupIds = parseNumberList(request.nextUrl.searchParams.get("groups") ?? "");
  const matchesGroup = (contact: { group_ids: number[] }) =>
    groupIds.length === 0 || groupIds.some((id) => contact.group_ids.includes(id));
  const partId = request.nextUrl.searchParams.get("part") ?? "";
  const exclusivePart = request.nextUrl.searchParams.get("exclusivePart") === "1";
  const parts = eventData.event.parts as EventPart[];
  if (partId && !parts.some(part => part.id === partId)) notFound();
  const rows = (eventData.rows as EventInvitationExportRow[]).filter(row => {
    const selected = row.authorizedParts ?? row.partResponses;
    return matchesGroup(row.contact) && (!partId || (selected?.some(r => r.id === partId) && (!exclusivePart || selected.length === 1)));
  }).map(row => {
    if (!partId || row.rowType === "proposal") return row;
    const responses = row.partResponses!.filter(r => r.id === partId);
    const response = responses[0];
    return { ...row, partResponses: responses, partsSummary: describeParts(parts, responses), responseStatus: response.response === 'delegated' ? 'attending' as const : response.response };
  });
  const summary = [
    partId ? `${exclusivePart ? "Solo questa parte" : "Parte"}: ${parts.find(part => part.id === partId)?.title}` : "",
    search ? `Ricerca: ${search}` : "",
    groupIds.length ? `Gruppi: ${optionNames(groupIds, eventData.options.groups).join(", ") || "Nessun gruppo valido"}` : "",
  ].filter(Boolean).join(" | ");

  if (type === "not_invited") {
    const { contacts, options } = await loadNotInvitedContactsForEvent(supabase, eventId);
    const filteredContacts = contacts.filter((contact) => {
      const text = [contact.first_name, contact.last_name, contact.institutional_role,
        contact.institution, contact.email, contact.email_2].filter(Boolean).join(" ");
      return matchesGroup(contact) && (!search || text.toLocaleLowerCase("it").includes(search.toLocaleLowerCase("it")));
    });
    const table = buildNotInvitedTable(String(eventData.event.title), filteredContacts, options);
    if (summary) table.subtitle += ` | ${summary}`;
    if (format === "xlsx") {
      const xlsx = await renderExcel(table, { simpleLayout: true });
      return downloadResponse(
        xlsx,
        filename(table.title, "xlsx"),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    }
    const pdf = await renderPdf(table);
    return downloadResponse(pdf, filename(table.title, "pdf"), "application/pdf");
  }

  if (type === "labels" && format === "pdf") {
    const pdf = await renderLabelsPdf(eventLabels(rows), `${eventExportTitle(type)} - ${eventData.event.title}`);
    return downloadResponse(pdf, filename(`${eventExportTitle(type)} ${eventData.event.title}`, "pdf"), "application/pdf");
  }

  const table = buildEventTable(String(eventData.event.title), rows, type, eventData.options);
  if (summary) table.subtitle += ` | ${summary}`;
  if (format === "xlsx") {
    const xlsx = await renderExcel(table, { simpleLayout: true });
    return downloadResponse(
      xlsx,
      filename(table.title, "xlsx"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  }

  const pdf = await renderPdf(table);
  return downloadResponse(pdf, filename(table.title, "pdf"), "application/pdf");
}
