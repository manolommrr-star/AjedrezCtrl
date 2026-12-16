import type { Registration, Tournament } from "@/core/types/supabase";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { formatTicketCode } from "@/features/qr-checkin/lib/qr-validation";

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

/** HTML imprimible: lista de firmas agrupada por categoría y ordenada por nombre. */
export function buildSignatureListHtml(tournament: Tournament, registrations: Registration[]): string {
  const categoryName = (r: Registration) =>
    r.category?.name ?? tournament.categories?.find((c) => c.id === r.category_id)?.name ?? "General";
  const active = registrations.filter(isActiveRegistration);
  const groups = new Map<string, Registration[]>();
  for (const r of active) {
    const k = categoryName(r);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const date = new Date(tournament.date).toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const sections = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .map(([cat, list]) => {
      const rows = [...list]
        .sort((a, b) => a.full_name.localeCompare(b.full_name, "es"))
        .map(
          (r, i) => `<tr>
  <td class="n">${i + 1}</td>
  <td>${esc(r.full_name)}</td>
  <td class="mono">${esc(formatTicketCode(r.ticket_code))}</td>
  <td>${r.payment_status === "Pendiente" ? `<b>Cobrar ${esc(money(Number(r.payment_amount ?? 0)))}</b>` : esc(r.payment_status)}</td>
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
<p class="meta">Lista de firmas · ${esc(date)}${tournament.venue ? ` · ${esc(tournament.venue)}` : ""} · ${active.length} jugadores</p>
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
