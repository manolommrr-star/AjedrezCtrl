"use client";

import { FileCode, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { useExportHooks } from "@/features/registrations/hooks/UseExportHooks";
import { printSignatureList } from "@/features/registrations/lib/signature-list";

const FORMATS = [
  { id: "xlsx", label: "Excel", hint: "Lista completa y resumen", icon: FileSpreadsheet, tone: "text-[#2A6B2E]" },
  { id: "xml", label: "Swiss Manager", hint: "Para emparejar rondas", icon: FileCode, tone: "text-[#2A6B2E]" },
  { id: "pdf", label: "Lista de firmas", hint: "Imprimir o guardar PDF", icon: Printer, tone: "text-[#2A6B2E]" },
  { id: "csv", label: "CSV", hint: "Google Sheets y otros", icon: FileText, tone: "text-[#2A6B2E]" },
] as const;

/** Botones de exportación de una lista de jugadores (respeta los filtros con que se llame). */
export function ExportPanel({
  tournament,
  registrations,
  note,
}: {
  tournament: Tournament;
  registrations: Registration[];
  note?: string;
}) {
  const { exportToExcel, exportToSwissManagerXml, exportToStandardCsv, isExporting, lastExportedFile, exportError } =
    useExportHooks();
  const [printError, setPrintError] = useState<string | null>(null);
  const empty = registrations.length === 0;

  const run = (id: (typeof FORMATS)[number]["id"]) => {
    setPrintError(null);
    if (id === "xlsx") exportToExcel(tournament, registrations);
    else if (id === "xml") exportToSwissManagerXml(tournament, registrations);
    else if (id === "csv") exportToStandardCsv(tournament, registrations);
    else {
      try {
        printSignatureList(tournament, registrations);
      } catch (err) {
        setPrintError(err instanceof Error ? err.message : "No se pudo abrir la impresión.");
      }
    }
  };

  const error = printError ?? exportError;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        {FORMATS.map(({ id, label, hint, icon: Icon, tone }) => (
          <button
            key={id}
            type="button"
            disabled={empty || isExporting}
            onClick={() => run(id)}
            className="flex min-h-[76px] cursor-pointer flex-col items-start justify-center gap-1 rounded-2xl border border-[#DCE8D4] bg-white px-3.5 py-3 text-left transition active:bg-[#F3F8EF] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex items-center gap-2 text-[15px] font-bold">
              <Icon className={`h-5 w-5 ${tone}`} />
              {label}
            </span>
            <span className="text-[12px] leading-tight text-[#5C6B5F]">{hint}</span>
          </button>
        ))}
      </div>
      {(error || lastExportedFile) && (
        <p
          role="status"
          className={`mt-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
            error ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#E6F2DE] text-[#2A6B2E]"
          }`}
        >
          {error ?? `Descargado: ${lastExportedFile}`}
        </p>
      )}
      <p className="mt-2 text-[12px] text-[#5C6B5F]">
        {empty ? "No hay jugadores para exportar." : note ?? `Se exportan ${registrations.length} jugadores.`}
      </p>
    </div>
  );
}
