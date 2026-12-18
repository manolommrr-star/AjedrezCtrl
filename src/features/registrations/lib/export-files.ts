import type { Registration, Tournament } from "@/core/types/supabase";
import { buildExportFilename, generateStandardCsv, generateTournamentExcelBuffer } from "@/features/registrations/lib/export-utils";
import { buildSignatureListPdf } from "@/features/registrations/lib/signature-list";
import { generateSwissManagerXml, validateForSwissManager } from "@/features/tournaments/utils/export-torneo-xml";

export type ExportFormat = "xlsx" | "xml" | "pdf" | "csv";

const PREFIX: Record<ExportFormat, string> = { xlsx: "", xml: "suizo-", pdf: "firmas-", csv: "inscripciones-" };
const MIME: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xml: "application/xml",
  pdf: "application/pdf",
  csv: "text/csv",
};

/** Genera el archivo de una lista de jugadores. Lanza un error con el motivo si faltan datos. */
export async function buildExportFile(format: ExportFormat, tournament: Tournament, registrations: Registration[]): Promise<File> {
  let content: BlobPart;
  if (format === "xlsx") {
    content = generateTournamentExcelBuffer(tournament, registrations).buffer as ArrayBuffer;
  } else if (format === "xml") {
    const check = validateForSwissManager(tournament, registrations);
    if (!check.ok) throw new Error(`Faltan datos para Swiss Manager: ${check.missing.join(", ")}. Complétalo en Editar torneo.`);
    content = generateSwissManagerXml(tournament, registrations);
  } else if (format === "pdf") {
    content = await buildSignatureListPdf(tournament, registrations);
  } else {
    content = generateStandardCsv(registrations);
  }
  const name = buildExportFilename(`${PREFIX[format]}${tournament.slug || tournament.name}`, format);
  return new File([content], name, { type: MIME[format] });
}
