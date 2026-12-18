import type { Registration, Tournament } from "@/core/types/supabase";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { formatTicketCode } from "@/features/qr-checkin/lib/qr-validation";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

/** Jugadores activos por categoría, todo en orden alfabético. */
function signatureGroups(tournament: Tournament, registrations: Registration[]): [string, Registration[]][] {
  const groups = new Map<string, Registration[]>();
  for (const r of registrations.filter(isActiveRegistration)) {
    const k = r.category?.name ?? tournament.categories?.find((c) => c.id === r.category_id)?.name ?? "General";
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([cat, list]) => [cat, list.sort((a, b) => a.full_name.localeCompare(b.full_name, "es"))]);
}

const paymentText = (r: Registration) =>
  r.payment_status === "Pendiente" ? `Cobrar ${money(Number(r.payment_amount ?? 0))}` : r.payment_status;

function metaText(tournament: Tournament, count: number): string {
  const date = new Date(tournament.date).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return ["Lista de firmas", date, tournament.venue, `${count} jugadores`].filter(Boolean).join(" · ");
}

const total = (groups: [string, Registration[]][]) => groups.reduce((n, [, list]) => n + list.length, 0);

/** Las letras incluidas en todo PDF solo cubren el alfabeto latino occidental. */
const pdfText = (v: string) =>
  v.normalize("NFC").replace(/[^\x20-\xff]/g, (c) => c.normalize("NFD").replace(/[^\x20-\xff]/g, "") || "?");

/** La misma lista en PDF tamaño carta, para descargarla o compartirla. */
export async function buildSignatureListPdf(tournament: Tournament, registrations: Registration[]): Promise<ArrayBuffer> {
  // Se cargan al usarlas: pesan más que todo el panel.
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const groups = signatureGroups(tournament, registrations);
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const margin = 14;
  const width = doc.internal.pageSize.getWidth() - margin * 2;

  doc.setFont("helvetica", "bold").setFontSize(16);
  const title = doc.splitTextToSize(pdfText(tournament.name), width) as string[];
  doc.text(title, margin, 19);
  let y = 19 + title.length * 6.5;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(80);
  const meta = doc.splitTextToSize(pdfText(metaText(tournament, total(groups))), width) as string[];
  doc.text(meta, margin, y);
  y += meta.length * 4.5 + 3;

  if (groups.length === 0) doc.text("No hay jugadores en esta lista.", margin, y + 4);
  for (const [cat, list] of groups) {
    autoTable(doc, {
      startY: y,
      margin,
      theme: "plain",
      rowPageBreak: "avoid",
      styles: { fontSize: 10, textColor: 20, cellPadding: { horizontal: 2, vertical: 0 }, minCellHeight: 9.5, valign: "middle" },
      headStyles: { fontSize: 8.5, textColor: 80, minCellHeight: 7 },
      columnStyles: {
        0: { cellWidth: 10, textColor: 110 },
        2: { cellWidth: 31, font: "courier" },
        3: { cellWidth: 28 },
        4: { cellWidth: 56 },
      },
      head: [
        [{ content: `${pdfText(cat)} (${list.length})`, colSpan: 5, styles: { fontSize: 12, textColor: 20, minCellHeight: 9 } }],
        ["#", "Jugador", "Boleto", "Pago", "Firma"],
      ],
      body: list.map((r, i) => [
        String(i + 1),
        pdfText(r.full_name),
        formatTicketCode(r.ticket_code),
        { content: paymentText(r), styles: { fontStyle: r.payment_status === "Pendiente" ? "bold" : "normal" } },
        "",
      ]),
      didDrawCell: ({ section, cell }) => {
        doc.setDrawColor(section === "head" ? 90 : 200).setLineWidth(section === "head" ? 0.3 : 0.15);
        doc.line(cell.x, cell.y + cell.height, cell.x + cell.width, cell.y + cell.height);
      },
      didDrawPage: ({ cursor }) => {
        if (cursor) y = cursor.y + 7;
      },
    });
  }
  return doc.output("arraybuffer");
}

/** HTML imprimible: lista de firmas agrupada por categoría y ordenada por nombre. */
export function buildSignatureListHtml(tournament: Tournament, registrations: Registration[]): string {
  const groups = signatureGroups(tournament, registrations);
  const sections = groups
    .map(([cat, list]) => {
      const rows = list
        .map(
          (r, i) => `<tr>
  <td class="n">${i + 1}</td>
  <td>${esc(r.full_name)}</td>
  <td class="mono">${esc(formatTicketCode(r.ticket_code))}</td>
  <td>${r.payment_status === "Pendiente" ? `<b>${esc(paymentText(r))}</b>` : esc(paymentText(r))}</td>
  <td class="firma"></td>
</tr>`
        )
        .join("");
      return `<section>
<h2>${esc(cat)} <span>(${list.length})</span></h2>
<table>
  <thead><tr><th class="n">#</th><th>Jugador</th><th>Boleto</th><th>Pago</th><th class="firma">Firma</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
</section>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Lista de firmas — ${esc(tournament.name)}</title>
<style>
  @page { size: letter; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11pt; margin: 0; }
  h1 { font-size: 16pt; margin: 0; }
  .meta { color: #444; margin: 2px 0 14px; font-size: 10pt; }
  section { break-inside: auto; margin-bottom: 16px; }
  h2 { font-size: 12pt; margin: 0 0 6px; border-bottom: 2px solid #111; padding-bottom: 3px; }
  h2 span { font-weight: normal; color: #555; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9pt; text-transform: uppercase; color: #444; padding: 4px 6px; border-bottom: 1px solid #999; }
  td { padding: 0 6px; height: 30px; border-bottom: 1px solid #ccc; vertical-align: middle; }
  tr { break-inside: avoid; }
  .n { width: 28px; color: #666; }
  .mono { font-family: "Courier New", monospace; white-space: nowrap; }
  .firma { width: 32%; }
</style></head>
<body>
<h1>${esc(tournament.name)}</h1>
<p class="meta">${esc(metaText(tournament, total(groups)))}</p>
${sections || "<p>No hay jugadores en esta lista.</p>"}
</body></html>`;
}

/** Abre el diálogo de impresión del navegador (ahí se elige "Guardar como PDF"). */
export function printSignatureList(tournament: Tournament, registrations: Registration[]) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    throw new Error("No se pudo preparar la impresión.");
  }
  doc.open();
  doc.write(buildSignatureListHtml(tournament, registrations));
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 1000);
  win.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(() => {
    win.focus();
    win.print();
    // Respaldo por si el navegador no emite afterprint.
    setTimeout(() => frame.isConnected && frame.remove(), 60_000);
  }, 150);
}
