"use client";

import { useCallback, useState } from "react";
import {
  buildExportFilename,
  buildTournamentWorkbook,
  generateStandardCsv,
  generateTournamentExcelBuffer,
} from "@/features/registrations/lib/export-utils";
import {
  generateSwissManagerXml,
  validateForSwissManager,
} from "@/features/tournaments/utils/export-torneo-xml";
import type {
  Registration,
  RegistrationFilterState,
  Tournament,
} from "@/core/types/supabase";

export {
  buildExportFilename,
  buildTournamentWorkbook,
  generateStandardCsv,
  generateSwissManagerXml,
  generateTournamentExcelBuffer,
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * UseExportHooks — Generación y descarga automática de Excel (.xlsx) multi-hoja
 * y CSV compatible con Swiss Manager usando los datos filtrados.
 */
export function useExportHooks() {
  const [isExporting, setIsExporting] = useState(false);
  const [lastExportedFile, setLastExportedFile] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportToExcel = useCallback(
    (
      tournament: Tournament | null,
      registrations: Registration[],
      filters?: RegistrationFilterState
    ): string | null => {
      setIsExporting(true);
      setExportError(null);
      try {
        const now = new Date();
        const filename = buildExportFilename(
          tournament?.slug || tournament?.name || "torneo-ajedrez",
          "xlsx",
          now
        );
        const bytes = generateTournamentExcelBuffer(
          tournament,
          registrations,
          filters,
          now
        );
        const blob = new Blob([bytes.buffer as ArrayBuffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        triggerBlobDownload(blob, filename);
        setLastExportedFile(filename);
        return filename;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Error al generar el archivo Excel.";
        setExportError(message);
        return null;
      } finally {
        setIsExporting(false);
      }
    },
    []
  );

  const exportToSwissManagerXml = useCallback(
    (
      tournament: Tournament | null,
      registrations: Registration[]
    ): string | null => {
      setIsExporting(true);
      setExportError(null);
      try {
        const validation = validateForSwissManager(tournament, registrations);
        if (!validation.ok) {
          setExportError(
            `Faltan datos para Swiss Manager: ${validation.missing.join("; ")}`
          );
          return null;
        }
        const now = new Date();
        const filename = buildExportFilename(
          `suizo-${tournament?.slug || tournament?.name || "torneo"}`,
          "xml",
          now
        );
        const xml = generateSwissManagerXml(tournament, registrations);
        const blob = new Blob([xml], { type: "application/xml;charset=utf-8;" });
        triggerBlobDownload(blob, filename);
        setLastExportedFile(filename);
        return filename;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Error al generar el XML para Swiss Manager.";
        setExportError(message);
        return null;
      } finally {
        setIsExporting(false);
      }
    },
    []
  );

  const exportToStandardCsv = useCallback(
    (
      tournament: Tournament | null,
      registrations: Registration[]
    ): string | null => {
      setIsExporting(true);
      setExportError(null);
      try {
        const now = new Date();
        const filename = buildExportFilename(
          `inscripciones-${tournament?.slug || tournament?.name || "torneo"}`,
          "csv",
          now
        );
        const csv = generateStandardCsv(registrations);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        triggerBlobDownload(blob, filename);
        setLastExportedFile(filename);
        return filename;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Error al generar el archivo CSV.";
        setExportError(message);
        return null;
      } finally {
        setIsExporting(false);
      }
    },
    []
  );

  return {
    exportToExcel,
    exportToSwissManagerXml,
    exportToStandardCsv,
    isExporting,
    lastExportedFile,
    exportError,
  };
}

export const UseExportHooks = useExportHooks;
