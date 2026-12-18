"use client";

import { Download, FileCode, FileSpreadsheet, FileText, Loader2, MessageCircle, Printer, Signature } from "lucide-react";
import { useCallback, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { Btn, Disc, Notice, Sheet, btnClass } from "@/features/dashboard/components/ui";
import { buildExportFile, type ExportFormat } from "@/features/registrations/lib/export-files";
import { printSignatureList } from "@/features/registrations/lib/signature-list";
import { Ticket, display } from "@/shared/components/ui/brand";
import { downloadFile, shareFile, whatsappUrl } from "@/shared/lib/share-file";

const FORMATS: { id: ExportFormat; label: string; hint: string; icon: typeof FileText }[] = [
  { id: "xlsx", label: "Excel", hint: "Todos los datos y un resumen", icon: FileSpreadsheet },
  { id: "xml", label: "Swiss Manager", hint: "Para los pareos de cada ronda", icon: FileCode },
  { id: "pdf", label: "Lista de firmas", hint: "Para la mesa de registro", icon: Signature },
  { id: "csv", label: "CSV", hint: "Google Sheets y otros", icon: FileText },
];

/** Los dos destinos de un archivo: guardarlo aquí o mandarlo por WhatsApp. */
export function FileActions({ file, message }: { file: File; message: string }) {
  const [done, setDone] = useState<"downloaded" | "attach" | null>(null);
  const [sharing, setSharing] = useState(false);

  const share = async () => {
    setSharing(true);
    const result = await shareFile(file);
    setSharing(false);
    if (result !== "unsupported") return;
    // WhatsApp no recibe archivos por enlace: se descarga y se adjunta en el chat.
    downloadFile(file);
    setDone("attach");
  };

  if (done === "attach") {
    return (
      <div className="fade-in space-y-4">
        <ol className="space-y-3 text-[15px] leading-snug">
          {[
            <>
              Ya se descargó <strong className="[overflow-wrap:anywhere]">{file.name}</strong>.
            </>,
            "Abre WhatsApp y elige el chat.",
            "Toca adjuntar, luego Documento, y escoge el archivo.",
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className={`${display} grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#E6F2DE] text-sm font-bold text-[#2A6B2E]`}>
                {i + 1}
              </span>
              <span className="min-w-0 pt-1">{step}</span>
            </li>
          ))}
        </ol>
        <a href={whatsappUrl(message)} target="_blank" rel="noopener noreferrer" className={btnClass("whatsapp", "lg", "w-full")}>
          <MessageCircle className="h-5 w-5" />
          Abrir WhatsApp
        </a>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3.5">
      <Btn
        variant="primary"
        size="lg"
        full
        icon={<Download className="h-5 w-5" />}
        onClick={() => {
          downloadFile(file);
          setDone("downloaded");
        }}
      >
        Descargar
      </Btn>
      <Btn variant="whatsapp" size="lg" full loading={sharing} icon={<MessageCircle className="h-5 w-5" />} onClick={() => void share()}>
        Compartir por WhatsApp
      </Btn>
      {done === "downloaded" && <Notice tone="ok">Buena jugada. Ya está en tus descargas.</Notice>}
    </div>
  );
}

interface Ready {
  format: (typeof FORMATS)[number];
  file: File;
  tournament: Tournament;
  registrations: Registration[];
}

/** Prepara el archivo y abre la hoja que pregunta qué hacer con él (`sheet` se pone en la pantalla). */
export function useExport() {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState<Ready | null>(null);
  const close = useCallback(() => setReady(null), []);

  const start = async (id: ExportFormat, tournament: Tournament, registrations: Registration[]) => {
    const format = FORMATS.find((f) => f.id === id)!;
    setBusy(id);
    setError("");
    try {
      setReady({ format, file: await buildExportFile(id, tournament, registrations), tournament, registrations });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el archivo. Inténtalo otra vez.");
    } finally {
      setBusy(null);
    }
  };

  const sheet = (
    <Sheet open={Boolean(ready)} onClose={close} title="¿Cuál es tu jugada?">
      {ready && (
        <div className="space-y-4">
          <Ticket tone="dark" compact stub={<span className={`${display} text-xl font-extrabold uppercase`}>{ready.format.id}</span>}>
            <span className="min-w-0 pl-1.5">
              <span className={`${display} block text-lg leading-tight font-bold`}>{ready.format.label}</span>
              <span className="mt-0.5 block text-[13px] text-[#C6DDB8]">
                {ready.registrations.length} {ready.registrations.length === 1 ? "jugador" : "jugadores"}
              </span>
            </span>
          </Ticket>
          <FileActions file={ready.file} message={`${ready.format.label} de ${ready.tournament.name}`} />
          {ready.format.id === "pdf" && (
            <Btn full icon={<Printer className="h-5 w-5" />} onClick={() => printSignatureList(ready.tournament, ready.registrations)}>
              Imprimir
            </Btn>
          )}
          <p className="px-1 text-[13px] leading-snug text-[#5C6B5F]">
            Lleva datos personales: compártelo solo con quien lo necesite.
          </p>
        </div>
      )}
    </Sheet>
  );

  return { start, busy, error, sheet };
}

/** Formatos para exportar una lista de jugadores (respeta los filtros con que se llame). */
export function ExportPanel({
  tournament,
  registrations,
  note,
}: {
  tournament: Tournament;
  registrations: Registration[];
  note?: string;
}) {
  const { start, busy, error, sheet } = useExport();
  const empty = registrations.length === 0;

  return (
    <div className="@container space-y-2.5">
      <ul className="grid grid-cols-1 gap-2 @xl:grid-cols-2">
        {FORMATS.map(({ id, label, hint, icon: Icon }) => (
          <li key={id}>
            <button
              type="button"
              disabled={empty || busy !== null}
              onClick={() => void start(id, tournament, registrations)}
              className="ticket-shadow block w-full rounded-[22px] text-left transition duration-200 outline-offset-4 outline-[#2A6B2E] enabled:cursor-pointer enabled:hover:-translate-y-0.5 enabled:active:scale-[0.975] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Ticket
                compact
                stub={
                  busy === id ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <span className={`${display} text-lg font-extrabold uppercase`}>{id}</span>
                  )
                }
              >
                <Disc>
                  <Icon />
                </Disc>
                <span className="min-w-0">
                  <span className={`${display} block text-base leading-tight font-bold`}>{label}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-[#4A5A4D]">{hint}</span>
                </span>
              </Ticket>
            </button>
          </li>
        ))}
      </ul>
      {error && <Notice tone="alert">{error}</Notice>}
      <p className="px-1 text-[13px] leading-snug text-[#5C6B5F]">
        {empty ? "Aún no hay piezas que exportar." : note ?? `Se exportan ${registrations.length} jugadores.`}
      </p>
      {sheet}
    </div>
  );
}
